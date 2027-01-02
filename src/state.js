import { createStats, recordKeystroke, computeMetrics, computeConsistency } from './scoring.js';
import { generateWords, INITIAL_BUFFER_WORDS, APPEND_WORDS, APPEND_THRESHOLD_CHARS } from './words.js';

// Session state machine state. DOM-free; main.js owns side effects
// (timer, storage, focus). Phases: idle -> running -> finished.

export function createSession(settings) {
  return {
    phase: 'idle',
    duration: settings.duration,
    language: settings.language,
    theme: settings.theme,
    generation: 0,
    target: '',
    typed: '',
    stats: createStats(),
    samples: [],
    result: null,
  };
}

export function newText(session, language = session.language) {
  session.language = language;
  const words = generateWords(language, INITIAL_BUFFER_WORDS);
  session.target = words.join(' ');
  session.typed = '';
  session.stats = createStats();
  session.samples = [];
  session.result = null;
  session.phase = 'idle';
  return session;
}

export function ensureBuffer(session) {
  // Append before rendering / scoring so target[i] is always defined
  // for any typed index (§4.5, §10 buffer exhaustion).
  if (session.target.length - session.typed.length < APPEND_THRESHOLD_CHARS) {
    const lastWord = session.target.split(' ').at(-1);
    const more = generateWords(session.language, APPEND_WORDS, Math.random, lastWord);
    session.target = `${session.target} ${more.join(' ')}`;
    return true;
  }
  return false;
}

export function applyKeystroke(session, char) {
  // Caller guarantees this is an accepted printable keystroke.
  ensureBuffer(session);
  recordKeystroke(session.stats, char, session.target[session.typed.length]);
  session.typed += char;
  ensureBuffer(session);
  return session;
}

export function applyBackspace(session) {
  if (session.typed.length > 0) session.typed = session.typed.slice(0, -1);
  return session;
}

export function finishSession(session) {
  // Final elapsed is the configured duration, not wall-clock (§4.3).
  const metrics = computeMetrics(session.typed, session.target, session.stats, session.duration);
  session.result = {
    ...metrics,
    duration: session.duration,
    language: session.language,
    consistency: computeConsistency(session.samples),
    samples: [...session.samples],
    isPersonalBest: false, // set by main after recordResult
  };
  session.phase = 'finished';
  return session.result;
}
