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
  // Correction cycle 3 (F3): staggered later so bloom 0.5 is still
  // partly rolled (inner/spiral barely started, outer only ~half
  // unfurled) and mid->open is a real orientation change, not a
  // size change. Every layer still completes by global bloom 1.
  assert.deepEqual(LAYER_TIMING.outer, { delay: 0, duration: 0.95 });
  assert.deepEqual(LAYER_TIMING.middle, { delay: 0.18, duration: 0.82 });
  assert.deepEqual(LAYER_TIMING.inner, { delay: 0.35, duration: 0.65 });
  assert.deepEqual(LAYER_TIMING.spiral, { delay: 0.55, duration: 0.45 });
  for (const [layer, w] of Object.entries(LAYER_TIMING)) {
    if (layer === 'stem' || layer === 'leaf') continue;
    assert.ok(w.delay + w.duration <= 1.0 + 1e-9, `${layer} ends after bloom`);
  }
});

test('at global bloom 0.5 inner/spiral are still rolled, outer is only half open', () => {
  // Independent smoothstep, mirroring the vertex shader's per-layer
  // progress: p = smoothstep(clamp((t-delay)/duration)).
  const progress = (w: { delay: number; duration: number }, t: number) => {
    const x = Math.min(1, Math.max(0, (t - w.delay) / w.duration));
    return x * x * (3 - 2 * x);
  };
  assert.equal(progress(LAYER_TIMING.spiral, 0.5), 0);
  assert.ok(progress(LAYER_TIMING.inner, 0.5) < 0.25, `inner ${progress(LAYER_TIMING.inner, 0.5)}`);
  assert.ok(progress(LAYER_TIMING.middle, 0.5) < 0.45, `middle ${progress(LAYER_TIMING.middle, 0.5)}`);
  const outer = progress(LAYER_TIMING.outer, 0.5);
  assert.ok(outer > 0.35 && outer < 0.65, `outer ${outer}`);
  for (const w of [LAYER_TIMING.outer, LAYER_TIMING.middle, LAYER_TIMING.inner, LAYER_TIMING.spiral]) {
    assert.equal(progress(w, 1), 1);
  }
});

// layerProgress removed in correction cycle 1 (F5): unused dead code —
// the shader computes the per-particle smoothstep from LAYER_TIMING
// via aBloomDelay/aBloomDuration, which is tested via geometry counts
// and bloom windows above.
