import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WIDTH,
  HEIGHT,
  FRAME_MS,
  GLYPH_ROLE,
  FRAMES,
  frameIndexAt,
} from '../src/rose.js';

const PETAL_GLYPHS = new Set(['@', '#', '+', 'o', '*']);
const LEAF_GLYPHS = new Set(['Y', 'y', '^']);

function bloomWidth(frame) {
  let min = Infinity;
  let max = -Infinity;
  for (let r = 0; r < 16; r += 1) {
    for (let c = 0; c < WIDTH; c += 1) {
      if (PETAL_GLYPHS.has(frame[r][c])) {
        min = Math.min(min, c);
        max = Math.max(max, c);
      }
    }
  }
  return max - min + 1;
}

function leafSides(frame) {
  let left = false;
  let right = false;
  for (let r = 16; r < HEIGHT; r += 1) {
    for (let c = 0; c < WIDTH; c += 1) {
      if (!LEAF_GLYPHS.has(frame[r][c])) continue;
      if (c < 24) left = true;
      if (c > 25) right = true;
    }
  }
  return { left, right };
}

test('constants match the 50 x 30, 12-frame, 500 ms spec', () => {
  assert.equal(WIDTH, 50);
  assert.equal(HEIGHT, 30);
  assert.equal(FRAME_MS, 500);
  assert.equal(FRAMES.length, 12);
});

test('every frame is exactly 30 rows of exactly 50 characters', () => {
  for (const [i, frame] of FRAMES.entries()) {
    assert.equal(frame.length, HEIGHT, `frame ${i} row count`);
    for (const [r, row] of frame.entries()) {
      assert.equal(row.length, WIDTH, `frame ${i} row ${r} length`);
    }
  }
});

test('only the 13 allowed ASCII glyphs (plus space) are used', () => {
  const allowed = new Set(['@', '#', '+', 'o', '*', 'Y', 'y', '^', '|', '/', '\\', '.', '-']);
  assert.deepEqual(new Set(Object.keys(GLYPH_ROLE)), allowed);
  for (const frame of FRAMES) {
    for (const row of frame) {
      for (const ch of row) {
        const code = ch.codePointAt(0);
        assert.ok(code >= 0x20 && code <= 0x7e, `non-ASCII glyph ${JSON.stringify(ch)}`);
        assert.ok(ch === ' ' || allowed.has(ch), `disallowed glyph ${JSON.stringify(ch)}`);
        if (ch !== ' ') assert.ok(ch in GLYPH_ROLE, `unmapped glyph ${JSON.stringify(ch)}`);
      }
    }
  }
});

test('all 12 frames are distinct', () => {
  assert.equal(new Set(FRAMES.map((f) => f.join('\n'))).size, FRAMES.length);
});

test('frameIndexAt clamps and steps every 500 ms', () => {
  assert.equal(frameIndexAt(-1000), 0);
  assert.equal(frameIndexAt(-1), 0);
  assert.equal(frameIndexAt(0), 0);
  assert.equal(frameIndexAt(499), 0);
  assert.equal(frameIndexAt(500), 1);
  assert.equal(frameIndexAt(5499), 10);
  assert.equal(frameIndexAt(5500), 11);
  assert.equal(frameIndexAt(999999), 11);
});

test('bloom widens from bud to full bloom', () => {
  assert.ok(bloomWidth(FRAMES[0]) <= 9, `frame 0 width ${bloomWidth(FRAMES[0])}`);
  assert.ok(bloomWidth(FRAMES[5]) > bloomWidth(FRAMES[0]));
  assert.ok(bloomWidth(FRAMES[11]) >= 30, `final width ${bloomWidth(FRAMES[11])}`);
  assert.ok(bloomWidth(FRAMES[11]) > bloomWidth(FRAMES[0]));
});

test('frame 0 is a compact bud in rows 6-11 only', () => {
  const frame = FRAMES[0];
  for (let r = 0; r < 6; r += 1) {
    assert.ok(![...frame[r]].some((c) => PETAL_GLYPHS.has(c)), `row ${r} should be empty of petals`);
  }
  const budRows = frame.slice(6, 12).join('');
  assert.ok([...budRows].some((c) => c === '@' || c === '#'));
  assert.ok(![...frame.slice(12, 16).join('')].some((c) => PETAL_GLYPHS.has(c)));
});

test('leaves appear progressively: none, left only, then both', () => {
  assert.deepEqual(leafSides(FRAMES[0]), { left: false, right: false });
  assert.deepEqual(leafSides(FRAMES[1]), { left: true, right: false });
  for (let i = 2; i < FRAMES.length; i += 1) {
    assert.deepEqual(leafSides(FRAMES[i]), { left: true, right: true }, `frame ${i}`);
  }
});

test('stem, leaves and ground rows (16-29) are identical from frame 2 onward', () => {
  const base = FRAMES[2].slice(16);
  for (let i = 3; i < FRAMES.length; i += 1) {
    assert.deepEqual(FRAMES[i].slice(16), base, `frame ${i} rows 16-29`);
  }
  // Stem columns 24-25 stay put in the bloom-overlap rows 12-15 too.
  for (let i = 7; i < FRAMES.length; i += 1) {
    for (let r = 12; r < 16; r += 1) {
      assert.equal(FRAMES[i][r].slice(24, 26), FRAMES[6][r].slice(24, 26), `frame ${i} row ${r} stem`);
    }
  }
});

test('final frame is a full rose: all petal glyphs, stem, leaves and ground', () => {
  const final = FRAMES[11];
  const text = final.join('\n');
  for (const glyph of ['@', '#', '+', 'o', '*']) {
    assert.ok(text.includes(glyph), `missing petal glyph ${glyph}`);
  }
  assert.ok(final.slice(12, 29).join('').includes('|'), 'stem present');
  assert.ok(final[29].trim().length > 0, 'ground line present');
  assert.ok(final.slice(2, 16).join('').trim().length > 0, 'bloom occupies rows 2-15');
});
