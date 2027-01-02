import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraphSVG, getGraphState } from '../src/graph.js';

const sample = (elapsedSec, wpm, rawWpm, accuracy) => ({ elapsedSec, wpm, rawWpm, accuracy });

test('getGraphState: zero samples is the empty state, never throws', () => {
  const state = getGraphState([]);
  assert.equal(state.kind, 'empty');
  assert.match(state.html, /class="graph-empty"/);
  assert.match(state.html, /Not enough samples/);
  assert.match(state.summary, /fewer than two samples/);
});

test('getGraphState: one sample is the empty state, never throws', () => {
  const state = getGraphState([sample(1, 10, 12, 90)]);
  assert.equal(state.kind, 'empty');
  assert.match(state.html, /class="graph-empty"/);
  assert.match(state.summary, /fewer than two samples/);
});

test('getGraphState: two or more samples render an SVG graph with a summary', () => {
  const state = getGraphState([
    sample(1, 0, 0, 0),
    sample(2, 10, 12, 90),
    sample(15, 6, 7, 100),
  ]);
  assert.equal(state.kind, 'svg');
  assert.match(state.html, /<svg[^>]*role="img"[^>]*aria-label="/);
  assert.match(state.html, /<polyline[^>]*stroke="var\(--accent\)"/);
  assert.match(state.html, /<polyline[^>]*stroke-dasharray/);
  assert.match(state.summary, /over 15 seconds/);
  assert.match(state.summary, /final WPM 6/);
  assert.match(state.summary, /raw WPM 7/);
  assert.match(state.summary, /accuracy 100\.0%/);
});

test('buildGraphSVG: plots both WPM and raw WPM polylines', () => {
  const svg = buildGraphSVG([sample(1, 5, 6, 100), sample(2, 10, 11, 100)]);
  assert.match(svg, /<svg/);
  assert.equal((svg.match(/<polyline/g) || []).length, 2);
  assert.match(svg, /WPM/);
  assert.match(svg, /raw WPM/);
});
