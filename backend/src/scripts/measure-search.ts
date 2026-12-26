#!/usr/bin/env ts-node
/**
 * Đo chất lượng tìm kiếm trên prisma/eval/search-benchmark.json và đề xuất tham số `MEANING`
 * (search.service.ts). Chạy lại mỗi khi đổi model hoặc sửa cách xếp hạng.
 *
 *   yarn measure-search
 *
 * Cần DATABASE_URL đã migrate. Dữ liệu mẫu nằm trong bảng tạm nên không đụng dữ liệu thật.
 * Có GEMINI_API_KEY thì đo cả tìm theo nghĩa (mỗi lần khoảng 10.000 token, dưới 0,01 USD).
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { embedDocuments, embedQuery, isEmbeddingAvailable } from '../services/embedding.service';
import {
  hybridSearch,
  MEANING,
  rankByWords,
  SearchHit,
  SearchOptions,
  SearchType,
} from '../services/search.service';
import {
  auc,
  confidenceInterval,
  f1,
  fuse,
  FusionParameters,
  mean,
  ndcg,
  recall,
  reciprocalRank,
  Relevant,
  Scored,
  WordMatch,
} from '../utils/searchScore';

interface Benchmark {
  documents: { id: string; type: SearchType; title: string; body: string }[];
  queries: { query: string; kind: string; set: 'tune' | 'test'; relevant: Relevant }[];
}
const { documents, queries }: Benchmark = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../prisma/eval/search-benchmark.json'), 'utf-8'),
);

const prisma = new PrismaClient();
const keys = (hits: SearchHit[] | Scored[]) => hits.map((hit) => ('key' in hit ? hit.key : hit.id));
const percent = (value: number) => (value * 100).toFixed(1).padStart(5);

type Measured = Benchmark['queries'][number] & {
  words: WordMatch[];
  /** Similarity to every document; empty without AI. */
  cosines: Map<string, number>;
  deployed: string[];
};

/** The free tier takes 100 texts a minute, so wait when it says no instead of giving up. */
async function patiently<T>(request: () => Promise<T>, attempts = 5): Promise<T> {
  return request().catch(async (error) => {
    if (attempts === 1 || !String(error).includes('Gemini 429')) throw error;
    console.log('Chạm giới hạn của Gemini, chờ 60 giây...');
    await new Promise((resolve) => setTimeout(resolve, 60_000));
    return patiently(request, attempts - 1);
  });
}

async function measure(): Promise<Measured[]> {
  const embeddings: string[] = [];
  if (isEmbeddingAvailable()) {
    for (let i = 0; i < documents.length; i += 50) {
      embeddings.push(...(await patiently(() => embedDocuments(documents.slice(i, i + 50)))));
    }
    // Cached by the service, so the searches below do not wait for the API
    for (let i = 0; i < queries.length; i += 5) {
      await patiently(() =>
        Promise.all(queries.slice(i, i + 5).map(({ query }) => embedQuery(query))),
      );
    }
  }

  return prisma.$transaction(
    async (transaction) => {
      const db = transaction as PrismaClient;
      // A temporary table hides the real one of the same name, for this connection only
      await db.$executeRaw`CREATE TEMP TABLE search_entries (LIKE search_entries) ON COMMIT DROP`;
      for (const [i, { id, type, title, body }] of documents.entries()) {
        await db.$executeRaw`
          INSERT INTO search_entries (id, type, entity_id, project_id, position, title, body, words, embedding)
          VALUES (${i}, ${type}, ${id}, 'benchmark', 0, ${title}, ${body},
            search_words(${title}, ${body}), ${embeddings[i] ?? null}::vector)`;
      }

      const measured: Measured[] = [];
      for (const item of queries) {
        const options: SearchOptions = {
          query: item.query,
          userId: '',
          role: 'ADMIN',
          types: ['project', 'task', 'document'],
        };
        const { hits } = await rankByWords(db, options);
        const embedding = await embedQuery(item.query);
        const similar = embedding
          ? await db.$queryRaw<{ id: string; cosine: number }[]>`
              SELECT entity_id AS id, 1 - (embedding <=> ${embedding}::vector) AS cosine
              FROM search_entries`
          : [];
        measured.push({
          ...item,
          words: hits.map(({ id, score, literal }) => ({ key: id, score, literal })),
          cosines: new Map(similar.map(({ id, cosine }) => [id, cosine])),
          deployed: keys((await hybridSearch(db, options)).hits),
        });
      }
      return measured;
    },
    { timeout: 300_000 },
  );
}

const hasAnswer = ({ relevant }: Measured) => Object.keys(relevant).length > 0;

function report(name: string, items: Measured[], rank: (item: Measured) => string[]) {
  const answered = items.filter(hasAnswer);
  const unanswered = items.filter((item) => !hasAnswer(item));
  const average = (metric: (ranked: string[], relevant: Relevant) => number, from = answered) =>
    percent(mean(from.map((item) => metric(rank(item), item.relevant))));
  console.log(
    name.padEnd(24),
    average((ranked, relevant) => ndcg(ranked, relevant, 10)).padStart(8),
    average((ranked, relevant) => recall(ranked, relevant, 10)).padStart(10),
    average(reciprocalRank).padStart(7),
    average(f1, items).padStart(7),
    unanswered.length ? average((ranked) => Number(ranked.length > 0), unanswered).padStart(9) : '',
  );
}

const HEADER = `${''.padEnd(24)}  nDCG@10  Recall@10    MRR      F1   Báo nhầm`;

/** The middle of the options that reach the best score, so the choice does not sit on an edge. */
function best<T>(options: T[], score: (option: T) => number): T {
  const scores = options.map(score);
  const top = options.filter((_, i) => scores[i] >= Math.max(...scores) - 1e-9);
  return top[Math.floor(top.length / 2)];
}
const steps = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

async function main() {
  const measured = await measure();
  const tune = measured.filter(({ set }) => set === 'tune');
  const test = measured.filter(({ set }) => set === 'test');
  const byWords = ({ words }: Measured) => keys(words);
  const byMeaning = ({ cosines }: Measured) => keys(fuse([], cosines, MEANING));
  const deployed = (item: Measured) => item.deployed;

  console.log(
    `\n${documents.length} mục, ${test.length} câu chấm (${tune.length} câu chọn tham số)`,
  );
  console.log(`\nĐơn vị %. Báo nhầm: câu không có đáp án mà vẫn ra kết quả, càng thấp càng tốt\n`);
  console.log(HEADER);
  report('Chỉ theo từ', test, byWords);
  if (!isEmbeddingAvailable()) {
    console.log('\nChưa có GEMINI_API_KEY nên chưa đo được phần tìm theo nghĩa.');
    return;
  }
  report('Chỉ theo nghĩa', test, byMeaning);
  report('Kết hợp (đang dùng)', test, deployed);

  console.log('\nKết hợp, theo loại câu');
  console.log(HEADER);
  for (const kind of new Set(test.filter(hasAnswer).map((item) => item.kind))) {
    report(
      kind,
      test.filter((item) => item.kind === kind),
      deployed,
    );
  }

  const gains = test
    .filter(hasAnswer)
    .map(
      (item) => ndcg(deployed(item), item.relevant, 10) - ndcg(byWords(item), item.relevant, 10),
    );
  const [low, high] = confidenceInterval(gains);
  console.log(
    `\nKết hợp hơn chỉ theo từ: ${percent(mean(gains))} điểm nDCG@10, khoảng tin cậy 95% [${percent(low)}, ${percent(high)}]`,
  );

  const pairs = measured.flatMap(({ cosines, relevant }) =>
    [...cosines].map(([key, cosine]) => ({ cosine, right: key in relevant })),
  );
  const right = pairs.filter((pair) => pair.right).map(({ cosine }) => cosine);
  const wrong = pairs.filter((pair) => !pair.right).map(({ cosine }) => cosine);
  console.log(
    `\nCosine trung bình: đúng ${mean(right).toFixed(3)}, sai ${mean(wrong).toFixed(3)}. ` +
      `AUC ${auc(right, wrong).toFixed(3)} (0,5 = đoán mò, 1 = tách hoàn hảo)`,
  );

  const rankWith = (parameters: FusionParameters) => (item: Measured) =>
    keys(fuse(item.words, item.cosines, parameters));
  // minCosine and maxGap decide what is shown, α only its order
  const shown = best(
    steps(0.3, 0.9, 0.01).flatMap((minCosine) =>
      steps(0.01, 0.2, 0.01).map((maxGap) => ({ ...MEANING, minCosine, maxGap })),
    ),
    (parameters) => mean(tune.map((item) => f1(rankWith(parameters)(item), item.relevant))),
  );
  const suggested = best(
    steps(0, 1, 0.1).map((alpha) => ({ ...shown, alpha })),
    (parameters) =>
      mean(
        tune.filter(hasAnswer).map((item) => ndcg(rankWith(parameters)(item), item.relevant, 10)),
      ),
  );
  const print = ({ minCosine, maxGap, alpha }: FusionParameters) =>
    `minCosine ${minCosine.toFixed(2)}, maxGap ${maxGap.toFixed(2)}, alpha ${alpha.toFixed(1)}`;
  console.log(`\nĐang dùng:        ${print(MEANING)}`);
  console.log(`Đề xuất từ số đo: ${print(suggested)}`);
  console.log(HEADER);
  report('Đang dùng', test, rankWith(MEANING));
  report('Đề xuất', test, rankWith(suggested));

  console.log('\nCâu chấm còn sai (đáp án không đứng đầu):');
  for (const item of test.filter(hasAnswer)) {
    if (item.relevant[deployed(item)[0]]) continue;
    console.log(
      `  "${item.query}" cần ${Object.keys(item.relevant)}, ra ${deployed(item).slice(0, 3)}`,
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
