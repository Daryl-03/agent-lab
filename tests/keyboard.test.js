import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleInput } from '../src/keyboard.js';

function makeSession(phase) {
  const calls = [];
  const session = {
    phase,
    onChar: (char) => calls.push(['char', char]),
    onDuration: (duration) => calls.push(['duration', duration]),
    onToggleLanguage: () => calls.push(['language']),
    onToggleTheme: () => calls.push(['theme']),
    onToggleHistory: () => calls.push(['history']),
  };
  return { session, calls };
}

const inputEvent = (overrides = {}) => ({
  inputType: 'insertText',
  data: 'é',
  isComposing: false,
  ...overrides,
});

test('insertText single accented char while running is typed exactly once', () => {
  const { session, calls } = makeSession('running');
  assert.equal(handleInput(inputEvent(), session), true);
  assert.deepEqual(calls, [['char', 'é']]);
});

test('insertText single char while idle starts typing (non-shortcut)', () => {
  const { session, calls } = makeSession('idle');
  assert.equal(handleInput(inputEvent({ data: 'ç' }), session), true);
  assert.deepEqual(calls, [['char', 'ç']]);
});

test('insertText idle shortcuts mirror keydown: digits, l, t, h', () => {
  const cases = [
    [{ data: '1' }, [['duration', 15]]],
    [{ data: 'l' }, [['language']]],
    [{ data: 't' }, [['theme']]],
    [{ data: 'h' }, [['history']]],
  ];
  for (const [overrides, expected] of cases) {
    const { session, calls } = makeSession('idle');
    assert.equal(handleInput(inputEvent(overrides), session), true);
    assert.deepEqual(calls, expected);
  }
});

test('insertText finished: shortcuts work, plain typing ignored', () => {
  const { session, calls } = makeSession('finished');
  assert.equal(handleInput(inputEvent({ data: 'l' }), session), true);
  assert.deepEqual(calls, [['language']]);

  const other = makeSession('finished');
  assert.equal(handleInput(inputEvent(), other.session), false);
  assert.deepEqual(other.calls, []);
});

test('non-insertText input events are ignored', () => {
  for (const inputType of ['insertFromPaste', 'deleteContentBackward', 'insertCompositionText']) {
    const { session, calls } = makeSession('running');
    assert.equal(handleInput(inputEvent({ inputType }), session), false);
    assert.deepEqual(calls, []);
  }
});

test('multi-char, empty, missing, and composing insertions are ignored', () => {
  for (const overrides of [{ data: 'ab' }, { data: '' }, { data: null }, { isComposing: true }]) {
    const { session, calls } = makeSession('running');
    assert.equal(handleInput(inputEvent(overrides), session), false);
    assert.deepEqual(calls, []);
  }
});
