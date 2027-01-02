import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  countCorrect,
  computeStats,
  buildResult,
  isBetterResult,
  displayWpm,
  formatAccuracy,
  makeSample,
} from '../src/calculations.js';

test('countCorrect counts matching positions only, spaces included', () => {
  assert.equal(countCorrect('hello world', 'hello world'), 11);
  assert.equal(countCorrect('hello world', 'hello xorld'), 10);
  assert.equal(countCorrect('hello world', 'h'), 1);
  assert.equal(countCorrect('hello world', ''), 0);
  assert.equal(countCorrect('abc', 'xyz'), 0);
});

test('computeStats: hand-computed fixture (correct-only WPM, raw WPM, accuracy)', () => {
  // target "hello world" (11 chars), typed "hello xorld" (11, 10 correct)
  // elapsed 60000 ms = 1 minute
  const s = computeStats('hello world', 'hello xorld', 60000);
  assert.equal(s.correctChars, 10);
  assert.equal(s.incorrectChars, 1);
  assert.equal(s.totalChars, 11);
  assert.equal(s.wpm, 2); // 10/5 / 1
  assert.equal(s.rawWpm, 2.2); // 11/5 / 1
  assert.equal(s.accuracy, (10 / 11) * 100);
  assert.equal(s.elapsedMs, 60000);
});

test('computeStats uses elapsed, not configured duration', () => {
  // 50 correct chars in 30 s (0.5 min) => 20 WPM
  const target = 'a'.repeat(50);
  const s = computeStats(target, target, 30000);
  assert.equal(s.wpm, 20);
  assert.equal(s.rawWpm, 20);
  assert.equal(s.accuracy, 100);
});

test('computeStats: empty typed gives zero accuracy and zero rates', () => {
  const s = computeStats('hello', '', 5000);
  assert.equal(s.correctChars, 0);
  assert.equal(s.totalChars, 0);
  assert.equal(s.accuracy, 0);
  assert.equal(s.wpm, 0);
  assert.equal(s.rawWpm, 0);
});

test('computeStats: elapsed <= 0 gives zero WPM/raw WPM', () => {
  const s = computeStats('abc', 'abc', 0);
  assert.equal(s.wpm, 0);
  assert.equal(s.rawWpm, 0);
  assert.equal(s.correctChars, 3);
  const neg = computeStats('abc', 'abc', -100);
  assert.equal(neg.wpm, 0);
  assert.equal(neg.rawWpm, 0);
});

test('computeStats: incorrect chars count toward raw but not WPM', () => {
  // 5 typed, 0 correct, 30 s (0.5 min) => raw (5/5)/0.5 = 2, wpm 0, accuracy 0
  const s = computeStats('abcde', 'zzzzz', 30000);
  assert.equal(s.correctChars, 0);
  assert.equal(s.incorrectChars, 5);
  assert.equal(s.rawWpm, 2);
  assert.equal(s.wpm, 0);
  assert.equal(s.accuracy, 0);
});

test('displayWpm rounds with Math.round; formatAccuracy has one decimal', () => {
  assert.equal(displayWpm(42.4), 42);
  assert.equal(displayWpm(42.5), 43);
  assert.equal(formatAccuracy(95), '95.0%');
  assert.equal(formatAccuracy((10 / 11) * 100), '90.9%');
  assert.equal(formatAccuracy(0), '0.0%');
});

test('buildResult assembles a history-shaped entry keeping full precision', () => {
  const r = buildResult({
    target: 'hello world',
    typed: 'hello xorld',
    elapsedMs: 60000,
    duration: 15,
    language: 'en',
    timestampISO: '2027-01-02T00:00:00.000Z',
  });
  assert.equal(r.duration, 15);
  assert.equal(r.language, 'en');
  assert.equal(r.wpm, 2);
  assert.equal(r.rawWpm, 2.2);
  assert.equal(r.accuracy, (10 / 11) * 100);
  assert.equal(r.correctChars, 10);
  assert.equal(r.incorrectChars, 1);
  assert.equal(r.totalChars, 11);
  assert.equal(r.elapsedMs, 60000);
  assert.equal(r.timestampISO, '2027-01-02T00:00:00.000Z');
});

test('isBetterResult: higher WPM wins, equal WPM broken by accuracy, worse loses', () => {
  assert.equal(isBetterResult({ wpm: 50, accuracy: 90 }, null), true);
  assert.equal(isBetterResult({ wpm: 51, accuracy: 80 }, { wpm: 50, accuracy: 99 }), true);
  assert.equal(isBetterResult({ wpm: 50, accuracy: 91 }, { wpm: 50, accuracy: 90 }), true);
  assert.equal(isBetterResult({ wpm: 50, accuracy: 90 }, { wpm: 50, accuracy: 90 }), false);
  assert.equal(isBetterResult({ wpm: 49, accuracy: 100 }, { wpm: 50, accuracy: 90 }), false);
});

test('makeSample captures elapsedSec and full-precision rates', () => {
  const s = makeSample('hello world', 'hello xorld', 60000);
  assert.equal(s.elapsedSec, 60);
  assert.equal(s.wpm, 2);
  assert.equal(s.rawWpm, 2.2);
  assert.equal(s.accuracy, (10 / 11) * 100);
});
