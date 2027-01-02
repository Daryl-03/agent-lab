import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadState, saveState, isPersonalBest, recordResult, clearHistory,
  createDefaultState, STORAGE_KEY, HISTORY_CAP,
} from '../src/storage.js';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map,
  };
}

function entry(overrides = {}) {
  return {
    id: 'id-1', date: '2027-01-02T12:00:00.000Z', duration: 30, language: 'en',
    wpm: 78, rawWpm: 84, accuracy: 96.2, correctChars: 312,
    incorrectChars: 14, totalKeystrokes: 326,
    ...overrides,
  };
}

test('round-trip save/load preserves state', () => {
  const store = fakeStorage();
  const state = createDefaultState();
  state.settings = { duration: 60, language: 'fr', theme: 'dark' };
  recordResult(state, entry({ language: 'fr', duration: 60 }));
  assert.equal(saveState(state, store), true);
  const loaded = loadState(store);
  assert.deepEqual(loaded.settings, state.settings);
  assert.equal(loaded.history.length, 1);
  assert.equal(loaded.history[0].wpm, 78);
  assert.ok(loaded.personalBests['fr:60']);
});

test('empty storage returns defaults', () => {
  assert.deepEqual(loadState(fakeStorage()), createDefaultState());
});

test('invalid settings fall back field-by-field', () => {
  const store = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      settings: { duration: 99, language: 'xx', theme: 'dark' },
      personalBests: {}, history: [],
    }),
  });
  const loaded = loadState(store);
  assert.deepEqual(loaded.settings, { duration: 30, language: 'en', theme: 'dark' });
});

test('corrupt JSON falls back to defaults without throwing', () => {
  const store = fakeStorage({ [STORAGE_KEY]: '{not json' });
  assert.deepEqual(loadState(store), createDefaultState());
});

test('wrong version falls back to defaults', () => {
  const store = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({ version: 2, settings: { duration: 15 }, history: [] }),
  });
  assert.deepEqual(loadState(store), createDefaultState());
});

test('malformed PB and history entries are dropped individually', () => {
  const store = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      version: 1,
      settings: { duration: 15, language: 'en', theme: 'light' },
      personalBests: {
        'en:15': { wpm: 50, rawWpm: 55, accuracy: 90, date: '2027-01-02T00:00:00.000Z' },
        'en:30': { wpm: 'fast' },
      },
      history: [entry(), { wpm: 1 }, entry({ id: 'id-2', wpm: 40 })],
    }),
  });
  const loaded = loadState(store);
  assert.deepEqual(Object.keys(loaded.personalBests), ['en:15']);
  assert.deepEqual(loaded.history.map((h) => h.id), ['id-1', 'id-2']);
});

test('history is capped at 200, newest first', () => {
  const state = createDefaultState();
  for (let i = 0; i < 210; i += 1) {
    recordResult(state, entry({ id: `id-${i}`, wpm: 10 + (i % 5) }));
  }
  assert.equal(state.history.length, HISTORY_CAP);
  assert.equal(state.history[0].id, 'id-209');
  assert.equal(state.history[HISTORY_CAP - 1].id, 'id-10');
});

test('first result for a key is a PB; tie-break uses accuracy', () => {
  const state = createDefaultState();
  assert.equal(recordResult(state, entry({ wpm: 50, accuracy: 90 })), true);
  // Equal WPM, higher accuracy wins.
  assert.equal(isPersonalBest(state, entry({ wpm: 50, accuracy: 91 })), true);
  assert.equal(recordResult(state, entry({ id: 'id-2', wpm: 50, accuracy: 91 })), true);
  // Equal WPM, lower accuracy loses; higher WPM wins regardless.
  assert.equal(isPersonalBest(state, entry({ wpm: 50, accuracy: 90 })), false);
  assert.equal(isPersonalBest(state, entry({ wpm: 49, accuracy: 100 })), false);
  assert.equal(isPersonalBest(state, entry({ wpm: 51, accuracy: 50 })), true);
  // Different duration/language is a fresh key.
  assert.equal(isPersonalBest(state, entry({ duration: 60 })), true);
});

test('throwing storage does not break load or save', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(loadState(broken), createDefaultState());
  assert.equal(saveState(createDefaultState(), broken), false);
});

test('recordResult generates id/date when missing and drops extra fields', () => {
  const state = createDefaultState();
  const { id, date, ...rest } = entry();
  recordResult(state, { ...rest, samples: [{ second: 1, wpm: 10 }] });
  assert.equal(state.history.length, 1);
  assert.ok(state.history[0].id.length > 0);
  assert.ok(!('samples' in state.history[0]));
});

test('clearHistory empties the panel state', () => {
  const state = createDefaultState();
  recordResult(state, entry());
  clearHistory(state);
  assert.deepEqual(state.history, []);
});
