'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../js/core.js');
const Words = require('../js/words.js');

test('WPM: 50 correct chars in 30 seconds is 20 wpm', () => {
  assert.equal(Core.calculateWpm(50, 30), 20);
  assert.equal(Core.calculateWpm(0, 30), 0);
  assert.equal(Core.calculateWpm(50, 0), 0);
  assert.equal(Core.calculateWpm(5, 60), 1);
});

test('raw WPM counts every typed character, including errors', () => {
  assert.equal(Core.calculateRawWpm(60, 30), 24);
  assert.equal(Core.calculateRawWpm(0, 10), 0);
});

test('accuracy counts keystrokes, not final characters', () => {
  assert.equal(Core.calculateAccuracy(90, 100), 90);
  assert.equal(Core.calculateAccuracy(0, 0), 0);
  assert.equal(Core.calculateAccuracy(100, 100), 100);
  assert.ok(Core.calculateAccuracy(150, 100) <= 100);
});

test('calculators reject invalid inputs', () => {
  assert.throws(() => Core.calculateWpm(-1, 10), TypeError);
  assert.throws(() => Core.calculateWpm(10, NaN), TypeError);
});

test('consistency: steady speed scores high, erratic speed scores low', () => {
  assert.ok(Core.calculateConsistency([60, 60, 60, 60]) > 99);
  assert.ok(Core.calculateConsistency([20, 100, 20, 100, 20]) < 60);
  assert.equal(Core.calculateConsistency([]), 0);
  assert.equal(Core.calculateConsistency([50]), 0);
  assert.equal(Core.calculateConsistency([0, 0, 0]), 0);
});

test('word bag never repeats immediately and exhausts before refilling', () => {
  let seed = 42;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
  const bag = Core.createWordBag(['a', 'b', 'c', 'd'], rng);
  const seen = [];
  let prev = null;
  for (let i = 0; i < 40; i++) {
    const w = bag.next();
    assert.notEqual(w, prev, 'no immediate repeat');
    prev = w;
    seen.push(w);
  }
  // First four draws must be a permutation of the whole list.
  assert.deepEqual([...seen.slice(0, 4)].sort(), ['a', 'b', 'c', 'd']);
});

test('generateWords honours count and buildTarget joins with single spaces', () => {
  const words = Core.generateWords(['one', 'two', 'three'], 7, () => 0.5);
  assert.equal(words.length, 7);
  assert.equal(Core.buildTarget(['hello', 'world']).join(''), 'hello world');
});

test('typing state: correct and incorrect keystrokes advance the cursor', () => {
  const state = Core.createTypingState(Core.buildTarget(['ab', 'c']));
  assert.equal(Core.applyKeystroke(state, 'a'), 'correct');
  assert.equal(Core.applyKeystroke(state, 'x'), 'incorrect');
  assert.equal(Core.applyKeystroke(state, ' '), 'correct');
  assert.equal(state.cursor, 3);
  assert.equal(state.correctChars, 2);
  assert.equal(state.typedChars, 3);
  assert.equal(state.correctKeystrokes, 2);
  assert.equal(state.totalKeystrokes, 3);
  assert.deepEqual(state.states, ['correct', 'incorrect', 'correct', 'pending']);
});

test('backspace restores the previous character and does not count as a keystroke', () => {
  const state = Core.createTypingState(Core.buildTarget(['ab']));
  Core.applyKeystroke(state, 'a');
  Core.applyKeystroke(state, 'x'); // wrong, should be 'b'
  assert.equal(Core.applyKeystroke(state, 'Backspace'), 'backspace');
  assert.equal(state.cursor, 1);
  assert.equal(state.states[1], 'pending');
  assert.equal(state.typedChars, 1);
  assert.equal(state.totalKeystrokes, 2, 'backspace is not a keystroke');
  assert.equal(Core.applyKeystroke(state, 'b'), 'correct');
  assert.equal(state.correctChars, 2);
  // Backspace at the start is ignored.
  const fresh = Core.createTypingState(['x']);
  assert.equal(Core.applyKeystroke(fresh, 'Backspace'), 'ignored');
});

test('applyKeystroke ignores non-printable keys and past-the-end input', () => {
  const state = Core.createTypingState(['a']);
  assert.equal(Core.applyKeystroke(state, 'Shift'), 'ignored');
  assert.equal(Core.applyKeystroke(state, 'ArrowLeft'), 'ignored');
  assert.equal(Core.applyKeystroke(state, 'a'), 'correct');
  assert.equal(Core.applyKeystroke(state, 'a'), 'ignored');
});

test('snapshotMetrics combines WPM, raw WPM and accuracy consistently', () => {
  const state = Core.createTypingState(Core.buildTarget(['hello world']));
  for (const ch of 'hello worlx') Core.applyKeystroke(state, ch); // last char wrong
  const m = Core.snapshotMetrics(state, 60); // 1 minute
  assert.equal(m.correctChars, 10);
  assert.equal(m.incorrectChars, 1);
  assert.equal(m.wpm, 2); // 10/5 per minute
  assert.equal(m.rawWpm, 11 / 5);
  assert.equal(m.accuracy, 10 / 11 * 100);
});

test('extendTarget appends pending characters without disturbing progress', () => {
  const state = Core.createTypingState(['a', 'b']);
  Core.applyKeystroke(state, 'a');
  Core.extendTarget(state, [' ', 'c']);
  assert.equal(state.cursor, 1);
  assert.deepEqual(state.states, ['correct', 'pending', 'pending', 'pending']);
});

test('history is newest-first and capped', () => {
  const mk = (id, wpm) => ({ id, wpm, duration: 60, language: 'en', date: '2027-01-01T00:00:00Z' });
  let h = [];
  h = Core.addResult(h, mk('1', 40));
  h = Core.addResult(h, mk('2', 55));
  assert.deepEqual(h.map((r) => r.id), ['2', '1']);
  h = Core.addResult(h, mk('3', 50), 2);
  assert.deepEqual(h.map((r) => r.id), ['3', '2']);
});

test('personal bests track the highest WPM per duration + language', () => {
  const mk = (wpm, duration = 60, language = 'en') => ({ wpm, duration, language, date: '2027-01-01T00:00:00Z' });
  const history = [mk(40), mk(55), mk(50, 30), mk(70, 60, 'fr')];
  const bests = Core.computePersonalBests(history);
  assert.equal(bests['en:60'].wpm, 55);
  assert.equal(bests['en:30'].wpm, 50);
  assert.equal(bests['fr:60'].wpm, 70);
  assert.equal(Core.isNewPersonalBest(bests, mk(56)), true);
  assert.equal(Core.isNewPersonalBest(bests, mk(55)), false);
  assert.equal(Core.isNewPersonalBest(bests, mk(10, 15)), true);
  const updated = Core.applyResultToPersonalBests(bests, mk(60));
  assert.equal(updated['en:60'].wpm, 60);
  assert.equal(bests['en:60'].wpm, 55, 'input map is not mutated');
});

test('personalBestKey validates duration and language', () => {
  assert.equal(Core.personalBestKey(120, 'fr'), 'fr:120');
  assert.throws(() => Core.personalBestKey(45, 'en'), TypeError);
  assert.throws(() => Core.personalBestKey(60, 'de'), TypeError);
});

test('word lists are usable: unique, lowercase, no apostrophes, reasonably sized', () => {
  for (const lang of ['en', 'fr']) {
    const list = Words[lang];
    assert.ok(list.length >= 100, `${lang} list should have >= 100 unique words, got ${list.length}`);
    assert.equal(new Set(list).size, list.length, `${lang} list must be unique`);
    for (const w of list) {
      assert.ok(!w.includes("'"), `${lang} word ${w} must not contain an apostrophe`);
      assert.equal(w, w.toLowerCase(), `${lang} word ${w} must be lowercase`);
    }
  }
  // French list must actually contain accented words so accented typing is exercised.
  assert.ok(Words.fr.some((w) => /[àâäéèêëîïôöùûüç]/u.test(w)), 'fr list should include accents');
});
