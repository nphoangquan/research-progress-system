// Ranking and measuring formulas, against values worked out by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  auc,
  confidenceInterval,
  f1,
  fuse,
  ndcg,
  recall,
  reciprocalRank,
} from '../src/utils/searchScore.ts';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-4, `${actual}`);

test('nDCG, recall and reciprocal rank', () => {
  const relevant = { a: 2, b: 1 };
  assert.equal(ndcg(['a', 'b'], relevant, 10), 1);
  // (1/log2(2) + 3/log2(3)) / (3/log2(2) + 1/log2(3))
  close(ndcg(['b', 'a'], relevant, 10), 0.7967);
  assert.equal(ndcg(['x'], relevant, 10), 0);
  assert.equal(recall(['x', 'a', 'b'], relevant, 2), 0.5);
  assert.equal(reciprocalRank(['x', 'a'], relevant), 0.5);
  assert.equal(reciprocalRank([], relevant), 0);
});

test('F1 rewards showing nothing when there is no answer', () => {
  close(f1(['a', 'x', 'y'], { a: 2, b: 1 }), 0.4);
  assert.equal(f1([], {}), 1);
  assert.equal(f1(['x'], {}), 0);
});

test('AUC: blind is 0.5, perfect is 1', () => {
  assert.equal(auc([0.9, 0.8], [0.1, 0.2]), 1);
  assert.equal(auc([0.5], [0.5]), 0.5);
});

test('the confidence interval holds the mean and repeats exactly', () => {
  const values = [0, 0, 1, 1, 1, 0, 1, 1];
  const [low, high] = confidenceInterval(values);
  assert.ok(low < 0.625 && high > 0.625 && low >= 0 && high <= 1);
  assert.deepEqual(confidenceInterval(values), [low, high]);
});

const options = { alpha: 0.5, minCosine: 0.6, maxGap: 0.2 };

test('fusion: weighs both rankings', () => {
  const words = [
    { key: 'a', score: 10, literal: true },
    { key: 'b', score: 5, literal: false },
  ];
  const cosines = new Map([
    ['a', 0.2],
    ['b', 0.8],
    ['c', 0.7],
  ]);
  const merged = fuse(words, cosines, options);
  // a = .5·1.2/1.8 + .5·1, b = .5·1 + .5·.5, c = .5·1.7/1.8
  assert.deepEqual(
    merged.map(({ key }) => key),
    ['a', 'b', 'c'],
  );
  close(merged[0].score, 0.8333);
  close(merged[1].score, 0.75);
  close(merged[2].score, 0.4722);
});

test('fusion: meaning must be close, and not far behind the closest', () => {
  const found = (words, cosines) =>
    fuse(words, new Map(Object.entries(cosines)), options).map(({ key }) => key);
  assert.deepEqual(found([], { best: 0.9, near: 0.75, behind: 0.65 }), ['best', 'near']);
  assert.deepEqual(found([], { far: 0.5 }), []);
  // Words alone: kept when literal, otherwise only if the meaning agrees
  const loose = [{ key: 'x', score: 3, literal: false }];
  assert.deepEqual(found(loose, { x: 0.5 }), []);
  assert.deepEqual(found(loose, { x: 0.7 }), ['x']);
  assert.deepEqual(found([{ ...loose[0], literal: true }], { x: 0.1 }), ['x']);
  assert.deepEqual(found(loose, {}), ['x'], 'not embedded yet');
});
