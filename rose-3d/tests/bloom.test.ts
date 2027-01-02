import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOOM_MS, LAYER_TIMING, bloomProgressAt, layerProgress } from '../src/geometry.js';

test('BLOOM_MS is 4500', () => assert.equal(BLOOM_MS, 4500));

test('bloomProgressAt clamps and is linear', () => {
  assert.equal(bloomProgressAt(-100), 0);
  assert.equal(bloomProgressAt(0), 0);
  assert.equal(bloomProgressAt(2250), 0.5);
  assert.equal(bloomProgressAt(4500), 1);
  assert.equal(bloomProgressAt(99999), 1);
});

test('layer timing windows match the plan', () => {
  assert.deepEqual(LAYER_TIMING.outer, { delay: 0, duration: 0.8 });
  assert.deepEqual(LAYER_TIMING.middle, { delay: 0.12, duration: 0.75 });
  assert.deepEqual(LAYER_TIMING.inner, { delay: 0.25, duration: 0.65 });
  assert.deepEqual(LAYER_TIMING.spiral, { delay: 0.42, duration: 0.58 });
});

test('layerProgress is 0 before its window and 1 after', () => {
  assert.equal(layerProgress('outer', 0), 0);
  assert.equal(layerProgress('outer', 1), 1);
  assert.equal(layerProgress('spiral', 0.42), 0);
  assert.equal(layerProgress('spiral', 1), 1);
  assert.equal(layerProgress('middle', 0), 0);
  assert.equal(layerProgress('inner', 0.24), 0);
});

test('layerProgress is monotonic and smoothstepped (midpoint 0.5)', () => {
  // middle: delay 0.12 dur 0.75 -> local 0.5 at t = 0.12 + 0.375 = 0.495
  assert.ok(Math.abs(layerProgress('middle', 0.495) - 0.5) < 1e-9);
  let prev = -1;
  for (let i = 0; i <= 20; i++) {
    const v = layerProgress('inner', i / 20);
    assert.ok(v >= prev && v >= 0 && v <= 1);
    prev = v;
  }
});

test('layerProgress clamps outside [0,1]', () => {
  assert.equal(layerProgress('outer', -1), 0);
  assert.equal(layerProgress('outer', 2), 1);
});
