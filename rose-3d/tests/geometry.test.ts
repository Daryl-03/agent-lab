import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateRoseParticles,
  BLOOM_MS,
  LAYER_TIMING,
  type ParticleSpec,
  type LayerId,
} from '../src/geometry.js';

function radial(p: ParticleSpec, pos: 'budPos' | 'openPos'): number {
  const [x, , z] = p[pos];
  return Math.hypot(x, z);
}

function maxRadial(ps: ParticleSpec[], layer: LayerId, pos: 'budPos' | 'openPos'): number {
  return Math.max(...ps.filter((p) => p.layer === layer).map((p) => radial(p, pos)));
}

test('deterministic: same seed gives identical particles', () => {
  const a = generateRoseParticles(42);
  const b = generateRoseParticles(42);
  assert.equal(a.particles.length, b.particles.length);
  assert.deepEqual(a.particles.slice(0, 200), b.particles.slice(0, 200));
  assert.deepEqual(a.particles[a.particles.length - 1], b.particles[b.particles.length - 1]);
  assert.deepEqual(a.counts, b.counts);
});

test('different seed gives different particles', () => {
  const a = generateRoseParticles(42);
  const b = generateRoseParticles(7);
  assert.notDeepEqual(a.particles.slice(0, 50), b.particles.slice(0, 50));
});

test('default counts match the plan table', () => {
  const { counts, particles } = generateRoseParticles();
  assert.equal(counts.spiral, 7000);
  assert.equal(counts.inner, 20400);
  assert.equal(counts.middle, 32000);
  assert.equal(counts.outer, 36000);
  assert.equal(counts.stem, 8000);
  assert.equal(counts.leaf, 11000);
  // Denser petal fill (correction cycle 1: close black gaps) sums to
  // 114,400 (within 60k-120k).
  assert.equal(particles.length, 114400);
  assert.equal(particles.length, Object.values(counts).reduce((s, n) => s + n, 0));
});

test('bud radius is less than 0.6x open radius for petal layers', () => {
  const { particles } = generateRoseParticles(42);
  for (const layer of ['inner', 'middle', 'outer', 'spiral'] as const) {
    const bud = maxRadial(particles, layer, 'budPos');
    const open = maxRadial(particles, layer, 'openPos');
    assert.ok(bud < 0.6 * open, `${layer}: bud ${bud} !< 0.6*open ${open}`);
  }
});

test('bud and open poses differ for petals', () => {
  const { particles } = generateRoseParticles(42);
  const petals = particles.filter((p) => ['inner', 'middle', 'outer'].includes(p.layer));
  const differing = petals.filter((p) => {
    const d = Math.hypot(p.budPos[0] - p.openPos[0], p.budPos[1] - p.openPos[1], p.budPos[2] - p.openPos[2]);
    return d > 0.1;
  });
  assert.ok(differing.length > petals.length * 0.9, `${differing.length}/${petals.length} differ`);
});

test('stem and leaves are static (bud == open)', () => {
  const { particles } = generateRoseParticles(42);
  for (const p of particles.filter((p) => p.layer === 'stem' || p.layer === 'leaf')) {
    assert.deepEqual(p.budPos, p.openPos);
  }
});

test('stem stays near the centre line and within y range', () => {
  const { particles } = generateRoseParticles(42);
  for (const p of particles.filter((p) => p.layer === 'stem')) {
    assert.ok(p.openPos[1] <= 0.2 && p.openPos[1] >= -3.25, `stem y ${p.openPos[1]}`);
    assert.ok(Math.abs(p.openPos[0]) < 0.2 && Math.abs(p.openPos[2]) < 0.12);
  }
});

test('stem top meets the head (no head-to-stem gap)', () => {
  const { particles } = generateRoseParticles(42);
  const stemYs = particles.filter((p) => p.layer === 'stem').map((p) => p.openPos[1]);
  assert.ok(Math.max(...stemYs) >= 0, `stem top ${Math.max(...stemYs)}`);
  assert.ok(Math.min(...stemYs) <= -3.1, `stem bottom ${Math.min(...stemYs)}`);
  // Correction cycle 3 (F1): the outer skirt now reaches down toward
  // the stem top to fill the underside, but no particle hangs below
  // the stem-top line as a stray strand.
  const outerMinY = Math.min(...particles.filter((p) => p.layer === 'outer').map((p) => p.openPos[1]));
  assert.ok(outerMinY > -0.1, `outer tip y ${outerMinY} hangs below the stem top`);
});

test('open head is a thick side-view dome with a filled underside', () => {
  const { particles } = generateRoseParticles(42);
  const minY = (layer: LayerId) => Math.min(...particles.filter((p) => p.layer === layer).map((p) => p.openPos[1]));
  const maxY = (layer: LayerId) => Math.max(...particles.filter((p) => p.layer === layer).map((p) => p.openPos[1]));
  const fracBelow = (layer: LayerId, y: number) => {
    const ps = particles.filter((p) => p.layer === layer);
    return ps.filter((p) => p.openPos[1] < y).length / ps.length;
  };
  // Outer skirt drops well below the old 0.55 floor (filled underside)
  // without hanging strands; middle drops moderately; inner stays high.
  assert.ok(minY('outer') < 0.45, `outer min y ${minY('outer')} should fill the underside`);
  assert.ok(minY('middle') < 0.85 && minY('middle') > 0.3, `middle min y ${minY('middle')}`);
  assert.ok(minY('inner') > 1.0, `inner min y ${minY('inner')}`);
  assert.ok(fracBelow('outer', 0.8) > 0.18, `outer below 0.8: ${fracBelow('outer', 0.8)}`);
  assert.ok(fracBelow('outer', 1.0) > 0.35, `outer below 1.0: ${fracBelow('outer', 1.0)}`);
  assert.ok(fracBelow('middle', 1.0) > 0.25, `middle below 1.0: ${fracBelow('middle', 1.0)}`);
  assert.ok(maxY('outer') < 2.0 && maxY('inner') < 2.0, 'head top in frame');
  assert.ok(maxRadial(particles, 'outer', 'openPos') >= 2.0, `outer max radial ${maxRadial(particles, 'outer', 'openPos')}`);
  // Dome thickness: top of head well above the outer skirt.
  assert.ok(maxY('inner') - minY('outer') > 1.3, 'thick layered dome');
  // The lowest outer mass is at the rim (large radial), not a central
  // hanging strand: rim particles are low on average.
  const rim = particles.filter((p) => p.layer === 'outer' && radial(p, 'openPos') > 1.9);
  assert.ok(rim.length > 100, `rim count ${rim.length}`);
  const rimMeanY = rim.reduce((s, p) => s + p.openPos[1], 0) / rim.length;
  assert.ok(rimMeanY < 0.9, `outer rim mean y ${rimMeanY}`);
  assert.ok(rim.filter((p) => p.openPos[1] < 0.8).length > rim.length * 0.4, 'rim is the low skirt');
});

test('outer/middle tips lift in bud and drop in open (orientation, not scale)', () => {
  const { particles } = generateRoseParticles(42);
  for (const [layer, minRadial, threshold] of [
    ['outer', 1.9, 0.6],
    ['middle', 1.5, 0.4],
  ] as const) {
    const tips = particles.filter((p) => p.layer === layer && radial(p, 'openPos') > minRadial);
    assert.ok(tips.length > 50, `${layer} tips ${tips.length}`);
    const meanDrop = tips.reduce((s, p) => s + (p.budPos[1] - p.openPos[1]), 0) / tips.length;
    assert.ok(meanDrop > threshold, `${layer} tip bud-open y ${meanDrop}`);
  }
});

test('bud is an upright rolled cup, diverging in orientation from open', () => {
  const { particles } = generateRoseParticles(42);
  const petals = particles.filter((p) => ['inner', 'middle', 'outer'].includes(p.layer));
  const mean = (fn: (p: ParticleSpec) => number) => petals.reduce((s, p) => s + fn(p), 0) / petals.length;
  const budMeanY = mean((p) => p.budPos[1]);
  const openMeanY = mean((p) => p.openPos[1]);
  assert.ok(budMeanY > openMeanY + 0.15, `bud mean y ${budMeanY} vs open ${openMeanY} (tips lift in bud)`);
  const spread = (pos: 'budPos' | 'openPos') => Math.max(...petals.map((p) => p[pos][1])) - Math.min(...petals.map((p) => p[pos][1]));
  assert.ok(spread('budPos') < 0.6 * spread('openPos'), `bud y spread ${spread('budPos')} vs open ${spread('openPos')}`);
  const budRad = mean((p) => radial(p, 'budPos'));
  const openRad = mean((p) => radial(p, 'openPos'));
  assert.ok(budRad < 0.45 * openRad, `bud radial ${budRad} vs open ${openRad}`);
  // Most petal particles sit higher in the bud than when open: the
  // interpolation rotates tips outward/down, not just outward.
  const lifted = petals.filter((p) => p.budPos[1] > p.openPos[1]).length;
  assert.ok(lifted > petals.length * 0.6, `lifted ${lifted}/${petals.length}`);
});

test('glyph-bearing petal/spiral/leaf points are separable but glyph-sized', () => {
  const { particles } = generateRoseParticles(42);
  // All glyph-bearing layers stay >= 0.04 (below that they read as
  // dots at default framing). Petals are capped at 0.07: larger
  // points overlapped neighbours (~13px points on ~11px spacing)
  // and merged strokes into grain in the dense head.
  for (const p of particles.filter((p) => p.layer === 'inner' || p.layer === 'middle' || p.layer === 'outer' || p.layer === 'spiral' || p.layer === 'leaf')) {
    assert.ok(p.size >= 0.04, `${p.layer} size ${p.size}`);
  }
  for (const p of particles.filter((p) => p.layer === 'inner' || p.layer === 'middle' || p.layer === 'outer')) {
    assert.ok(p.size <= 0.07, `${p.layer} size ${p.size}`);
  }
});

test('glyph indices cover both cases, colours and sizes are in range', () => {
  const { particles } = generateRoseParticles(42);
  const glyphs = new Set(particles.map((p) => p.glyphIndex));
  assert.ok([...glyphs].every((g) => g >= 0 && g < 52));
  assert.ok([...glyphs].some((g) => g < 26), 'upper case present');
  assert.ok([...glyphs].some((g) => g >= 26), 'lower case present');
  for (const p of particles) {
    assert.ok(p.color.every((c) => c >= 0 && c <= 1), `colour ${p.color}`);
    assert.ok(p.size >= 0.035 && p.size <= 0.095, `size ${p.size}`);
    assert.ok(p.seed >= 0 && p.seed < 1);
  }
});

test('petal colours are pink/magenta (r dominant), leaves/stem green (g dominant)', () => {
  const { particles } = generateRoseParticles(42);
  const petals = particles.filter((p) => ['spiral', 'inner', 'middle', 'outer'].includes(p.layer));
  assert.ok(petals.every((p) => p.color[0] > p.color[1] && p.color[0] >= p.color[2] * 0.9));
  const greens = particles.filter((p) => p.layer === 'stem' || p.layer === 'leaf');
  assert.ok(greens.every((p) => p.color[1] > p.color[0] && p.color[1] > p.color[2] * 0.8));
});
