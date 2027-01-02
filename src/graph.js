// Pure performance-graph decision + SVG builder. No DOM access.
// main.js only assigns the returned html/summary into the DOM, so the
// <2-sample empty state (unreachable via the UI, which only finishes at
// expiry after >=1 sample/sec) is exercised by tests/graph.test.js.
import { displayWpm, formatAccuracy } from './calculations.js';

export function buildGraphSVG(samples) {
  const width = 720;
  const height = 220;
  const pad = { left: 42, right: 14, top: 14, bottom: 30 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const maxWpm = Math.max(...samples.map((s) => Math.max(s.wpm, s.rawWpm)), 1);
  const yMax = Math.max(10, Math.ceil(maxWpm * 1.15));
  const xMax = Math.max(...samples.map((s) => s.elapsedSec), 1);
  const x = (sec) => pad.left + (sec / xMax) * plotW;
  const y = (v) => pad.top + plotH - (v / yMax) * plotH;
  const points = (key) => samples.map((s) => `${x(s.elapsedSec).toFixed(1)},${y(s[key]).toFixed(1)}`).join(' ');

  const grid = [];
  for (let i = 0; i <= 4; i += 1) {
    const value = (yMax * i) / 4;
    grid.push(
      `<line x1="${pad.left}" y1="${y(value)}" x2="${width - pad.right}" y2="${y(value)}" stroke="var(--border)" stroke-width="1"/>`,
      `<text x="${pad.left - 6}" y="${y(value) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${Math.round(value)}</text>`,
    );
  }
  const xLabels = [samples[0], samples[Math.floor(samples.length / 2)], samples[samples.length - 1]];
  const seen = new Set();
  const xText = [];
  for (const s of xLabels) {
    const key = Math.round(s.elapsedSec);
    if (seen.has(key)) continue;
    seen.add(key);
    xText.push(`<text x="${x(s.elapsedSec)}" y="${height - 8}" text-anchor="middle" font-size="11" fill="var(--muted)">${Math.round(s.elapsedSec)}s</text>`);
  }
  const last = samples[samples.length - 1];
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Performance graph: WPM and raw WPM over ${Math.round(last.elapsedSec)} seconds. Final WPM ${displayWpm(last.wpm)}, raw WPM ${displayWpm(last.rawWpm)}, accuracy ${formatAccuracy(last.accuracy)}.">
    ${grid.join('')}
    <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" stroke="var(--border)" stroke-width="1"/>
    <polyline points="${points('rawWpm')}" fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="5 4"/>
    <polyline points="${points('wpm')}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>
    ${xText.join('')}
    <text x="${pad.left + 4}" y="${pad.top + 4}" font-size="12" fill="var(--accent)">— WPM</text>
    <text x="${pad.left + 70}" y="${pad.top + 4}" font-size="12" fill="var(--muted)">- - raw WPM</text>
  </svg>`;
}

export function getGraphState(samples) {
  if (samples.length < 2) {
    return {
      kind: 'empty',
      html: '<p class="graph-empty">Not enough samples to draw a graph for this run — keep typing for a full second or two next time.</p>',
      summary: 'Performance graph unavailable: fewer than two samples were recorded.',
    };
  }
  const last = samples[samples.length - 1];
  return {
    kind: 'svg',
    html: buildGraphSVG(samples),
    summary: `Performance graph over ${Math.round(last.elapsedSec)} seconds: final WPM ${displayWpm(last.wpm)}, raw WPM ${displayWpm(last.rawWpm)}, accuracy ${formatAccuracy(last.accuracy)}.`,
  };
}
