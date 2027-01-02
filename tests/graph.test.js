import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLinePath, buildAreaPath } from '../src/graph.js';

const samples = [
  { second: 1, wpm: 20, rawWpm: 25, accuracy: 90 },
  { second: 2, wpm: 40, rawWpm: 45, accuracy: 92 },
  { second: 3, wpm: 60, rawWpm: 65, accuracy: 95 },
];

test('line path is non-empty for >= 2 samples and starts with M', () => {
  const path = buildLinePath(samples, 300, 120, 10);
  assert.ok(path.length > 0);
  assert.ok(path.startsWith('M'));
  assert.ok(path.includes('L'));
});

test('line path is monotonic in x for increasing seconds', () => {
  const path = buildLinePath(samples, 300, 120, 10);
  const xs = [...path.matchAll(/[ML] (-?[\d.]+) /g)].map((m) => Number(m[1]));
  assert.deepEqual(xs, [...xs].sort((a, b) => a - b));
});

test('higher wpm maps to a smaller (higher) y within one series', () => {
  const path = buildLinePath(
    [{ second: 1, wpm: 10 }, { second: 2, wpm: 100 }], 100, 100, 10,
  );
  const ys = [...path.matchAll(/[ML] [\d.]+ ([\d.]+)/g)].map((m) => Number(m[1]));
  assert.equal(ys.length, 2);
  assert.ok(ys[1] < ys[0]);
});

test('area path closes back to the baseline', () => {
  const path = buildAreaPath(samples, 300, 120, 10);
  assert.ok(path.startsWith('M'));
  assert.ok(path.endsWith('Z'));
  assert.ok(path.includes('L'));
});

test('single sample does not throw and returns a non-empty path', () => {
  assert.ok(buildLinePath([{ second: 1, wpm: 30 }], 200, 100, 10).length > 0);
  assert.ok(buildAreaPath([{ second: 1, wpm: 30 }], 200, 100, 10).length > 0);
});

test('empty samples return an empty path', () => {
  assert.equal(buildLinePath([], 200, 100, 10), '');
  assert.equal(buildAreaPath([], 200, 100, 10), '');
});

test('all-zero samples do not produce NaN', () => {
  const path = buildLinePath([{ second: 1, wpm: 0 }, { second: 2, wpm: 0 }], 200, 100, 10);
  assert.ok(!path.includes('NaN'));
});
