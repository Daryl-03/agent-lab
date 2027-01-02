// Pure SVG path builders from per-second samples. No DOM.

function fmt(n) {
  return String(Math.round(n * 10) / 10);
}

function normalizePadding(padding) {
  if (typeof padding === 'number') {
    return { top: padding, right: padding, bottom: padding, left: padding };
  }
  const p = padding ?? {};
  return {
    top: p.top ?? p.y ?? 8,
    right: p.right ?? p.x ?? 8,
    bottom: p.bottom ?? p.y ?? 8,
    left: p.left ?? p.x ?? 8,
  };
}

function pointsFor(samples, width, height, padding) {
  const pad = normalizePadding(padding);
  const innerWidth = Math.max(0, width - pad.left - pad.right);
  const innerHeight = Math.max(0, height - pad.top - pad.bottom);
  const seconds = samples.map((s) => (typeof s === 'number' ? s : (s.second ?? 0)));
  const values = samples.map((s) => (typeof s === 'number' ? s : (s.wpm ?? 0)));
  const minSecond = Math.min(...seconds, 0);
  const maxSecond = Math.max(...seconds, 1);
  const maxValue = Math.max(...values, 0);
  const scaleMax = maxValue > 0 ? maxValue : 1;
  return values.map((value, i) => {
    const x = seconds.length > 1 && maxSecond !== minSecond
      ? pad.left + ((seconds[i] - minSecond) / (maxSecond - minSecond)) * innerWidth
      : pad.left + innerWidth / 2;
    const y = pad.top + innerHeight - (value / scaleMax) * innerHeight;
    return { x, y };
  });
}

export function buildLinePath(samples, width, height, padding) {
  if (!Array.isArray(samples) || samples.length === 0) return '';
  const points = pointsFor(samples, width, height, padding);
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p.x)} ${fmt(p.y)}`).join(' ');
}

export function buildAreaPath(samples, width, height, padding) {
  if (!Array.isArray(samples) || samples.length === 0) return '';
  const pad = normalizePadding(padding);
  const baseline = pad.top + Math.max(0, height - pad.top - pad.bottom);
  const points = pointsFor(samples, width, height, padding);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p.x)} ${fmt(p.y)}`).join(' ');
  const first = points[0];
  const last = points[points.length - 1];
  return `${line} L ${fmt(last.x)} ${fmt(baseline)} L ${fmt(first.x)} ${fmt(baseline)} Z`;
}
