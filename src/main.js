import { createSession, newText, ensureBuffer, applyKeystroke, applyBackspace, finishSession } from './state.js';
import { sampleAt } from './scoring.js';
import { createTimer } from './timer.js';
import { loadState, saveState, recordResult, clearHistory, DURATIONS } from './storage.js';
import { renderText, renderResults, renderHistory } from './render.js';
import { handleKey, handleInput } from './keyboard.js';

const $ = (id) => document.getElementById(id);
const els = {
  container: $('word-container'),
  input: $('typing-input'),
  remaining: $('remaining'),
  pbLine: $('pb-line'),
  testArea: $('test-area'),
  results: $('results'),
  historyPanel: $('history-panel'),
  historyList: $('history-list'),
  announcer: $('announcer'),
  restartButton: $('restart-button'),
  themeToggle: $('theme-toggle'),
  historyToggle: $('history-toggle'),
  clearHistory: $('clear-history'),
};

const stored = loadState();
const state = createSession(stored.settings);
let timer = null;
let historyOpen = false;
let clearArmed = false;

function persist() { saveState(stored); }
function syncSettingsFromSession() {
  stored.settings = { duration: state.duration, language: state.language, theme: state.theme };
}

const THEME_LABELS = { system: 'System', light: 'Light', dark: 'Dark' };
// Theme button cycles: system -> light -> dark -> system.
const THEME_CYCLE_NEXT = { system: 'light', light: 'dark', dark: 'system' };

function applyTheme() {
  let resolved = state.theme;
  if (resolved === 'system') {
    resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  // Show the current *setting* (not just the resolved appearance), and
  // what the next button activation will do.
  const current = THEME_LABELS[state.theme];
  const next = THEME_LABELS[THEME_CYCLE_NEXT[state.theme]];
  els.themeToggle.textContent = current;
  els.themeToggle.title = `Theme: ${current} — activate to use ${next}`;
  els.themeToggle.setAttribute('aria-label', `Theme: ${current}. Activate to use ${next}.`);
}

function syncControls() {
  document.querySelectorAll('[data-duration]').forEach((b) => {
    b.setAttribute('aria-pressed', String(Number(b.dataset.duration) === state.duration));
  });
  document.querySelectorAll('[data-language]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.language === state.language));
  });
  els.container.lang = state.language;
  document.documentElement.lang = state.language;
  const pb = stored.personalBests[`${state.language}:${state.duration}`];
  els.pbLine.innerHTML = pb
    ? `Personal best <span class="pb-value">${pb.wpm} wpm</span> · ${state.duration}s ${state.language.toUpperCase()}`
    : '';
  if (state.phase !== 'running') els.remaining.textContent = `${state.duration}s remaining`;
  document.body.dataset.phase = state.phase;
}

function render() {
  ensureBuffer(state);
  renderText(els.container, state.target, state.typed, state.typed.length);
  syncControls();
}

function showTyping() {
  els.results.hidden = true;
  els.testArea.hidden = false;
}
function showResults() {
  els.testArea.hidden = true;
  els.results.hidden = false;
}

function stopTimer() {
  timer?.stop();
  timer = null;
}

function startTimer() {
  const generation = state.generation;
  timer = createTimer({
    duration: state.duration,
    onTick: (remaining) => {
      if (generation !== state.generation) return;
      els.remaining.textContent = `${remaining}s remaining`;
    },
    onSample: (second) => {
      if (generation !== state.generation) return;
      // Snapshot counters + typed text at this whole second (§4.4).
      state.samples.push(sampleAt(state.stats, state.typed, state.target, second));
    },
    onFinish: () => {
      if (generation !== state.generation) return;
      timer = null;
      finish();
    },
  });
  timer.start();
}

function restart() {
  stopTimer();
  state.generation += 1;
  newText(state);
  els.input.value = '';
  showTyping();
  render();
  els.input.focus({ preventScroll: true });
}

function finish() {
  stopTimer();
  const result = finishSession(state);
  if (state.stats.totalKeystrokes > 0) {
    const isPb = recordResult(stored, {
      duration: result.duration,
      language: result.language,
      wpm: result.wpm,
      rawWpm: result.rawWpm,
      accuracy: result.accuracy,
      correctChars: result.correctChars,
      incorrectChars: result.incorrectChars,
      totalKeystrokes: result.totalKeystrokes,
    });
    result.isPersonalBest = isPb;
    persist();
  }
  renderResults(els.results, result);
  showResults();
  syncControls();
  document.body.dataset.phase = 'finished';
  els.announcer.textContent = `Finished. ${result.wpm} words per minute, ${result.accuracy.toFixed(1)} percent accuracy.`;
  renderHistoryList();
}

function onChar(char) {
  if (state.phase === 'finished') return;
  if (state.phase === 'idle') {
    state.phase = 'running';
    document.body.dataset.phase = 'running';
    startTimer();
  }
  applyKeystroke(state, char);
  render();
}

function setDuration(duration) {
  if (state.phase === 'running') return; // controls inert while running
  if (!DURATIONS.includes(duration)) return;
  state.duration = duration;
  syncSettingsFromSession();
  persist();
  restart();
}

function setLanguage(language) {
  if (state.phase === 'running') return;
  if (language === state.language) return;
  state.language = language;
  syncSettingsFromSession();
  persist();
  restart();
}

function setTheme(theme) {
  state.theme = theme;
  syncSettingsFromSession();
  persist();
  applyTheme();
}

function toggleTheme() {
  // `T` is an explicit light <-> dark toggle. From `system` it goes to
  // dark (documented in README), so it never leaves the user on system
  // via the keyboard; the theme button is the path back to system.
  if (state.theme === 'system') {
    setTheme('dark');
  } else {
    setTheme(state.theme === 'dark' ? 'light' : 'dark');
  }
}

function cycleTheme() {
  // Theme button: system -> light -> dark -> system, so there is always
  // a UI path back to following the OS preference.
  setTheme(THEME_CYCLE_NEXT[state.theme]);
}

function toggleHistory() {
  historyOpen = !historyOpen;
  els.historyPanel.hidden = !historyOpen;
  els.historyToggle.setAttribute('aria-expanded', String(historyOpen));
  if (historyOpen) renderHistoryList();
}

function renderHistoryList() {
  renderHistory(els.historyList, stored.history);
  clearArmed = false;
  els.clearHistory.textContent = 'Clear history';
  els.clearHistory.classList.remove('confirm');
}

// Keyboard session adapter.
const session = {
  get phase() { return state.phase; },
  onChar,
  onBackspace() { if (state.phase === 'running') { applyBackspace(state); render(); } },
  onRestart: restart,
  onCancel() {
    if (state.phase === 'running') restart();
    else if (state.phase === 'finished') restart();
    // idle: no-op
  },
  onDuration: setDuration,
  onPrevDuration() {
    const idx = DURATIONS.indexOf(state.duration);
    setDuration(DURATIONS[(idx - 1 + DURATIONS.length) % DURATIONS.length]);
  },
  onToggleLanguage() {
    setLanguage(state.language === 'en' ? 'fr' : 'en');
  },
  onToggleTheme: toggleTheme,
  onToggleHistory: toggleHistory,
};

// Deduplication for input events: a printable keydown handled by
// handleKey is normally followed by an `input` event from the native
// insertion into the hidden input. Set this flag on such a keydown and
// consume it in the following `input` event so the character is
// counted exactly once. Space is excluded: handleKey preventDefaults
// it, so no `input` event follows. When no keydown fired (accented /
// IME / mobile insertText), the flag is clear and handleInput routes
// the single character instead.
let pendingKeydownInsert = false;
els.input.addEventListener('keydown', (event) => {
  pendingKeydownInsert = false;
  const handled = handleKey(event, session);
  if (handled && typeof event.key === 'string' && event.key.length === 1 && event.key !== ' ') {
    pendingKeydownInsert = true;
  }
});
els.input.addEventListener('input', (event) => {
  if (pendingKeydownInsert) {
    pendingKeydownInsert = false;
    return;
  }
  handleInput(event, session);
});
els.input.addEventListener('paste', (event) => event.preventDefault());
els.input.addEventListener('focusout', () => {
  if (state.phase === 'idle' || state.phase === 'running') {
    // Keep focus on the hidden input while typing; do not steal it
    // from mouse users once results are showing.
    requestAnimationFrame(() => els.input.focus({ preventScroll: true }));
  }
});
els.container.addEventListener('click', () => els.input.focus({ preventScroll: true }));

document.querySelectorAll('[data-duration]').forEach((b) => {
  b.addEventListener('click', () => setDuration(Number(b.dataset.duration)));
});
document.querySelectorAll('[data-language]').forEach((b) => {
  b.addEventListener('click', () => setLanguage(b.dataset.language));
});
els.restartButton.addEventListener('click', restart);
els.historyToggle.addEventListener('click', toggleHistory);
els.themeToggle.addEventListener('click', cycleTheme);
els.clearHistory.addEventListener('click', () => {
  if (!clearArmed) {
    clearArmed = true;
    els.clearHistory.textContent = 'Click again to confirm';
    els.clearHistory.classList.add('confirm');
    return;
  }
  clearHistory(stored);
  persist();
  renderHistoryList();
});

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (state.theme === 'system') applyTheme();
});

newText(state);
applyTheme();
render();
els.input.value = '';
els.input.focus({ preventScroll: true });
