// Pure scoring. No DOM, no clock. See plan §4.4 (normative).
// Accuracy/raw WPM are event-based: counters are maintained at insertion
// time, so deleting an error and retyping it does not erase the error.
// Final WPM uses the configured duration (not measured wall-clock) so
// results are deterministic regardless of timer drift. Samples use
// their integer second as elapsed.

export function createStats() {
  return { totalKeystrokes: 0, correctKeystrokes: 0 };
}

export function recordKeystroke(stats, typedChar, expectedChar) {
  stats.totalKeystrokes += 1;
  if (expectedChar !== undefined && typedChar === expectedChar) {
    stats.correctKeystrokes += 1;
  }
  return stats;
}

export function round1(x) {
  return Math.round(x * 10) / 10;
}

function countFinalChars(typed, target) {
  const n = Math.min(typed.length, target.length);
  let correctChars = 0;
  let incorrectChars = 0;
  for (let i = 0; i < n; i += 1) {
    if (typed[i] === target[i]) {
      if (target[i] !== ' ') correctChars += 1;
    } else {
      incorrectChars += 1;
    }
  }
  incorrectChars += Math.max(0, typed.length - target.length);
  return { correctChars, incorrectChars };
}

export function computeMetrics(typed, target, stats, elapsedSeconds) {
  const { correctChars, incorrectChars } = countFinalChars(typed, target);
  const minutes = elapsedSeconds / 60;
  return {
    correctChars,
    incorrectChars,
    totalKeystrokes: stats.totalKeystrokes,
    correctKeystrokes: stats.correctKeystrokes,
    wpm: minutes > 0 ? Math.round((correctChars / 5) / minutes) : 0,
    rawWpm: minutes > 0 ? Math.round((stats.totalKeystrokes / 5) / minutes) : 0,
    accuracy: stats.totalKeystrokes === 0
      ? 0
      : round1((stats.correctKeystrokes / stats.totalKeystrokes) * 100),
  };
}

// Per-second sample: same formulas as final metrics but with elapsed
// = the integer second, and wpm/rawWpm kept at 1 decimal (final
// metrics round to integers; samples need the finer granularity for
// the graph). accuracy is also 1 decimal.
export function sampleAt(stats, typed, target, second) {
  const { correctChars } = countFinalChars(typed, target);
  const minutes = second / 60;
  return {
    second,
    wpm: minutes > 0 ? round1((correctChars / 5) / minutes) : 0,
    rawWpm: minutes > 0 ? round1((stats.totalKeystrokes / 5) / minutes) : 0,
    accuracy: stats.totalKeystrokes === 0
      ? 0
      : round1((stats.correctKeystrokes / stats.totalKeystrokes) * 100),
  };
}

export function computeConsistency(samples) {
  if (!Array.isArray(samples) || samples.length < 3) return null;
  const values = samples.map((s) => (typeof s === 'number' ? s : s.wpm));
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (!(mean > 0)) return null;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  const stdDev = Math.sqrt(variance);
  return round1(Math.min(100, Math.max(0, 100 - (stdDev / mean) * 100)));
}
