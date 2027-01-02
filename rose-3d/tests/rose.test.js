import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOOM_MS,
  generateRoseSpec,
  poseAt,
  bloomProgressAt,
  layerProgress,
  headBoundingRadius,
} from '../src/rose.js';

const LETTER_RE = /^[A-Za-z]$/;
const GREEN = new Set(['#2d6a4f', '#40916c', '#74c69d']);

function headGlyphs(spec) {
  return spec.glyphs.filter((g) => !g.isStatic);
}

test('determinism: same seed produces identical spec', () => {
  const a = generateRoseSpec(42);
  const b = generateRoseSpec(42);
  assert.deepEqual(a, b);
  const c = generateRoseSpec(7);
  assert.notDeepEqual(a.glyphs, c.glyphs);
});

test('glyph count is within 380-520', () => {
  const { glyphs } = generateRoseSpec(42);
  assert.ok(glyphs.length >= 380 && glyphs.length <= 520, `count=${glyphs.length}`);
});

test('every glyph is a single A-Z/a-z letter, both cases present', () => {
  const { glyphs } = generateRoseSpec(42);
  assert.ok(glyphs.every((g) => LETTER_RE.test(g.letter)), 'non-letter glyph');
  assert.ok(glyphs.some((g) => g.letter >= 'A' && g.letter <= 'Z'));
  assert.ok(glyphs.some((g) => g.letter >= 'a' && g.letter <= 'z'));
});

test('all four petal layers present with distinct colours', () => {
  const { glyphs } = generateRoseSpec(42);
  const byLayer = {};
  for (const g of headGlyphs({ glyphs })) {
    (byLayer[g.layer] ??= new Set()).add(g.color);
  }
  for (const layer of ['spiral', 'inner', 'middle', 'outer']) {
    assert.ok(byLayer[layer]?.size >= 1, `missing layer ${layer}`);
  }
  // Layer-defining colours: spiral deepest, inner, middle distinct.
  assert.ok([...byLayer.spiral].includes('#8e1f2f'));
  assert.ok([...byLayer.inner].includes('#c9184a'));
  assert.ok([...byLayer.middle].includes('#e6396b'));
  assert.ok([...byLayer.outer].includes('#ff7096'));
  assert.ok([...byLayer.outer].includes('#ffb3c6'), 'outer pale tips');
  assert.equal(byLayer.spiral.size, 1);
  assert.equal(byLayer.inner.size, 1);
  assert.equal(byLayer.middle.size, 1);
});

test('stem and leaf glyphs are green and static', () => {
  const { glyphs } = generateRoseSpec(42);
  const stem = glyphs.filter((g) => g.layer === 'stem');
  const leaves = glyphs.filter((g) => g.layer === 'leaf');
  assert.ok(stem.length >= 20, `stem=${stem.length}`);
  assert.ok(leaves.length >= 30, `leaves=${leaves.length}`);
  assert.ok(stem.every((g) => GREEN.has(g.color) && g.isStatic));
  assert.ok(leaves.every((g) => GREEN.has(g.color) && g.isStatic));
});

test('bud bounding radius is smaller than open bounding radius', () => {
  const spec = generateRoseSpec(42);
  const bud = headBoundingRadius(spec, 0);
  const open = headBoundingRadius(spec, 1);
  assert.ok(bud < open, `bud=${bud} open=${open}`);
  assert.ok(bud < 0.6 * open + 0.35, `bud not compact enough: ${bud} vs ${open}`);
});

test('poseAt changes between t=0 and t=1 for petal glyphs', () => {
  const { glyphs } = generateRoseSpec(42);
  const petal = headGlyphs({ glyphs })[0];
  const bud = poseAt(petal, 0);
  const open = poseAt(petal, 1);
  assert.notDeepEqual(bud.position, open.position);
  assert.notDeepEqual(bud.rotation, open.rotation);
  // poseAt clamps out-of-range t
  assert.deepEqual(poseAt(petal, -1), bud);
  assert.deepEqual(poseAt(petal, 2), open);
});

test('static stem/leaf poses do not change with t', () => {
  const { glyphs } = generateRoseSpec(42);
  for (const g of glyphs.filter((x) => x.isStatic)) {
    assert.deepEqual(poseAt(g, 0), poseAt(g, 1));
    assert.deepEqual(poseAt(g, 0.37), poseAt(g, 0));
  }
});

test('bloomProgressAt clamps and hits midpoint', () => {
  assert.equal(BLOOM_MS, 4000);
  assert.equal(bloomProgressAt(-100), 0);
  assert.equal(bloomProgressAt(0), 0);
  assert.equal(bloomProgressAt(2000), 0.5);
  assert.equal(bloomProgressAt(4000), 1);
  assert.equal(bloomProgressAt(99999), 1);
});

test('outer layer reaches p=1 before inner; spiral is last', () => {
  assert.equal(layerProgress('outer', 0.8), 1);
  assert.ok(layerProgress('inner', 0.8) < 1, 'inner should not be done at 0.8');
  assert.equal(layerProgress('inner', 0.9), 1);
  assert.ok(layerProgress('spiral', 0.9) < 1, 'spiral should be last');
  assert.equal(layerProgress('spiral', 1), 1);
  assert.equal(layerProgress('outer', 0), 0);
  assert.ok(layerProgress('middle', 0.5) > layerProgress('inner', 0.5));
});

test('plane sizes are within 0.28-0.42', () => {
  const { glyphs } = generateRoseSpec(42);
  assert.ok(glyphs.every((g) => g.size >= 0.28 && g.size <= 0.42));
});
