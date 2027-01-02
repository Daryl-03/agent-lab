import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PREFS_KEY,
  BESTS_KEY,
  HISTORY_KEY,
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
  loadBests,
  recordBest,
  getBest,
  loadHistory,
  addHistoryEntry,
  validateHistoryEntry,
} from '../src/storage.js';

function fakeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map,
  };
}

const goodEntry = (overrides = {}) => ({
  id: 'id-1',
  timestampISO: '2027-01-02T00:00:00.000Z',
  duration: 30,
  language: 'en',
  wpm: 42,
  rawWpm: 45,
  accuracy: 95,
  correctChars: 200,
  incorrectChars: 10,
  totalChars: 210,
  elapsedMs: 30000,
  ...overrides,
});

test('loadPrefs returns defaults when empty or corrupt, never throws', () => {
  assert.deepEqual(loadPrefs(fakeStorage()), DEFAULT_PREFS);
  assert.deepEqual(loadPrefs(fakeStorage({ [PREFS_KEY]: 'not json {' })), DEFAULT_PREFS);
  assert.deepEqual(loadPrefs(fakeStorage({ [PREFS_KEY]: '42' })), DEFAULT_PREFS);
  const throwing = { getItem() { throw new Error('denied'); }, setItem() {} };
  assert.deepEqual(loadPrefs(throwing), DEFAULT_PREFS);
});

test('loadPrefs validates each field individually', () => {
  const s = fakeStorage({ [PREFS_KEY]: JSON.stringify({ duration: 99, language: 'de', theme: 'blue' }) });
  assert.deepEqual(loadPrefs(s), DEFAULT_PREFS);
  const ok = fakeStorage({ [PREFS_KEY]: JSON.stringify({ duration: 60, language: 'fr', theme: 'dark' }) });
  assert.deepEqual(loadPrefs(ok), { duration: 60, language: 'fr', theme: 'dark' });
});

test('savePrefs round-trips and rejects invalid values', () => {
  const s = fakeStorage();
  assert.equal(savePrefs(s, { duration: 120, language: 'fr', theme: 'dark' }), true);
  assert.deepEqual(loadPrefs(s), { duration: 120, language: 'fr', theme: 'dark' });
  assert.equal(savePrefs(s, { duration: 7, language: 'xx', theme: 'nope' }), false);
});

test('savePrefs is best-effort when storage throws (quota / private mode)', () => {
  const s = { getItem: () => null, setItem() { throw new Error('quota'); } };
  assert.equal(savePrefs(s, { duration: 15, language: 'en', theme: 'light' }), false);
});

test('loadBests returns {} for corrupt or wrong-shaped data', () => {
  assert.deepEqual(loadBests(fakeStorage()), {});
  assert.deepEqual(loadBests(fakeStorage({ [BESTS_KEY]: '{bad' })), {});
  assert.deepEqual(loadBests(fakeStorage({ [BESTS_KEY]: '[]' })), {});
  const bad = fakeStorage({ [BESTS_KEY]: JSON.stringify({ '30:en': { wpm: 'fast' }, '99:xx': { wpm: 1, accuracy: 1 } }) });
  assert.deepEqual(loadBests(bad), {});
});

test('recordBest stores first result and respects WPM + accuracy tie-break', () => {
  const s = fakeStorage();
  assert.equal(recordBest(s, '30:en', goodEntry()), true);
  assert.equal(getBest(s, '30:en').wpm, 42);
  // worse WPM loses even with better accuracy
  assert.equal(recordBest(s, '30:en', goodEntry({ wpm: 41, accuracy: 100 })), false);
  assert.equal(getBest(s, '30:en').wpm, 42);
  // equal WPM, higher accuracy wins
  assert.equal(recordBest(s, '30:en', goodEntry({ wpm: 42, accuracy: 96 })), true);
  assert.equal(getBest(s, '30:en').accuracy, 96);
  // equal WPM, equal accuracy does not replace
  assert.equal(recordBest(s, '30:en', goodEntry({ wpm: 42, accuracy: 96 })), false);
  // other keys are independent
  assert.equal(recordBest(s, '15:fr', goodEntry({ duration: 15, language: 'fr' })), true);
  assert.equal(getBest(s, '15:fr').wpm, 42);
});

test('recordBest never throws when writes fail', () => {
  const s = { getItem: () => null, setItem() { throw new Error('quota'); } };
  assert.equal(recordBest(s, '30:en', goodEntry()), true); // qualifies, write swallowed
});

test('addHistoryEntry prepends newest-first and persists across reads', () => {
  const s = fakeStorage();
  addHistoryEntry(s, goodEntry({ id: 'first' }));
  addHistoryEntry(s, goodEntry({ id: 'second' }));
  const history = loadHistory(s);
  assert.equal(history.length, 2);
  assert.equal(history[0].id, 'second');
  assert.equal(history[1].id, 'first');
});

test('history is capped at 100 entries, oldest dropped', () => {
  const s = fakeStorage();
  for (let i = 0; i < 105; i += 1) {
    addHistoryEntry(s, goodEntry({ id: `e${i}` }));
  }
  const history = loadHistory(s);
  assert.equal(history.length, 100);
  assert.equal(history[0].id, 'e104');
  assert.equal(history[99].id, 'e5');
});

test('loadHistory discards corrupt data and invalid entries', () => {
  assert.deepEqual(loadHistory(fakeStorage({ [HISTORY_KEY]: 'not json' })), []);
  const s = fakeStorage({
    [HISTORY_KEY]: JSON.stringify([goodEntry({ id: 'ok' }), { bogus: true }, goodEntry({ id: 'bad', duration: 7 })]),
  });
  const history = loadHistory(s);
  assert.equal(history.length, 1);
  assert.equal(history[0].id, 'ok');
});

test('addHistoryEntry rejects invalid entries without writing', () => {
  const s = fakeStorage();
  const result = addHistoryEntry(s, { bogus: true });
  assert.deepEqual(result, []);
  assert.equal(s._map.has(HISTORY_KEY), false);
});

test('validateHistoryEntry checks required shape', () => {
  assert.equal(validateHistoryEntry(goodEntry()), true);
  assert.equal(validateHistoryEntry(null), false);
  assert.equal(validateHistoryEntry(goodEntry({ duration: 17 })), false);
  assert.equal(validateHistoryEntry(goodEntry({ language: 'es' })), false);
  assert.equal(validateHistoryEntry(goodEntry({ wpm: NaN })), false);
  assert.equal(validateHistoryEntry(goodEntry({ elapsedMs: -1 })), false);
});
