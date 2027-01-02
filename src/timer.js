// Drift-proof countdown built on an injected clock. Never decrements
// a counter: remaining time is always computed from now() - start.
// See plan §4.3. Samples are taken when floor(elapsed/1000) increases,
// before checking for finish, so a D-second test yields D samples.

export function createTimer({
  duration,
  now = () => performance.now(),
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
  onTick,
  onSample,
  onFinish,
} = {}) {
  let startTime = null;
  let handle = null;
  let lastSampledSecond = 0;
  let finished = false;

  function tick() {
    if (startTime === null || finished) return;
    const elapsedMs = now() - startTime;
    const wholeSecond = Math.floor(elapsedMs / 1000);
    // Sample before checking finish for this tick.
    while (lastSampledSecond < wholeSecond && lastSampledSecond < duration) {
      lastSampledSecond += 1;
      onSample?.(lastSampledSecond, elapsedMs);
    }
    const remainingMs = duration * 1000 - elapsedMs;
    if (remainingMs <= 0) {
      // Ensure a final sample if the clock jumped past the last second.
      if (lastSampledSecond < duration) {
        lastSampledSecond = duration;
        onSample?.(duration, elapsedMs);
      }
      stop();
      finished = true;
      onFinish?.();
      return;
    }
    onTick?.(Math.ceil(remainingMs / 1000), Math.floor(elapsedMs / 1000));
  }

  function start() {
    if (handle !== null) return;
    startTime = now();
    lastSampledSecond = 0;
    finished = false;
    handle = setIntervalFn(tick, 100);
  }

  function stop() {
    if (handle !== null) {
      clearIntervalFn(handle);
      handle = null;
    }
  }

  function elapsedSeconds() {
    if (startTime === null) return 0;
    return Math.max(0, (now() - startTime) / 1000);
  }

  return { start, stop, tick, elapsedSeconds, isRunning: () => handle !== null };
}
