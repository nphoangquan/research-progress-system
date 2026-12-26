/**
 * Text rules shared by the search query side. The index side is search_clean() and
 * search_words() in the search_entries migration: change both together.
 */

export interface QueryWord {
  /** As typed, lower case. */
  exact: string;
  /** Without accents. */
  plain: string;
  /** Says little about the topic: "của", "về"... */
  common: boolean;
}

const MAX_WORDS = 12;

// Only the accented spelling counts: "de" may well be "đề"
const COMMON_WORDS = new Set(
  'là và của các những cho trong với được một để khi ở thì mà hay bị nào gì như về có từ này đó cần tôi'.split(
    ' ',
  ),
);

export function removeAccents(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFC');
}

export function tokenize(text: string): string[] {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replaceAll('c++', 'cplusplus')
    .replaceAll('c#', 'csharp')
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(Boolean);
}

export function parseQuery(query: string): QueryWord[] {
  const words = tokenize(query)
    .slice(0, MAX_WORDS)
    .map((exact) => ({
      exact,
      plain: removeAccents(exact),
      common: COMMON_WORDS.has(exact),
    }));
  // "là gì" alone is still a query
  return words.every((word) => word.common)
    ? words.map((word) => ({ ...word, common: false }))
    : words;
}

/** Edits (insert, delete, replace, swap neighbours) between two words, or max + 1 when over max. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let beforeLast: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
      }
    }
    if (Math.min(...row) > max) return max + 1;
    beforeLast = last;
    last = row;
  }
  return last[b.length];
}

/** Known words a misspelled one may stand for, best first. Short words are too ambiguous. */
export function correctWord(word: string, vocabulary: Map<string, number>): string[] {
  if (word.length < 4 || /\d/.test(word)) return [];
  const max = word.length < 8 ? 1 : 2;
  const found: { known: string; distance: number; count: number }[] = [];
  for (const [known, count] of vocabulary) {
    // People rarely get the first letter wrong, and skipping the rest keeps this fast
    if (known[0] !== word[0] || known.length < 3) continue;
    const distance = editDistance(word, known, max);
    if (distance <= max) found.push({ known, distance, count });
  }
  return found
    .sort((a, b) => a.distance - b.distance || b.count - a.count)
    .slice(0, 3)
    .map(({ known }) => known);
}

/** Which words of a text (without accents) answer the query. "pha*" stands for any ending. */
export function matchedWords(text: string, words: string[]): string[] {
  const present = new Set(tokenize(removeAccents(text)));
  return [...present].filter((word) =>
    words.some((wanted) =>
      wanted.endsWith('*') ? word.startsWith(wanted.slice(0, -1)) : word === wanted,
    ),
  );
}

/** The stretch of text holding the most matched words, for showing under a result. */
export function makeSnippet(text: string, matches: string[], length = 220): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= length) return flat;

  const hits = [...flat.matchAll(/[\p{L}\p{N}\p{M}]+/gu)]
    .map((match) => ({ at: match.index, word: removeAccents(match[0].toLowerCase()) }))
    .filter(({ word }) => matches.includes(word));
  let start = 0;
  let best = 0;
  for (const { at } of hits) {
    const inside = new Set(
      hits.filter((hit) => hit.at >= at && hit.at < at + length - 40).map((hit) => hit.word),
    ).size;
    if (inside > best) {
      best = inside;
      start = at;
    }
  }

  start = Math.max(0, Math.min(start - 30, flat.length - length));
  if (start > 0) start = flat.indexOf(' ', start) + 1;
  const end = start + length >= flat.length ? flat.length : flat.lastIndexOf(' ', start + length);
  return `${start > 0 ? '… ' : ''}${flat.slice(start, end)}${end < flat.length ? ' …' : ''}`;
}
