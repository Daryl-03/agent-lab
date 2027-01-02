// Pure metric calculations. No DOM access. See plan §3.3 (contract).

export function countCorrect(target, typed) {
  let count = 0;
  const limit = Math.min(target.length, typed.length);
  for (let i = 0; i < limit; i += 1) {
    if (typed[i] === target[i]) count += 1;
  }
  return count;
}

export function computeStats(target, typed, elapsedMs) {
  const totalChars = typed.length;
  const correctChars = countCorrect(target, typed);
  const incorrectChars = totalChars - correctChars;
  const accuracy = totalChars === 0 ? 0 : (correctChars / totalChars) * 100;
  let wpm = 0;
  let rawWpm = 0;
  if (elapsedMs > 0) {
    const minutes = elapsedMs / 60000;
    wpm = (correctChars / 5) / minutes;
    rawWpm = (totalChars / 5) / minutes;
  }
  return { correctChars, incorrectChars, totalChars, wpm, rawWpm, accuracy, elapsedMs };
}

export function displayWpm(value) {
  return Math.round(value);
}

export function formatAccuracy(value) {
  return `${value.toFixed(1)}%`;
}

export function makeSample(target, typed, elapsedMs) {
  const stats = computeStats(target, typed, elapsedMs);
  return {
    elapsedSec: elapsedMs / 1000,
    wpm: stats.wpm,
    rawWpm: stats.rawWpm,
    accuracy: stats.accuracy,
  };
}

// Full-precision result entry (history / bests). Display rounding is applied
// at render time only, so best comparisons never see rounded values.
export function buildResult({
  target,
  typed,
  elapsedMs,
  duration,
  language,
  timestampISO = new Date().toISOString(),
}) {
  const stats = computeStats(target, typed, elapsedMs);
  return {
    duration,
    language,
    wpm: stats.wpm,
    rawWpm: stats.rawWpm,
    accuracy: stats.accuracy,
    correctChars: stats.correctChars,
    incorrectChars: stats.incorrectChars,
    totalChars: stats.totalChars,
    elapsedMs,
    timestampISO,
  };
}

export function isBetterResult(candidate, existing) {
  if (!existing || typeof existing.wpm !== 'number' || typeof existing.accuracy !== 'number') {
    return true;
  }
  if (candidate.wpm !== existing.wpm) return candidate.wpm > existing.wpm;
  return candidate.accuracy > existing.accuracy;
}
