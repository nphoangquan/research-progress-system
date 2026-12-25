import { Prisma, PrismaClient } from '@prisma/client';
import embeddingService from './embedding.service';
import logger from '../utils/logger';
import { embeddingToPgVectorLiteral } from '../utils/vectorSql';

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
  id: string;
  type: SearchType;
}

/** Results taken from each ranking before they are merged. */
const CANDIDATES = 50;
/** Standard reciprocal rank fusion constant. */
const RRF_K = 60;
/** 0..1, how close a phrase must be to the typed words; lower tolerates more typos. */
const MIN_WORD_SIMILARITY = 0.55;
// shortcut: fixed cut-off for text-embedding-3-small, recheck with `yarn eval-search` when the model changes
const MIN_COSINE_SIMILARITY = 0.3;

const SOURCES: Record<SearchType, { table: Prisma.Sql; title: Prisma.Sql; projectId: Prisma.Sql }> =
  {
    project: {
      table: Prisma.sql`projects`,
      title: Prisma.sql`title`,
      projectId: Prisma.sql`id`,
    },
    task: {
      table: Prisma.sql`tasks`,
      title: Prisma.sql`title`,
      projectId: Prisma.sql`project_id`,
    },
    document: {
      table: Prisma.sql`documents`,
      title: Prisma.sql`file_name`,
      projectId: Prisma.sql`project_id`,
    },
  };

/** Conditions every ranking applies: who may see the row, then the filters. */
function visibleRows(type: SearchType, options: SearchOptions): Prisma.Sql {
  const { projectId } = SOURCES[type];
  const conditions: Prisma.Sql[] = [];
  if (options.role === 'LECTURER') {
    conditions.push(
      Prisma.sql`${projectId} IN (SELECT id FROM projects WHERE lecturer_id = ${options.userId})`,
    );
  } else if (options.role !== 'ADMIN') {
    conditions.push(
      Prisma.sql`${projectId} IN (SELECT project_id FROM project_students WHERE student_id = ${options.userId})`,
    );
  }
  if (options.status) conditions.push(Prisma.sql`status::text = ${options.status}`);
  if (options.priority && type === 'task') {
    conditions.push(Prisma.sql`priority::text = ${options.priority}`);
  }
  if (options.from) conditions.push(Prisma.sql`created_at >= ${options.from}`);
  return conditions.length ? Prisma.join(conditions, ' AND ') : Prisma.sql`TRUE`;
}

/**
 * Matches words without accents, in any order, and tolerates typos in titles.
 * Typos in descriptions are slow to check, so only when nothing else matched.
 */
async function rankByWords(prisma: PrismaClient, options: SearchOptions): Promise<SearchHit[]> {
  const hits = await runWordSearch(prisma, options, false);
  return hits.length > 0 ? hits : runWordSearch(prisma, options, true);
}

async function runWordSearch(
  prisma: PrismaClient,
  options: SearchOptions,
  typosAnywhere: boolean,
): Promise<SearchHit[]> {
  const { query, types } = options;
  const q = Prisma.sql`search_text(${query}::text)`;
  // The last word may still be half typed; NULL when the query has no words
  const words = Prisma.sql`(nullif(plainto_tsquery('simple', ${q})::text, '') || ':*')::tsquery`;
  const selects = types.map((type) => {
    const { table, title } = SOURCES[type];
    const text = Prisma.sql`search_text(${title}, description)`;
    const allWords = Prisma.sql`to_tsvector('simple', ${text}) @@ ${words}`;
    const titleScore = Prisma.sql`word_similarity(${q}, search_text(${title}))`;
    const score = typosAnywhere
      ? Prisma.sql`word_similarity(${q}, ${text})`
      : Prisma.sql`CASE WHEN ${titleScore} < 0.8 AND ${allWords} THEN 0.8 ELSE ${titleScore} END
          + CASE WHEN strpos(lower(concat_ws(' ', ${title}, description)), lower(${query}::text)) > 0
              THEN 0.1 ELSE 0 END`;
    const matches = typosAnywhere
      ? Prisma.sql`${q} <% ${text}`
      : Prisma.sql`(${q} <% search_text(${title}) OR ${allWords})`;
    return Prisma.sql`
      SELECT id, ${type}::text AS type, ${score} AS score
      FROM ${table}
      WHERE ${matches} AND ${visibleRows(type, options)}`;
  });
  const [, hits] = await prisma.$transaction([
    prisma.$queryRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(MIN_WORD_SIMILARITY)}, true)`,
    prisma.$queryRaw<SearchHit[]>`
      SELECT id, type FROM (${Prisma.join(selects, ' UNION ALL ')}) matches
      ORDER BY score DESC, id LIMIT ${CANDIDATES}`,
  ]);
  return hits;
}

/** Null when AI search is off or failing, so the caller falls back to words alone. */
async function rankByMeaning(
  prisma: PrismaClient,
  options: SearchOptions,
): Promise<SearchHit[] | null> {
  try {
    const embedding = await embeddingService.embedQuery(options.query);
    if (!embedding) return null;
    const vector = Prisma.sql`${embeddingToPgVectorLiteral(embedding)}::vector`;
    // shortcut: exact scan (about 50 ms for 12,000 rows), add an HNSW index past roughly 50,000 rows
    const selects = options.types.map(
      (type) => Prisma.sql`
        SELECT id, ${type}::text AS type, embedding <=> ${vector} AS distance
        FROM ${SOURCES[type].table}
        WHERE embedding IS NOT NULL AND ${visibleRows(type, options)}`,
    );
    return await prisma.$queryRaw<SearchHit[]>`
      SELECT id, type FROM (${Prisma.join(selects, ' UNION ALL ')}) matches
      WHERE distance <= ${1 - MIN_COSINE_SIMILARITY}
      ORDER BY distance, id LIMIT ${CANDIDATES}`;
  } catch (error) {
    logger.warn('AI search failed, using word search only:', error);
    return null;
  }
}

/** Ranks by words and by meaning, then merges the two by position. */
export async function hybridSearch(
  prisma: PrismaClient,
  options: SearchOptions,
): Promise<{ hits: SearchHit[]; semantic: boolean }> {
  const [byWords, byMeaning] = await Promise.all([
    rankByWords(prisma, options),
    rankByMeaning(prisma, options),
  ]);

  const merged = new Map<string, SearchHit & { score: number }>();
  for (const ranking of [byWords, byMeaning ?? []]) {
    ranking.forEach(({ id, type }, index) => {
      const key = `${type}:${id}`;
      const score = (merged.get(key)?.score ?? 0) + 1 / (RRF_K + index + 1);
      merged.set(key, { id, type, score });
    });
  }
  return {
    hits: [...merged.values()].sort((a, b) => b.score - a.score),
    semantic: byMeaning !== null,
  };
}
