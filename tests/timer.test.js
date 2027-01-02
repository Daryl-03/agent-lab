import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimer } from '../src/timer.js';

// Fake clock + manual interval scheduler.
function makeHarness(duration) {
  let nowMs = 0;
  let fn = null;
  const events = { ticks: [], samples: [], finishes: 0 };
  const timer = createTimer({
    duration,
    now: () => nowMs,
    setIntervalFn: (cb) => { fn = cb; return 1; },
    clearIntervalFn: () => { fn = null; },
    onTick: (remaining) => events.ticks.push(remaining),
    onSample: (second) => events.samples.push(second),
    onFinish: () => { events.finishes += 1; },
  });
  return {
    events,
    advance(ms) { nowMs += ms; if (fn) fn(); },
    timer,
    get running() { return fn !== null; },
  };
}

test('samples at seconds 1..N exactly once, finish fires once at duration', () => {
  const h = makeHarness(3);
  h.timer.start();
  for (let i = 0; i < 30; i += 1) h.advance(100);
  assert.deepEqual(h.events.samples, [1, 2, 3]);
  assert.equal(h.events.finishes, 1);
  assert.equal(h.running, false);
  // No further ticks after finish.
  h.advance(1000);
  assert.deepEqual(h.events.samples, [1, 2, 3]);
  assert.equal(h.events.finishes, 1);
});

test('a clock jump still produces each whole second once', () => {
  const h = makeHarness(15);
  h.timer.start();
  h.advance(2500);
  assert.deepEqual(h.events.samples, [1, 2]);
  h.advance(15000);
  assert.deepEqual(h.events.samples, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  assert.equal(h.events.finishes, 1);
});

test('remaining display uses ceil of remaining milliseconds', () => {
  const h = makeHarness(15);
  h.timer.start();
  h.advance(1);
  assert.equal(h.events.ticks.at(-1), 15);
  h.advance(1000);
  assert.equal(h.events.ticks.at(-1), 14);
});

test('stop prevents further ticks and samples', () => {
  const h = makeHarness(15);
  h.timer.start();
  h.advance(1100);
  assert.deepEqual(h.events.samples, [1]);
  h.timer.stop();
  h.advance(5000);
  assert.deepEqual(h.events.samples, [1]);
  assert.equal(h.events.finishes, 0);
});

test('start is idempotent while running', () => {
  const h = makeHarness(15);
  h.timer.start();
  h.timer.start();
  h.advance(1100);
  assert.deepEqual(h.events.samples, [1]);
});

test('elapsedSeconds reflects the injected clock', () => {
  const h = makeHarness(15);
  assert.equal(h.timer.elapsedSeconds(), 0);
  h.timer.start();
  h.advance(2500);
  assert.equal(h.timer.elapsedSeconds(), 2.5);
});
