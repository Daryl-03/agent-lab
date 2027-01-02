import test from 'node:test';
import assert from 'node:assert/strict';
import { createStats, recordKeystroke, computeMetrics, sampleAt, computeConsistency } from '../src/scoring.js';

function typeAll(typed, target) {
  const stats = createStats();
  for (let i = 0; i < typed.length; i += 1) {
    recordKeystroke(stats, typed[i], target[i]);
  }
  return stats;
}

test('worked example §4.4: "the cat" typed as "the cot" over 30s', () => {
  const stats = typeAll('the cot', 'the cat');
  assert.equal(stats.totalKeystrokes, 7);
  assert.equal(stats.correctKeystrokes, 6);
  const m = computeMetrics('the cot', 'the cat', stats, 30);
  // Non-space correct chars per the §4.4 definition: t,h,e,c,t = 5
  // (the plan's parenthetical lists c twice; WPM still rounds to 2).
  assert.equal(m.correctChars, 5);
  assert.equal(m.incorrectChars, 1);
  assert.equal(m.wpm, 2);
  assert.equal(m.rawWpm, 3);
  assert.equal(m.accuracy, 85.7);
});

test('empty input yields zeros', () => {
  const m = computeMetrics('', 'the cat', createStats(), 30);
  assert.deepEqual(m, {
    correctChars: 0, incorrectChars: 0, totalKeystrokes: 0,
    correctKeystrokes: 0, wpm: 0, rawWpm: 0, accuracy: 0,
  });
});

test('all-deleted: counters remain but final text is empty', () => {
  // Typed then deleted everything: final typed is empty, but the
  // event counters (accuracy/raw) still reflect the keystrokes.
  const stats = typeAll('abc', 'abc');
  const m = computeMetrics('', 'abc', stats, 30);
  assert.equal(m.correctChars, 0);
  assert.equal(m.wpm, 0);
  assert.equal(m.rawWpm, 1); // round((3/5)/0.5) = round(1.2) = 1
});

test('backspace-then-retype: accuracy keeps the error, final WPM uses corrected text', () => {
  const stats = createStats();
  recordKeystroke(stats, 't', 't');
  recordKeystroke(stats, 'x', 'h'); // error
  recordKeystroke(stats, 'h', 'h'); // retype after backspace
  // Final text after backspace + retype is "th" (correct).
  const m = computeMetrics('th', 'the', stats, 30);
  assert.equal(stats.totalKeystrokes, 3);
  assert.equal(stats.correctKeystrokes, 2);
  assert.equal(m.accuracy, 66.7);
  assert.equal(m.correctChars, 2);
  assert.equal(m.wpm, 1); // round((2/5)/0.5) = round(0.8) = 1
});

test('extra chars beyond target count as incorrect and do not inflate correctChars', () => {
  const stats = typeAll('abcd', 'abc');
  const m = computeMetrics('abcd', 'abc', stats, 30);
  assert.equal(m.correctChars, 3);
  assert.equal(m.incorrectChars, 1);
  assert.equal(m.accuracy, 75);
});

test('spaces count toward accuracy but not correctChars', () => {
  const stats = typeAll('a b', 'a b');
  const m = computeMetrics('a b', 'a b', stats, 30);
  assert.equal(m.correctChars, 2); // space excluded
  assert.equal(m.accuracy, 100);
  assert.equal(m.incorrectChars, 0);
});

test('wrong space counts as incorrect in final counts', () => {
  const stats = typeAll('ax', 'a ');
  const m = computeMetrics('ax', 'a ', stats, 30);
  assert.equal(m.incorrectChars, 1);
  assert.equal(m.accuracy, 50);
});

test('raw WPM uses keystrokes, not final length', () => {
  const stats = typeAll('the cot', 'the cat');
  // final length 7, but add retypes: simulate 2 extra keystrokes
  recordKeystroke(stats, 'x', 'z');
  recordKeystroke(stats, 'y', 'z');
  const m = computeMetrics('the cot', 'the cat', stats, 30);
  assert.equal(m.totalKeystrokes, 9);
  assert.equal(m.rawWpm, 4); // round((9/5)/0.5) = round(3.6) = 4
});

test('sampleAt uses the integer second and 1-decimal wpm', () => {
  const stats = typeAll('the cot', 'the cat');
  const s = sampleAt(stats, 'the cot', 'the cat', 30);
  assert.equal(s.second, 30);
  assert.equal(s.wpm, 2); // (5/5)/0.5 = 2.0 (non-space correct chars)
  assert.equal(s.rawWpm, 2.8); // (7/5)/0.5 = 2.8
  assert.equal(s.accuracy, 85.7);
});

test('computeConsistency is null for fewer than 3 samples or zero mean', () => {
  assert.equal(computeConsistency([]), null);
  assert.equal(computeConsistency([{ wpm: 10 }, { wpm: 20 }]), null);
  assert.equal(computeConsistency([{ wpm: 0 }, { wpm: 0 }, { wpm: 0 }]), null);
  assert.equal(computeConsistency([{ wpm: 10 }, { wpm: 10 }, { wpm: 10 }]), 100);
});

test('computeConsistency penalises variance', () => {
  const steady = computeConsistency([{ wpm: 50 }, { wpm: 50 }, { wpm: 50 }, { wpm: 50 }]);
  const spiky = computeConsistency([{ wpm: 10 }, { wpm: 90 }, { wpm: 10 }, { wpm: 90 }]);
  assert.equal(steady, 100);
  assert.ok(spiky < steady);
  assert.ok(spiky >= 0 && spiky <= 100);
});
