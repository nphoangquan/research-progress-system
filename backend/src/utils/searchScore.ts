/** Formulas behind the ranking, and those that measure it. No database, no AI. */

export interface Scored {
  key: string;
  score: number;
}

export interface WordMatch extends Scored {
  /** Holds every word of the query as typed, not just most of them, or ones spelled alike. */
  literal: boolean;
}

export interface FusionParameters {
  /** Entries less similar than this to the query are not a match by meaning. */
  minCosine: number;
  /** Nor are those this much less similar than the most similar one. */
  maxGap: number;
  /** Weight of meaning against words in the order of the results. */
  alpha: number;
}

/**
 * Merges the two rankings. A loose word match stays only if its meaning is close enough too.
 * Order: convex combination with theoretical min-max normalisation,
 *   score = α · (cos + 1) / (best cos + 1) + (1 − α) · words / (best words)
 * Bruch, Gai, Ingber, "An Analysis of Fusion Functions for Hybrid Retrieval" (arXiv 2210.11934).
 * @param cosines similarity of the word matches and of everything above minCosine
 */
export function fuse(
  words: WordMatch[],
  cosines: Map<string, number>,
  { minCosine, maxGap, alpha }: FusionParameters,
): Scored[] {
  const bestCosine = Math.max(-1, ...cosines.values());
  const cutoff = Math.max(minCosine, bestCosine - maxGap);
  // Not embedded yet: nothing speaks against it
  const cosineOf = (key: string) => cosines.get(key) ?? cutoff;

  const kept = words.filter(({ key, literal }) => literal || cosineOf(key) >= cutoff);
  const wordScores = new Map(kept.map(({ key, score }) => [key, score]));
  const keys = new Set(wordScores.keys());
  for (const [key, cosine] of cosines) if (cosine >= cutoff) keys.add(key);

  const bestWords = Math.max(...wordScores.values());
  return [...keys]
    .map((key) => ({
      key,
      score:
        (alpha * (cosineOf(key) + 1)) / (Math.max(bestCosine, cutoff) + 1) +
        (1 - alpha) * (wordScores.size ? (wordScores.get(key) ?? 0) / bestWords : 0),
    }))
    .sort((a, b) => b.score - a.score);
}

/** Grades of the right answers, by key: 2 = the thing searched for, 1 = related. */
export type Relevant = Record<string, number>;

/** nDCG@k with gain 2^grade − 1 and discount log2(rank + 1): 1 = the best order possible. */
export function ndcg(ranked: string[], relevant: Relevant, k: number): number {
  const dcg = (grades: number[]) =>
    grades.slice(0, k).reduce((sum, grade, i) => sum + (2 ** grade - 1) / Math.log2(i + 2), 0);
  const ideal = dcg(Object.values(relevant).sort((a, b) => b - a));
  return dcg(ranked.map((key) => relevant[key] ?? 0)) / ideal;
}

/** Share of the right answers found in the first k. */
export function recall(ranked: string[], relevant: Relevant, k: number): number {
  return ranked.slice(0, k).filter((key) => relevant[key]).length / Object.keys(relevant).length;
}

/** 1 / rank of the first right answer, 0 without one. Its mean over queries is the MRR. */
export function reciprocalRank(ranked: string[], relevant: Relevant): number {
  const index = ranked.findIndex((key) => relevant[key]);
  return index < 0 ? 0 : 1 / (index + 1);
}

/**
 * F1 of everything shown: harmonic mean of precision and recall.
 * A query without an answer scores 1 when nothing is shown and 0 otherwise.
 */
export function f1(ranked: string[], relevant: Relevant): number {
  const wanted = Object.keys(relevant).length;
  if (wanted === 0) return ranked.length === 0 ? 1 : 0;
  return (2 * ranked.filter((key) => relevant[key]).length) / (ranked.length + wanted);
}

/** ROC AUC: the chance that a right answer scores above a wrong one. 0.5 = blind, 1 = perfect. */
export function auc(right: number[], wrong: number[]): number {
  let wins = 0;
  for (const r of right) for (const w of wrong) wins += r > w ? 1 : r === w ? 0.5 : 0;
  return wins / (right.length * wrong.length);
}

export const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** 95% confidence interval of a mean, by bootstrap over queries. Seeded: same data, same interval. */
export function confidenceInterval(values: number[], samples = 10_000): [number, number] {
  let seed = 1;
  // Park-Miller generator
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const means = Array.from({ length: samples }, () =>
    mean(values.map(() => values[Math.floor(random() * values.length)])),
  ).sort((a, b) => a - b);
  return [means[Math.floor(samples * 0.025)], means[Math.floor(samples * 0.975)]];
}
