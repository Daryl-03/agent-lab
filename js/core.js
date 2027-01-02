'use strict';

/**
 * Cadence — pure typing-test logic.
 *
 * No DOM, no storage, no globals beyond the exported namespace, so the
 * same file runs in the browser and under Node's test runner.
 *
 * Calculation definitions (kept deliberately standard / Monkeytype-like):
 *   WPM        = (correct characters currently on screen / 5) / elapsed minutes
 *   Raw WPM    = (all characters currently typed / 5) / elapsed minutes
 *   Accuracy   = correct keystrokes / all keystrokes (backspace excluded,
 *                so fixing a mistake does not erase the original error)
 *   Consistency = 100 - (stdDev / mean * 100) over per-second WPM samples,
 *                clamped to [0, 100]. 0 when there is no usable data.
 */

(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.CadenceCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const CHARS_PER_WORD = 5;
  const DURATIONS = [15, 30, 60, 120];
  const LANGUAGES = ['en', 'fr'];

  function assertFiniteNonNegative(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new TypeError(`${name} must be a finite, non-negative number`);
    }
  }

  function calculateWpm(correctChars, elapsedSeconds) {
    assertFiniteNonNegative(correctChars, 'correctChars');
    assertFiniteNonNegative(elapsedSeconds, 'elapsedSeconds');
    if (elapsedSeconds <= 0) return 0;
    return (correctChars / CHARS_PER_WORD) / (elapsedSeconds / 60);
  }

  function calculateRawWpm(typedChars, elapsedSeconds) {
    assertFiniteNonNegative(typedChars, 'typedChars');
    assertFiniteNonNegative(elapsedSeconds, 'elapsedSeconds');
    if (elapsedSeconds <= 0) return 0;
    return (typedChars / CHARS_PER_WORD) / (elapsedSeconds / 60);
  }

  function calculateAccuracy(correctKeystrokes, totalKeystrokes) {
    if (totalKeystrokes <= 0) return 0;
    if (correctKeystrokes < 0 || totalKeystrokes < 0) {
      throw new TypeError('keystroke counts must be non-negative');
    }
    return Math.min(100, Math.max(0, (correctKeystrokes / totalKeystrokes) * 100));
  }

  function mean(values) {
    if (!values.length) return 0;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  }

  function standardDeviation(values) {
    if (values.length < 2) return 0;
    const m = mean(values);
    const variance = values.reduce((sum, v) => sum + (v - m) * (v - m), 0) / values.length;
    return Math.sqrt(variance);
  }

  function calculateConsistency(perSecondWpm) {
    if (!Array.isArray(perSecondWpm) || perSecondWpm.length < 2) return 0;
    const m = mean(perSecondWpm);
    if (m <= 0) return 0;
    const cv = standardDeviation(perSecondWpm) / m;
    return Math.min(100, Math.max(0, 100 - cv * 100));
  }

  /** Shuffle a copy of `items` with Fisher-Yates (rng returns [0, 1)). */
  function shuffled(items, rng) {
    const result = items.slice();
    const random = rng || Math.random;
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  /**
   * A "shuffle bag": hands out words in shuffled order, refilling (and
   * shuffling again) when exhausted. Never repeats the previous word
   * across a refill boundary.
   */
  function createWordBag(words, rng) {
    if (!Array.isArray(words) || words.length === 0) {
      throw new TypeError('createWordBag requires a non-empty word list');
    }
    const random = rng || Math.random;
    let bag = [];
    let lastWord = null;

    function refill() {
      bag = shuffled(words, random);
      if (bag.length > 1 && bag[0] === lastWord) {
        // Avoid an immediate repeat across the refill boundary.
        [bag[0], bag[1]] = [bag[1], bag[0]];
      }
    }

    refill();
    return {
      next() {
        if (!bag.length) refill();
        lastWord = bag.shift();
        return lastWord;
      },
      peekCount() {
        return bag.length;
      },
    };
  }

  function generateWords(words, count, rng) {
    if (!Number.isInteger(count) || count <= 0) {
      throw new TypeError('count must be a positive integer');
    }
    const bag = createWordBag(words, rng);
    return Array.from({ length: count }, () => bag.next());
  }

  /** Words joined by single spaces, as a flat array of characters. */
  function buildTarget(words) {
    return words.join(' ').split('');
  }

  // ------------------------------------------------------------------
  // Typing state machine (pure; the UI owns rendering and timing)
  // ------------------------------------------------------------------

  function createTypingState(targetChars) {
    return {
      target: targetChars.slice(),
      states: targetChars.map(() => 'pending'),
      cursor: 0,
      correctKeystrokes: 0,
      totalKeystrokes: 0,
      correctChars: 0, // currently-correct characters (backspace lowers this)
      typedChars: 0, // currently-typed characters, correct + incorrect
    };
  }

  /**
   * Apply one key. Returns one of:
   *   'correct' | 'incorrect' | 'backspace' | 'ignored'
   * `key` is a KeyboardEvent.key value.
   */
  function applyKeystroke(state, key) {
    if (key === 'Backspace') {
      if (state.cursor <= 0) return 'ignored';
      state.cursor -= 1;
      const previous = state.states[state.cursor];
      if (previous === 'correct') state.correctChars -= 1;
      if (previous !== 'pending') state.typedChars -= 1;
      state.states[state.cursor] = 'pending';
      return 'backspace';
    }
    if (typeof key !== 'string' || key.length !== 1) return 'ignored';
    if (state.cursor >= state.target.length) return 'ignored';

    const expected = state.target[state.cursor];
    state.totalKeystrokes += 1;
    state.typedChars += 1;
    if (key === expected) {
      state.states[state.cursor] = 'correct';
      state.correctKeystrokes += 1;
      state.correctChars += 1;
      state.cursor += 1;
      return 'correct';
    }
    state.states[state.cursor] = 'incorrect';
    state.cursor += 1;
    return 'incorrect';
  }

  function extendTarget(state, additionalChars) {
    state.target = state.target.concat(additionalChars);
    state.states = state.states.concat(additionalChars.map(() => 'pending'));
  }

  function snapshotMetrics(state, elapsedSeconds) {
    return {
      wpm: calculateWpm(state.correctChars, elapsedSeconds),
      rawWpm: calculateRawWpm(state.typedChars, elapsedSeconds),
      accuracy: calculateAccuracy(state.correctKeystrokes, state.totalKeystrokes),
      correctChars: state.correctChars,
      incorrectChars: state.typedChars - state.correctChars,
      typedChars: state.typedChars,
      correctKeystrokes: state.correctKeystrokes,
      totalKeystrokes: state.totalKeystrokes,
    };
  }

  // ------------------------------------------------------------------
  // History & personal bests (pure transforms over plain data)
  // ------------------------------------------------------------------

  function personalBestKey(duration, language) {
    if (!DURATIONS.includes(duration)) {
      throw new TypeError(`unsupported duration: ${duration}`);
    }
    if (!LANGUAGES.includes(language)) {
      throw new TypeError(`unsupported language: ${language}`);
    }
    return `${language}:${duration}`;
  }

  /** Newest first, capped at `max` entries. Does not mutate the input. */
  function addResult(history, result, max = 100) {
    const next = [result, ...history];
    return max > 0 ? next.slice(0, max) : next;
  }

  function computePersonalBests(history) {
    const bests = {};
    for (const entry of history) {
      const key = personalBestKey(entry.duration, entry.language);
      if (!bests[key] || entry.wpm > bests[key].wpm) {
        bests[key] = entry;
      }
    }
    return bests;
  }

  function isNewPersonalBest(bests, result) {
    const key = personalBestKey(result.duration, result.language);
    return !bests[key] || result.wpm > bests[key].wpm;
  }

  function applyResultToPersonalBests(bests, result) {
    const key = personalBestKey(result.duration, result.language);
    if (isNewPersonalBest(bests, result)) {
      return { ...bests, [key]: result };
    }
    return bests;
  }

  function round(value, places = 1) {
    const factor = 10 ** places;
    return Math.round(value * factor) / factor;
  }

  return {
    CHARS_PER_WORD,
    DURATIONS,
    LANGUAGES,
    calculateWpm,
    calculateRawWpm,
    calculateAccuracy,
    mean,
    standardDeviation,
    calculateConsistency,
    shuffled,
    createWordBag,
    generateWords,
    buildTarget,
    createTypingState,
    applyKeystroke,
    extendTarget,
    snapshotMetrics,
    personalBestKey,
    addResult,
    computePersonalBests,
    isNewPersonalBest,
    applyResultToPersonalBests,
    round,
  };
});
