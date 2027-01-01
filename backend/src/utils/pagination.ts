import type { Request } from 'express';

const atLeastOne = (value: unknown, fallback: number) =>
  Math.max(1, parseInt(String(value), 10) || fallback);

/** Page numbers from the address. However many rows are asked for, one answer has at most max. */
export const getPage = ({ page, limit }: Request['query'], defaultLimit: number, max = 100) => {
  const pageNum = atLeastOne(page, 1);
  const limitNum = Math.min(atLeastOne(limit, defaultLimit), max);
  return { pageNum, limitNum, skip: (pageNum - 1) * limitNum };
};
