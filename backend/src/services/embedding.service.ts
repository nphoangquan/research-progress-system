import { embeddingToPgVectorLiteral, EMBEDDING_DIMENSIONS } from '../utils/vectorSql';

const MODEL = 'models/gemini-embedding-2';
const API_URL = `https://generativelanguage.googleapis.com/v1beta/${MODEL}:batchEmbedContents`;
const MAX_TEXT_LENGTH = 8000;
const QUERY_TIMEOUT_MS = 3000;
const DOCUMENTS_TIMEOUT_MS = 60_000;
const QUERY_CACHE_SIZE = 500;

const queryCache = new Map<string, string>();

function apiKey(): string | null {
  const key = process.env.GEMINI_API_KEY;
  // .env.example ships a placeholder
  return key && !key.startsWith('your-') ? key : null;
}

/** AI search is on only when GEMINI_API_KEY is set. */
export const isEmbeddingAvailable = () => apiKey() !== null;

/** One vector per text, as pgvector literals. Throws when the API fails. */
async function embed(texts: string[], timeout: number): Promise<string[]> {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey()! },
    // One request per text: this model merges texts sent together into a single vector
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: MODEL,
        content: { parts: [{ text }] },
        outputDimensionality: EMBEDDING_DIMENSIONS,
      })),
    }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    throw new Error(`Gemini ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
  const { embeddings } = (await response.json()) as { embeddings?: { values: number[] }[] };
  if (embeddings?.length !== texts.length) throw new Error('Gemini returned too few embeddings');
  return embeddings.map(({ values }) => embeddingToPgVectorLiteral(values));
}

/** Embedding for a search box query: cached, one quick attempt. Null when AI search is off. */
export async function embedQuery(query: string): Promise<string | null> {
  if (!isEmbeddingAvailable()) return null;

  const key = query.replace(/\s+/g, ' ').trim().toLowerCase();
  const cached = queryCache.get(key);
  if (cached) return cached;

  // This model takes the task as a prefix, not as a parameter
  const [embedding] = await embed([`task: search result | query: ${key}`], QUERY_TIMEOUT_MS);
  if (queryCache.size >= QUERY_CACHE_SIZE) queryCache.delete(queryCache.keys().next().value!);
  queryCache.set(key, embedding);
  return embedding;
}

/** Embeddings for index entries, in the same order. At most 100 at a time. */
export function embedDocuments(documents: { title: string; body: string }[]): Promise<string[]> {
  return embed(
    documents.map(({ title, body }) =>
      `title: ${title} | text: ${body || title}`.replace(/\s+/g, ' ').slice(0, MAX_TEXT_LENGTH),
    ),
    DOCUMENTS_TIMEOUT_MS,
  );
}
