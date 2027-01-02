import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateText,
  generateForDuration,
  wordCountForDuration,
} from '../src/textGenerator.js';
import { EN_WORDS } from '../src/wordlists/en.js';
import { FR_WORDS } from '../src/wordlists/fr.js';

test('wordCountForDuration follows duration * 3 + 50', () => {
  assert.equal(wordCountForDuration(15), 95);
  assert.equal(wordCountForDuration(30), 140);
  assert.equal(wordCountForDuration(60), 230);
  assert.equal(wordCountForDuration(120), 410);
});

test('EN word list: >= 300 unique lowercase words', () => {
  assert.ok(EN_WORDS.length >= 300, `got ${EN_WORDS.length}`);
  assert.equal(new Set(EN_WORDS).size, EN_WORDS.length);
  assert.ok(EN_WORDS.every((w) => w === w.toLowerCase() && w.length > 0));
  assert.ok(EN_WORDS.every((w) => !/[^a-z]/.test(w)), 'EN words are lowercase a-z only');
});

test('FR word list: >= 300 unique lowercase words, includes accented words', () => {
  assert.ok(FR_WORDS.length >= 300, `got ${FR_WORDS.length}`);
  assert.equal(new Set(FR_WORDS).size, FR_WORDS.length);
  assert.ok(FR_WORDS.every((w) => w === w.toLowerCase() && w.length > 0));
  assert.ok(FR_WORDS.some((w) => /[àâäéèêëîïôöùûüç]/.test(w)), 'expected accented words');
});

test('generateText produces requested word count joined by single spaces', () => {
  const rng = () => 0.5;
  const text = generateText(['alpha', 'beta', 'gamma'], 5, rng);
  const words = text.split(' ');
  assert.equal(words.length, 5);
  assert.ok(!text.includes('  '), 'no double spaces');
  assert.ok(!text.endsWith(' '), 'no trailing space');
});

test('generateText never repeats a word consecutively', () => {
  // Deterministic RNG that would pick the same word every time without the guard.
  let calls = 0;
  const rng = () => { calls += 1; return calls % 2 === 0 ? 0.9 : 0.1; };
  const text = generateText(['one', 'two', 'three'], 50, rng);
  const words = text.split(' ');
  for (let i = 1; i < words.length; i += 1) {
    assert.notEqual(words[i], words[i - 1], `repeat at position ${i}`);
  }
});

test('generateText respects previousWord for the first pick', () => {
  const text = generateText(['one', 'two'], 1, () => 0.1, 'one');
  assert.equal(text, 'two');
});

test('generateText handles empty list and non-positive counts', () => {
  assert.equal(generateText([], 5), '');
  assert.equal(generateText(['a'], 0), '');
});

test('generateForDuration is long enough for 120 s at >= 150 WPM', () => {
  const text = generateForDuration(EN_WORDS, 120, () => 0.42);
  assert.equal(text.split(' ').length, 410);
  // 410 words * ~5 chars + spaces >> 150 WPM * 2 min * 5 chars
  assert.ok(text.length > 150 * 2 * 5, `text length ${text.length}`);
});

test('generateForDuration uses the given list only', () => {
  const text = generateForDuration(FR_WORDS, 15, () => 0.01);
  for (const w of text.split(' ')) assert.ok(FR_WORDS.includes(w));
});
