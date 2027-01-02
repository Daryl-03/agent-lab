// Pure typing-session state machine: idle -> running -> finished.
// No DOM access. Injectable clock via `now()` (ms).
import { computeStats, makeSample } from './calculations.js';

export function createSession({ duration, target, now = () => Date.now() }) {
  let state = 'idle';
  let currentTarget = target;
  let currentDuration = duration;
  let typed = '';
  let startTimestamp = null;
  let finishedElapsedMs = null;
  let samples = [];
  let lastSampleSecond = 0;

  function charState(index) {
    if (index < typed.length) return typed[index] === currentTarget[index] ? 'correct' : 'incorrect';
    return 'untyped';
  }

  function elapsedAt(atMs) {
    if (state === 'idle') return 0;
    if (state === 'finished') return finishedElapsedMs ?? 0;
    return atMs - startTimestamp;
  }

  return {
    getState: () => state,
    getDuration: () => currentDuration,
    getTarget: () => currentTarget,
    getTyped: () => typed,
    getCursor: () => typed.length,
    getStartTimestamp: () => startTimestamp,
    getSamples: () => [...samples],
    getElapsedMs: (atMs = now()) => elapsedAt(atMs),
    getRemainingSeconds: (atMs = now()) => {
      if (state === 'finished') return 0;
      if (state === 'idle') return currentDuration;
      return Math.max(0, Math.ceil((currentDuration * 1000 - (atMs - startTimestamp)) / 1000));
    },
    getCharState: (index) => charState(index),
    getCharStates: () => Array.from({ length: currentTarget.length }, (_, i) => charState(i)),
    getStats: (atMs = now()) => computeStats(currentTarget, typed, elapsedAt(atMs)),

    inputChar(ch) {
      if (typeof ch !== 'string' || ch.length !== 1) return false;
      if (state === 'finished') return false;
      if (state === 'idle') {
        startTimestamp = now();
        state = 'running';
      }
      if (typed.length >= currentTarget.length) return false;
      typed += ch;
      return true;
    },

    backspace() {
      if (state !== 'running' || typed.length === 0) return false;
      typed = typed.slice(0, -1);
      return true;
    },

    tick(atMs = now()) {
      if (state !== 'running') return false;
      const elapsed = atMs - startTimestamp;
      if (elapsed >= currentDuration * 1000) {
        state = 'finished';
        finishedElapsedMs = elapsed;
        return true;
      }
      return false;
    },

    maybeSample(atMs = now()) {
      if (state !== 'running') return null;
      const elapsed = atMs - startTimestamp;
      const second = Math.floor(elapsed / 1000);
      if (second < 1 || second <= lastSampleSecond) return null;
      lastSampleSecond = second;
      const sample = makeSample(currentTarget, typed, elapsed);
      samples.push(sample);
      return sample;
    },

    extendTarget(newTarget) {
      if (typeof newTarget !== 'string' || newTarget.length <= currentTarget.length) return false;
      if (!newTarget.startsWith(currentTarget)) return false;
      currentTarget = newTarget;
      return true;
    },

    reset(newTarget, newDuration) {
      currentTarget = newTarget;
      if (newDuration !== undefined) currentDuration = newDuration;
      typed = '';
      startTimestamp = null;
      finishedElapsedMs = null;
      samples = [];
      lastSampleSecond = 0;
      state = 'idle';
    },
  };
}
