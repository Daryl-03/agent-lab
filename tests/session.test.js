import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/session.js';

function makeSession(overrides = {}) {
  let now = 1000;
  const session = createSession({
    duration: 15,
    target: 'abc def',
    now: () => now,
    ...overrides,
  });
  return { session, setNow: (v) => { now = v; }, getNow: () => now };
}

test('starts idle with full remaining time and no typed input', () => {
  const { session } = makeSession();
  assert.equal(session.getState(), 'idle');
  assert.equal(session.getTyped(), '');
  assert.equal(session.getElapsedMs(), 0);
  assert.equal(session.getRemainingSeconds(), 15);
  assert.deepEqual(session.getSamples(), []);
});

test('first printable keystroke starts the timer', () => {
  const { session, setNow } = makeSession();
  assert.equal(session.inputChar('a'), true);
  assert.equal(session.getState(), 'running');
  assert.equal(session.getStartTimestamp(), 1000);
  setNow(4000);
  assert.equal(session.getElapsedMs(), 3000);
});

test('typing accumulates input; char states reflect current typed string', () => {
  const { session } = makeSession();
  session.inputChar('a');
  session.inputChar('x'); // wrong, target[1] is 'b'
  session.inputChar('c');
  assert.equal(session.getTyped(), 'axc');
  assert.deepEqual(session.getCharStates(), [
    'correct', 'incorrect', 'correct', 'untyped', 'untyped', 'untyped', 'untyped',
  ]);
  assert.equal(session.getCursor(), 3);
});

test('backspace corrects a mistake and never goes below zero', () => {
  const { session } = makeSession();
  session.inputChar('a');
  session.inputChar('x');
  assert.equal(session.backspace(), true);
  assert.equal(session.getTyped(), 'a');
  assert.equal(session.getCharState(1), 'untyped');
  assert.equal(session.backspace(), true);
  assert.equal(session.getTyped(), '');
  assert.equal(session.backspace(), false);
  assert.equal(session.getState(), 'running'); // backspace never stops the timer
});

test('backspace in idle is a no-op and does not start the timer', () => {
  const { session } = makeSession();
  assert.equal(session.backspace(), false);
  assert.equal(session.getState(), 'idle');
});

test('input is capped at target length', () => {
  const { session } = makeSession({ target: 'ab' });
  assert.equal(session.inputChar('a'), true);
  assert.equal(session.inputChar('b'), true);
  assert.equal(session.inputChar('c'), false);
  assert.equal(session.getTyped(), 'ab');
});

test('non-single-character input is rejected', () => {
  const { session } = makeSession();
  assert.equal(session.inputChar(''), false);
  assert.equal(session.inputChar('ab'), false);
  assert.equal(session.inputChar(5), false);
  assert.equal(session.getState(), 'idle');
});

test('finishes only at expiry, not when text is fully typed early', () => {
  const { session, setNow } = makeSession({ target: 'ab', duration: 15 });
  session.inputChar('a');
  session.inputChar('b');
  assert.equal(session.getState(), 'running');
  setNow(1000 + 14999);
  assert.equal(session.tick(), false);
  assert.equal(session.getState(), 'running');
  setNow(1000 + 15000);
  assert.equal(session.tick(), true);
  assert.equal(session.getState(), 'finished');
  assert.equal(session.getElapsedMs(), 15000);
});

test('input is ignored after finish; tick does not re-finish', () => {
  const { session, setNow } = makeSession({ target: 'abcd' });
  session.inputChar('a');
  setNow(1000 + 15000);
  session.tick();
  assert.equal(session.inputChar('b'), false);
  assert.equal(session.backspace(), false);
  assert.equal(session.tick(), false);
  assert.equal(session.getTyped(), 'a');
});

test('live stats use elapsed-so-far', () => {
  const { session, setNow } = makeSession({ target: 'abcde' });
  session.inputChar('a');
  session.inputChar('b');
  setNow(1000 + 30000); // elapsed 30 s, but tick not called yet (still running)
  const stats = session.getStats();
  assert.equal(stats.correctChars, 2);
  assert.equal(stats.wpm, (2 / 5) / 0.5); // 0.8
});

test('samples are taken once per whole second while running', () => {
  const { session, setNow } = makeSession({ target: 'abcdefgh' });
  session.inputChar('a');
  assert.equal(session.maybeSample(), null); // elapsed 0
  setNow(2000); // 1 s
  const s1 = session.maybeSample();
  assert.equal(s1.elapsedSec, 1);
  assert.equal(session.maybeSample(), null); // same second
  setNow(3500); // 2.5 s
  const s2 = session.maybeSample();
  assert.equal(s2.elapsedSec, 2.5);
  assert.equal(session.getSamples().length, 2);
});

test('reset returns to idle with new text and clears samples', () => {
  const { session, setNow } = makeSession();
  session.inputChar('a');
  setNow(3000);
  session.maybeSample();
  session.reset('xyz', 30);
  assert.equal(session.getState(), 'idle');
  assert.equal(session.getTarget(), 'xyz');
  assert.equal(session.getDuration(), 30);
  assert.equal(session.getTyped(), '');
  assert.deepEqual(session.getSamples(), []);
  assert.equal(session.getRemainingSeconds(), 30);
});

test('extendTarget appends words without resetting the run', () => {
  const { session } = makeSession({ target: 'ab' });
  session.inputChar('a');
  assert.equal(session.extendTarget('ab cd'), true);
  assert.equal(session.getState(), 'running');
  assert.equal(session.getTyped(), 'a');
  assert.equal(session.inputChar('b'), true);
  assert.equal(session.extendTarget('nope'), false); // must start with current target
});

test('remaining seconds is ceil of remaining time', () => {
  const { session, setNow } = makeSession();
  session.inputChar('a');
  setNow(1000 + 1000); // 1 s elapsed, 14 left exactly
  assert.equal(session.getRemainingSeconds(), 14);
  setNow(1000 + 1500); // 13.5 left -> ceil 14
  assert.equal(session.getRemainingSeconds(), 14);
  setNow(1000 + 2000);
  assert.equal(session.getRemainingSeconds(), 13);
});
