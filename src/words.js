import { WORDS as EN } from './words/en.js';
import { WORDS as FR } from './words/fr.js';

export const LANGUAGES = Object.freeze(['en', 'fr']);

export const WORD_LISTS = Object.freeze({ en: EN, fr: FR });

export const INITIAL_BUFFER_WORDS = 200;
export const APPEND_WORDS = 100;
// Append when fewer than this many untyped characters remain (§4.5).
export const APPEND_THRESHOLD_CHARS = 40;

export function generateWords(language, count, rng = Math.random, previousWord = undefined) {
  const list = WORD_LISTS[language];
  if (!list) throw new RangeError(`Unknown language: ${language}`);
  if (!Number.isInteger(count) || count <= 0) return [];
  const result = [];
  let prev = previousWord;
  for (let i = 0; i < count; i += 1) {
    let pick = list[Math.floor(rng() * list.length)];
    // Re-roll once if the pick equals the immediately previous word.
    if (prev !== undefined && pick === prev) {
      pick = list[Math.floor(rng() * list.length)];
    }
    result.push(pick);
    prev = pick;
  }
  return result;
}
