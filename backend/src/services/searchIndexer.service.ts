import { Prisma, PrismaClient } from '@prisma/client';
import { embedDocuments, isEmbeddingAvailable } from './embedding.service';
import logger from '../utils/logger';
import { extractText, splitText } from '../utils/extractText';
import { getStorageSettings } from '../utils/systemSettings';

const prisma = new PrismaClient();

const RUN_EVERY_MS = 15_000;
/** After the AI service fails, wait this long before asking again (its limits are per minute). */
const EMBEDDING_RETRY_MS = 60_000;
/** A document still PROCESSING after this was cut off by a restart. */
const STUCK_AFTER_MS = 15 * 60_000;
const EMBEDDING_BATCH = 50;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const FILE_HOST = 'https://res.cloudinary.com/';

let running: Promise<IndexStats> | null = null;
let embeddingPausedUntil = 0;

export interface IndexStats {
  documents: number;
  failedDocuments: number;
  embeddings: number;
  missingEmbeddings: number;
}

/** Not read yet, or cut off while being read. indexedAt holds the start time until reading is done. */
const waiting = (): Prisma.DocumentWhereInput => ({
  OR: [
    { indexStatus: 'PENDING' },
    { indexStatus: 'PROCESSING', indexedAt: null },
    { indexStatus: 'PROCESSING', indexedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) } },
  ],
});

/**
 * Reads a document into the search index.
 * @param file its bytes when at hand, otherwise they are downloaded
 */
export async function indexDocument(id: string, file?: Buffer): Promise<boolean> {
  // Claimed in one step, so two servers never read the same document
  const { count } = await prisma.document.updateMany({
    where: { id, ...waiting() },
    data: { indexStatus: 'PROCESSING', indexedAt: new Date() },
  });
  if (count === 0) return true;

  try {
    const document = await prisma.document.findUniqueOrThrow({ where: { id } });
    const text = await extractText(file ?? (await download(document.fileUrl)), document.mimeType);
    const parts = text ? splitText(text) : [];
    await prisma.$transaction([
      prisma.$executeRaw`DELETE FROM search_entries WHERE type = 'document' AND entity_id = ${id} AND position > 0`,
      // Joined to documents: nothing is written if it was deleted meanwhile
      prisma.$executeRaw`
        INSERT INTO search_entries (type, entity_id, project_id, position, title, body)
        SELECT 'document', d.id, d.project_id, part.position, d.file_name, part.body
        FROM documents d, unnest(${parts}::text[]) WITH ORDINALITY AS part(body, position)
        WHERE d.id = ${id}`,
      prisma.document.updateMany({
        where: { id },
        data: {
          indexStatus: 'INDEXED',
          indexedAt: new Date(),
          chunkCount: parts.length,
          errorMessage: parts.length ? null : 'Không có chữ đọc được, chỉ tìm theo tên và mô tả',
        },
      }),
    ]);
    return true;
  } catch (error) {
    logger.warn(`Could not index document ${id}:`, error);
    await prisma.document.updateMany({
      where: { id },
      data: {
        indexStatus: 'FAILED',
        indexedAt: null,
        errorMessage: error instanceof Error ? error.message.slice(0, 500) : 'Lỗi không rõ',
      },
    });
    return false;
  }
}

async function download(url: string): Promise<Buffer> {
  if (!url.startsWith(FILE_HOST)) throw new Error('Địa chỉ tệp không hợp lệ');
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Không tải được tệp (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

async function indexPendingDocuments(stats: IndexStats): Promise<void> {
  const { autoIndexing } = await getStorageSettings();
  if (!autoIndexing) return;
  const documents = await prisma.document.findMany({
    where: waiting(),
    select: { id: true },
    orderBy: { createdAt: 'desc' },
  });
  for (const { id } of documents) {
    if (await indexDocument(id)) stats.documents += 1;
    else stats.failedDocuments += 1;
  }
}

/** Entries lose their embedding whenever their text changes, so NULL means "to do". */
async function fillEmbeddings(stats: IndexStats): Promise<void> {
  if (!isEmbeddingAvailable() || Date.now() < embeddingPausedUntil) return;
  for (;;) {
    const entries = await prisma.searchEntry.findMany({
      where: { id: { in: await idsWithoutEmbedding() } },
      select: { id: true, title: true, body: true },
    });
    if (entries.length === 0) return;

    let embeddings: string[];
    try {
      embeddings = await embedDocuments(entries);
    } catch (error) {
      logger.warn('Could not create embeddings, trying again later:', error);
      embeddingPausedUntil = Date.now() + EMBEDDING_RETRY_MS;
      return;
    }
    for (const [i, { id, title, body }] of entries.entries()) {
      // Skipped if the text changed while the request ran: the next round picks it up
      stats.embeddings += await prisma.$executeRaw`
        UPDATE search_entries SET embedding = ${embeddings[i]}::vector
        WHERE id = ${id} AND title = ${title} AND body = ${body}`;
    }
  }
}

async function idsWithoutEmbedding(): Promise<bigint[]> {
  const rows = await prisma.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM search_entries
    WHERE embedding IS NULL AND trim(title || body) <> '' LIMIT ${EMBEDDING_BATCH}`;
  return rows.map(({ id }) => id);
}

/** Does everything waiting. A call during a run joins that run. */
export function runIndexer(): Promise<IndexStats> {
  running ??= (async () => {
    const stats = { documents: 0, failedDocuments: 0, embeddings: 0, missingEmbeddings: 0 };
    await indexPendingDocuments(stats);
    await fillEmbeddings(stats);
    const [{ missing }] = await prisma.$queryRaw<{ missing: bigint }[]>`
      SELECT count(*) AS missing FROM search_entries WHERE embedding IS NULL`;
    stats.missingEmbeddings = Number(missing);
    return stats;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Same, but also tries again what failed before. */
export async function retryIndexer(): Promise<IndexStats> {
  embeddingPausedUntil = 0;
  await prisma.document.updateMany({
    where: { indexStatus: 'FAILED' },
    data: { indexStatus: 'PENDING' },
  });
  return runIndexer();
}

export const isIndexerRunning = () => running !== null;

/** Keeps the search index up to date while the server runs. */
export function startIndexer(): void {
  const run = () => runIndexer().catch((error) => logger.error('Search indexing failed:', error));
  void run();
  setInterval(run, RUN_EVERY_MS);
}
