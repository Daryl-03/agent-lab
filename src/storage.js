// localStorage adapter. Pure except for the injected storage object.
// See plan §5.2. Every read/write is wrapped in try/catch: on failure
// the app keeps working in memory and persistence silently no-ops.

export const STORAGE_KEY = 'cadence:v1';
export const HISTORY_CAP = 200;
export const DURATIONS = Object.freeze([15, 30, 60, 120]);
export const LANGUAGES = Object.freeze(['en', 'fr']);
export const THEMES = Object.freeze(['system', 'light', 'dark']);

export function defaultSettings() {
  return { duration: 30, language: 'en', theme: 'system' };
}

export function createDefaultState() {
  return { version: 1, settings: defaultSettings(), personalBests: {}, history: [] };
}

function getStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function validateSettings(raw) {
  const s = defaultSettings();
  if (raw && typeof raw === 'object') {
    if (DURATIONS.includes(raw.duration)) s.duration = raw.duration;
    if (LANGUAGES.includes(raw.language)) s.language = raw.language;
    if (THEMES.includes(raw.theme)) s.theme = raw.theme;
  }
  return s;
}

function isValidPb(v) {
  return v && typeof v === 'object'
    && isFiniteNumber(v.wpm) && v.wpm >= 0
    && isFiniteNumber(v.rawWpm) && v.rawWpm >= 0
    && isFiniteNumber(v.accuracy) && v.accuracy >= 0 && v.accuracy <= 100
    && typeof v.date === 'string';
}

function isValidHistoryEntry(v) {
  return v && typeof v === 'object'
    && typeof v.id === 'string' && v.id.length > 0
    && typeof v.date === 'string'
    && DURATIONS.includes(v.duration)
    && LANGUAGES.includes(v.language)
    && isFiniteNumber(v.wpm) && v.wpm >= 0
    && isFiniteNumber(v.rawWpm) && v.rawWpm >= 0
    && isFiniteNumber(v.accuracy) && v.accuracy >= 0 && v.accuracy <= 100
    && isFiniteNumber(v.correctChars) && v.correctChars >= 0
    && isFiniteNumber(v.incorrectChars) && v.incorrectChars >= 0
    && isFiniteNumber(v.totalKeystrokes) && v.totalKeystrokes >= 0;
}

function validateState(raw) {
  const state = createDefaultState();
  if (!raw || typeof raw !== 'object' || raw.version !== 1) return state;
  state.settings = validateSettings(raw.settings);
  if (raw.personalBests && typeof raw.personalBests === 'object' && !Array.isArray(raw.personalBests)) {
    for (const [key, value] of Object.entries(raw.personalBests)) {
      if (isValidPb(value)) state.personalBests[key] = value;
    }
  }
  if (Array.isArray(raw.history)) {
    state.history = raw.history.filter(isValidHistoryEntry).slice(0, HISTORY_CAP);
  }
  return state;
}

export function loadState(storage) {
  const store = getStorage(storage);
  if (!store) return createDefaultState();
  try {
    const text = store.getItem(STORAGE_KEY);
    if (!text) return createDefaultState();
    return validateState(JSON.parse(text));
  } catch {
    return createDefaultState();
  }
}

export function saveState(state, storage) {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function pbKey(language, duration) {
  return `${language}:${duration}`;
}

export function isPersonalBest(state, entry) {
  const stored = state?.personalBests?.[pbKey(entry.language, entry.duration)];
  if (!stored) return true;
  if (entry.wpm > stored.wpm) return true;
  if (entry.wpm === stored.wpm && entry.accuracy > stored.accuracy) return true;
  return false;
}

function makeId() {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch { /* fall through */ }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function recordResult(state, entry) {
  const isPb = isPersonalBest(state, entry);
  const record = {
    id: entry.id || makeId(),
    date: entry.date || new Date().toISOString(),
    duration: entry.duration,
    language: entry.language,
    wpm: entry.wpm,
    rawWpm: entry.rawWpm,
    accuracy: entry.accuracy,
    correctChars: entry.correctChars,
    incorrectChars: entry.incorrectChars,
    totalKeystrokes: entry.totalKeystrokes,
  };
  if (isPb) {
    state.personalBests[pbKey(record.language, record.duration)] = {
      wpm: record.wpm,
      rawWpm: record.rawWpm,
      accuracy: record.accuracy,
      date: record.date,
    };
  }
  state.history.unshift(record);
  if (state.history.length > HISTORY_CAP) state.history.length = HISTORY_CAP;
  return isPb;
}

export function clearHistory(state) {
  state.history = [];
  return state;
}
