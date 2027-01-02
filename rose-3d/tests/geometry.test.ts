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
  // Outer petal tips droop below the head underside, around the stem top.
  const outerMinY = Math.min(...particles.filter((p) => p.layer === 'outer').map((p) => p.openPos[1]));
  assert.ok(outerMinY < -0.3, `outer tip y ${outerMinY}`);
});

test('glyph-bearing petal/spiral points are large enough to read as letters', () => {
  const { particles } = generateRoseParticles(42);
  for (const p of particles.filter((p) => p.layer === 'inner' || p.layer === 'middle' || p.layer === 'outer' || p.layer === 'spiral')) {
    assert.ok(p.size >= 0.05, `${p.layer} size ${p.size}`);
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
