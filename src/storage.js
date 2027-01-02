// Storage adapter over a Storage-like object ({ getItem, setItem, ...}).
// No DOM access. Versioned keys, validated reads, best-effort writes.
import { isBetterResult } from './calculations.js';

export const PREFS_KEY = 'typing-test:prefs:v1';
export const BESTS_KEY = 'typing-test:bests:v1';
export const HISTORY_KEY = 'typing-test:history:v1';

export const DURATIONS = [15, 30, 60, 120];
export const LANGUAGES = ['en', 'fr'];
export const HISTORY_LIMIT = 100;

export const DEFAULT_PREFS = { duration: 30, language: 'en', theme: null };

function safeGet(storage, key) {
  try { return storage.getItem(key); } catch { return null; }
}
function safeSet(storage, key, value) {
  try { storage.setItem(key, value); return true; } catch { return false; }
}
function parseJson(raw) {
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw); } catch { return null; }
}
function isRecord(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }

function sanitizePrefs(raw) {
  const prefs = { ...DEFAULT_PREFS };
  if (!isRecord(raw)) return prefs;
  if (DURATIONS.includes(raw.duration)) prefs.duration = raw.duration;
  if (LANGUAGES.includes(raw.language)) prefs.language = raw.language;
  if (raw.theme === 'light' || raw.theme === 'dark') prefs.theme = raw.theme;
  return prefs;
}

export function loadPrefs(storage) {
  return sanitizePrefs(parseJson(safeGet(storage, PREFS_KEY)));
}

export function savePrefs(storage, prefs) {
  const clean = sanitizePrefs(prefs);
  // Only write when the caller supplied valid, explicit values for all fields.
  const valid = DURATIONS.includes(prefs?.duration)
    && LANGUAGES.includes(prefs?.language)
    && (prefs?.theme === 'light' || prefs?.theme === 'dark' || prefs?.theme === null);
  if (!valid) return false;
  return safeSet(storage, PREFS_KEY, JSON.stringify(clean));
}

const BEST_KEY_RE = /^(15|30|60|120):(en|fr)$/;

function isValidBestEntry(v) {
  return isRecord(v) && isFiniteNumber(v.wpm) && isFiniteNumber(v.accuracy)
    && (!('rawWpm' in v) || isFiniteNumber(v.rawWpm));
}

export function loadBests(storage) {
  const parsed = parseJson(safeGet(storage, BESTS_KEY));
  if (!isRecord(parsed)) return {};
  const clean = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (BEST_KEY_RE.test(key) && isValidBestEntry(value)) clean[key] = value;
  }
  return clean;
}

export function getBest(storage, key) {
  return loadBests(storage)[key] ?? null;
}

export function recordBest(storage, key, result) {
  const bests = loadBests(storage);
  const existing = bests[key] ?? null;
  if (!isBetterResult(result, existing)) return false;
  bests[key] = {
    wpm: result.wpm,
    rawWpm: result.rawWpm,
    accuracy: result.accuracy,
    correctChars: result.correctChars,
    incorrectChars: result.incorrectChars,
    totalChars: result.totalChars,
    elapsedMs: result.elapsedMs,
    duration: result.duration,
    language: result.language,
    timestampISO: result.timestampISO,
  };
  safeSet(storage, BESTS_KEY, JSON.stringify(bests));
  return true;
}

export function validateHistoryEntry(entry) {
  if (!isRecord(entry)) return false;
  if (!DURATIONS.includes(entry.duration)) return false;
  if (!LANGUAGES.includes(entry.language)) return false;
  for (const f of ['wpm', 'rawWpm', 'accuracy', 'correctChars', 'incorrectChars', 'totalChars', 'elapsedMs']) {
    if (!isFiniteNumber(entry[f])) return false;
  }
  if (entry.elapsedMs < 0) return false;
  if ('id' in entry && typeof entry.id !== 'string') return false;
  if ('timestampISO' in entry && typeof entry.timestampISO !== 'string') return false;
  return true;
}

export function loadHistory(storage) {
  const parsed = parseJson(safeGet(storage, HISTORY_KEY));
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(validateHistoryEntry);
}

export function addHistoryEntry(storage, entry) {
  if (!validateHistoryEntry(entry)) return loadHistory(storage);
  const clean = {
    id: typeof entry.id === 'string' && entry.id ? entry.id : `h-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    timestampISO: typeof entry.timestampISO === 'string' && entry.timestampISO ? entry.timestampISO : new Date().toISOString(),
    duration: entry.duration,
    language: entry.language,
    wpm: entry.wpm,
    rawWpm: entry.rawWpm,
    accuracy: entry.accuracy,
    correctChars: entry.correctChars,
    incorrectChars: entry.incorrectChars,
    totalChars: entry.totalChars,
    elapsedMs: entry.elapsedMs,
  };
  const history = [clean, ...loadHistory(storage)].slice(0, HISTORY_LIMIT);
  safeSet(storage, HISTORY_KEY, JSON.stringify(history));
  return history;
}
