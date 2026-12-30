import { Prisma, PrismaClient } from '@prisma/client';
import { embedQuery } from './embedding.service';
import logger from '../utils/logger';
import { fuse, FusionParameters } from '../utils/searchScore';
import { correctWord, parseQuery } from '../utils/searchText';

export const SEARCH_TYPES = ['project', 'task', 'document'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export interface SearchOptions {
  query: string;
  userId: string;
  role: string;
  types: SearchType[];
  status?: string;
  priority?: string;
  from?: Date;
}

export interface SearchHit {
  type: SearchType;
  /** Id of the project, task or document. */
  id: string;
  /** The search_entries row that matched best. */
  entryId: bigint;
}

interface ScoredHit extends SearchHit {
  score: number;
}

const keyOf = ({ type, id }: SearchHit) => `${type}:${id}`;

/** Results taken from each ranking before they are merged. */
const CANDIDATES = 50;
/** Share of the query, weighted by how rare each word is, that a result must contain. */
const MIN_COVERAGE = 0.6;
/** Results scoring below this share of the best one are noise. */
const MIN_RELATIVE_SCORE = 0.5;
/** Measured for gemini-embedding-2 with `yarn measure-search`: run it again when the model changes. */
export const MEANING: FusionParameters = { minCosine: 0.67, maxGap: 0.04, alpha: 0.5 };

/** Adjacent words matter in Vietnamese: "học máy" is one word written as two. */
const PAIR_WEIGHT = 0.5;
const TITLE_WEIGHT = 0.3;
const COMMON_WORD_WEIGHT = 0.1;
/** How much a match counts when it is not the word as typed. */
const OTHER_ACCENTS = 0.7;
const HALF_TYPED = 0.7;
const CORRECTED = 0.6;

const VOCABULARY_MAX_AGE_MS = 60_000;

interface Vocabulary {
  /** Every indexed word and the number of entries it is in. */
  counts: Map<string, number>;
  entries: number;
  loadedAt: number;
}
let vocabulary: Vocabulary | null = null;
let loadingVocabulary: Promise<Vocabulary> | null = null;

/** Loaded once, then refreshed in the background. */
async function getVocabulary(prisma: PrismaClient): Promise<Vocabulary> {
  if (!vocabulary || Date.now() - vocabulary.loadedAt > VOCABULARY_MAX_AGE_MS) {
    loadingVocabulary ??= (async () => {
      const [words, [{ entries }]] = await Promise.all([
        prisma.$queryRaw<{ word: string; ndoc: number }[]>`
          SELECT word, ndoc FROM ts_stat('SELECT words FROM search_entries')`,
        prisma.$queryRaw<{ entries: bigint }[]>`SELECT count(*) AS entries FROM search_entries`,
      ]);
      vocabulary = {
        counts: new Map(words.map(({ word, ndoc }) => [word, ndoc])),
        entries: Number(entries),
        loadedAt: Date.now(),
      };
      return vocabulary;
    })().finally(() => {
      loadingVocabulary = null;
    });
    if (!vocabulary) return loadingVocabulary;
    loadingVocabulary.catch((error) => logger.warn('Could not refresh search words:', error));
  }
  return vocabulary;
}

/** Conditions every ranking applies: who may see the row, then the filters. */
function visibleEntries(options: SearchOptions): Prisma.Sql {
  const conditions: Prisma.Sql[] = [];

  if (options.role !== 'ADMIN') {
    const own =
      options.role === 'LECTURER'
        ? Prisma.sql`SELECT id FROM projects WHERE lecturer_id = ${options.userId}`
        : Prisma.sql`SELECT project_id FROM project_students WHERE student_id = ${options.userId}`;
    // Everyone may open the documents of the public library
    conditions.push(Prisma.sql`(e.project_id IN (${own}) OR (e.type = 'document' AND
      e.project_id IN (SELECT id FROM projects WHERE is_system_project)))`);
    // Except those for lecturers only
    if (options.role === 'STUDENT') {
      conditions.push(Prisma.sql`NOT (e.type = 'document' AND e.entity_id IN (
        SELECT id FROM documents WHERE access_level = 'LECTURER'))`);
    }
  }

  const { status, priority, from } = options;
  const tables = { project: 'projects', task: 'tasks', document: 'documents' };
  const byType = options.types.map((type) => {
    const filters: Prisma.Sql[] = [];
    if (status) filters.push(Prisma.sql`status::text = ${status}`);
    if (priority && type === 'task') filters.push(Prisma.sql`priority::text = ${priority}`);
    if (from) filters.push(Prisma.sql`created_at >= ${from}`);
    return filters.length
      ? Prisma.sql`(e.type = ${type} AND e.entity_id IN (
          SELECT id FROM ${Prisma.raw(tables[type])} WHERE ${Prisma.join(filters, ' AND ')}))`
      : Prisma.sql`e.type = ${type}`;
  });
  conditions.push(Prisma.sql`(${Prisma.join(byType, ' OR ')})`);
  return Prisma.join(conditions, ' AND ');
}

const quoted = (word: string, suffix = '') => `'${word}'${suffix}`;
const matches = (query: string) => Prisma.sql`e.words @@ ${query}::tsquery`;

/**
 * Ranks by the words of the query: rare words count more, neighbours together count more than
 * apart, titles more than bodies. Accents, a half typed last word and typos are forgiven at a price.
 */
export async function rankByWords(
  prisma: PrismaClient,
  options: SearchOptions,
): Promise<{ hits: (ScoredHit & { literal: boolean })[]; words: string[] }> {
  const words = parseQuery(options.query);
  if (words.length === 0) return { hits: [], words: [] };
  const { counts, entries } = await getVocabulary(prisma);

  const terms = words.map(({ exact, plain, common }, i) => {
    const count = counts.get(plain) ?? 0;
    const rarity = Math.log(1 + (entries - count + 0.5) / (count + 0.5));
    // Best first: the first form found in an entry decides what the word is worth there
    const forms = [{ query: quoted(exact), worth: 1 }];
    if (plain !== exact) forms.push({ query: quoted(plain), worth: OTHER_ACCENTS });
    const unfinished = i === words.length - 1 && plain.length > 1;
    if (unfinished) forms.push({ query: quoted(plain, ':*'), worth: HALF_TYPED });
    const corrections = count === 0 ? correctWord(plain, counts) : [];
    corrections.forEach((word) => forms.push({ query: quoted(word), worth: CORRECTED }));
    return {
      exact,
      plain,
      common,
      unfinished,
      corrections,
      forms,
      weight: Math.max(rarity, 0.1) * (common ? COMMON_WORD_WEIGHT : 1),
    };
  });
  const total = terms.reduce((sum, { weight }) => sum + weight, 0);

  const sumOf = (label: string) =>
    Prisma.join(
      terms.map(({ forms, weight }) => {
        const cases = forms.map(({ query, worth }) => {
          const labelled = label && (query.endsWith(':*') ? query + label : `${query}:${label}`);
          return Prisma.sql`WHEN ${matches(labelled || query)} THEN ${weight * worth}::float8`;
        });
        return Prisma.sql`CASE ${Prisma.join(cases, ' ')} ELSE 0 END`;
      }),
      ' + ',
    );

  const pairs = terms.slice(1).flatMap((term, i) => {
    const before = terms[i];
    if (term.common || before.common) return [];
    const either = ({ plain, corrections }: typeof term, suffix = '') =>
      `(${[quoted(plain, suffix), ...corrections.map((word) => quoted(word))].join(' | ')})`;
    const suffix = term.unfinished ? ':*' : '';
    const weight = ((before.weight + term.weight) / 2) * PAIR_WEIGHT;
    return [
      Prisma.sql`CASE WHEN ${matches(`${either(before)} <-> ${either(term, suffix)}`)}
        THEN ${weight}::float8 ELSE 0 END`,
    ];
  });

  // An entry without any of the rarest words cannot reach MIN_COVERAGE, so only those are looked up
  const lookup: string[] = [];
  let rest = total;
  for (const { forms, weight } of [...terms].sort((a, b) => b.weight - a.weight)) {
    if (rest < MIN_COVERAGE * total) break;
    lookup.push(...forms.map(({ query }) => query));
    rest -= weight;
  }
  const literal = terms
    .map(({ exact, unfinished }) => quoted(exact, unfinished ? ':*' : ''))
    .join(' & ');
  const foundInTerms = Prisma.join(
    terms.map(({ forms, weight }) => {
      const any = forms.map(({ query }) => query).join(' | ');
      return Prisma.sql`CASE WHEN ${matches(any)} THEN ${weight}::float8 ELSE 0 END`;
    }),
    ' + ',
  );

  const rows = await prisma.$queryRaw<(ScoredHit & { literal: boolean })[]>`
    SELECT type, id, "entryId", score, literal FROM (
      SELECT DISTINCT ON (e.type, e.entity_id) e.type, e.entity_id AS id, e.id AS "entryId",
        ${matches(literal)} AS literal,
        (${sumOf('')}) + (${pairs.length ? Prisma.join(pairs, ' + ') : Prisma.sql`0`})
          + ${TITLE_WEIGHT}::float8 * (${sumOf('A')}) AS score
      FROM (
        -- || '' unpacks the words once instead of for every comparison above, OFFSET 0 keeps it that way
        SELECT e.id, e.type, e.entity_id, e.position, e.words || ''::tsvector AS words
        FROM search_entries e
        WHERE ${matches(lookup.join(' | '))} AND ${visibleEntries(options)}
        OFFSET 0
      ) e
      WHERE (${foundInTerms}) >= ${MIN_COVERAGE * total}::float8
      ORDER BY e.type, e.entity_id, score DESC, e.position
    ) best
    ORDER BY score DESC, id LIMIT ${CANDIDATES}`;

  return {
    hits: rows.filter(({ score }) => score >= rows[0].score * MIN_RELATIVE_SCORE),
    words: terms
      .filter(({ common }) => !common)
      .flatMap(({ plain, unfinished, corrections }) => [
        unfinished ? `${plain}*` : plain,
        ...corrections,
      ]),
  };
}

/** The entries closest in meaning, plus the similarity of what the words found. */
async function rankByMeaning(
  prisma: PrismaClient,
  options: SearchOptions,
  embedding: string,
  byWords: SearchHit[],
): Promise<ScoredHit[]> {
  const vector = Prisma.sql`${embedding}::vector`;
  // shortcut: exact scan, add an HNSW index when search_entries grows past roughly 100,000 rows
  // Word matches come first: LIMIT must not cut them, the merge needs their similarity
  return prisma.$queryRaw<ScoredHit[]>`
    SELECT type, id, "entryId", score FROM (
      SELECT DISTINCT ON (type, id) * FROM (
        SELECT e.type, e.entity_id AS id, e.id AS "entryId", 1 - (e.embedding <=> ${vector}) AS score,
          e.type || ':' || e.entity_id = ANY(${byWords.map(keyOf)}) AS "byWords"
        FROM search_entries e
        WHERE e.embedding IS NOT NULL AND ${visibleEntries(options)}
      ) near
      WHERE score >= ${MEANING.minCosine} OR "byWords"
      ORDER BY type, id, score DESC
    ) best
    ORDER BY "byWords" DESC, score DESC, id LIMIT ${2 * CANDIDATES}`;
}

/** Null when AI search is off or failing, so the caller falls back to words alone. */
async function orNull<T>(attempt: Promise<T>): Promise<T | null> {
  return attempt.catch((error) => {
    logger.warn('AI search failed, using word search only:', error);
    return null;
  });
}

/** Ranks by words and by meaning, then merges the two scores. */
export async function hybridSearch(
  prisma: PrismaClient,
  options: SearchOptions,
): Promise<{ hits: SearchHit[]; words: string[]; semantic: boolean }> {
  const [{ hits: byWords, words }, embedding] = await Promise.all([
    rankByWords(prisma, options),
    orNull(embedQuery(options.query)),
  ]);
  const byMeaning = embedding && (await orNull(rankByMeaning(prisma, options, embedding, byWords)));
  if (!byMeaning) return { hits: byWords, words, semantic: false };

  // The entry the words matched explains the result better, so it wins
  const hits = new Map([...byMeaning, ...byWords].map((hit) => [keyOf(hit), hit]));
  const merged = fuse(
    byWords.map((hit) => ({ key: keyOf(hit), score: hit.score, literal: hit.literal })),
    new Map(byMeaning.map((hit) => [keyOf(hit), hit.score])),
    MEANING,
  );
  return { hits: merged.map(({ key }) => hits.get(key)!), words, semantic: true };
}
