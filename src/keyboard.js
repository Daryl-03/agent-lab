// Key routing. Returns true if the event was handled.
// Session shape:
//   { phase: 'idle' | 'running' | 'finished',
//     onChar(char), onBackspace(), onRestart(), onCancel(),
//     onDuration(duration), onPrevDuration(),
//     onToggleLanguage(), onToggleTheme(), onToggleHistory() }
// Letter shortcuts apply only in idle/finished; while running every
// letter is typing. Tab/Enter/Esc/Backspace work in all phases.
// Uses e.key only (never keyCode/code) so AZERTY and dead keys work.

const DURATIONS_BY_KEY = { '1': 15, '2': 30, '3': 60, '4': 120 };

export function handleKey(event, session) {
  if (!session || event.isComposing) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  const key = event.key;
  const phase = session.phase;

  if (key === 'Tab') {
    event.preventDefault();
    if (event.shiftKey && phase !== 'running') session.onPrevDuration?.();
    else session.onRestart?.();
    return true;
  }
  if (key === 'Enter') {
    event.preventDefault();
    session.onRestart?.();
    return true;
  }
  if (key === 'Escape') {
    session.onCancel?.();
    return true;
  }
  if (key === 'Backspace') {
    if (phase === 'running') {
      event.preventDefault();
      session.onBackspace?.();
    }
    return true;
  }
  if (key === ' ') {
    event.preventDefault();
    if (phase === 'running') session.onChar?.(' ');
    return true;
  }
  if (typeof key !== 'string' || key.length !== 1) return false;

  return routeSingleChar(key, phase, session);
}

// Shared single-character routing for keydown and input events, so an
// accented / IME / mobile insertion delivered only via `input` behaves
// exactly like the same physical keystroke delivered via `keydown`.
function routeSingleChar(char, phase, session) {
  if (phase === 'running') {
    session.onChar?.(char);
    return true;
  }

  // idle / finished: shortcut keys first.
  if (DURATIONS_BY_KEY[char]) {
    session.onDuration?.(DURATIONS_BY_KEY[char]);
    return true;
  }
  const lower = char.toLowerCase();
  if (lower === 'l') { session.onToggleLanguage?.(); return true; }
  if (lower === 't') { session.onToggleTheme?.(); return true; }
  if (lower === 'h') { session.onToggleHistory?.(); return true; }

  // In idle, any other printable key starts the test. In finished,
  // typing is ignored until restart.
  if (phase === 'idle') {
    session.onChar?.(char);
    return true;
  }
  return false;
}

// Input-event routing for insertions that arrive without a preceding
// keydown (e.g. Playwright / mobile insertText, IME commits). Only
// single-character `insertText` insertions are accepted; composition
// and multi-character/paste/deletion events are left to keydown (and
// the paste guard in main.js). Callers must deduplicate against the
// keydown path — main.js suppresses this handler for keystrokes it
// already handled in keydown.
export function handleInput(event, session) {
  if (!session || event.isComposing) return false;
  if (event.inputType !== 'insertText') return false;
  if (typeof event.data !== 'string' || event.data.length !== 1) return false;
  return routeSingleChar(event.data, session.phase, session);
}
