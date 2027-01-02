import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOOM_MS, LAYER_TIMING, bloomProgressAt } from '../src/geometry.js';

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

// layerProgress removed in correction cycle 1 (F5): unused dead code —
// the shader computes the per-particle smoothstep from LAYER_TIMING
// via aBloomDelay/aBloomDuration, which is tested via geometry counts
// and bloom windows above.
