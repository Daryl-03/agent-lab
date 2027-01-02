// Cadence UI wiring. This is the ONLY module that touches the DOM.
// Pure logic lives in calculations.js, session.js, textGenerator.js, storage.js.
import { createSession } from './session.js';
import { generateForDuration, generateText } from './textGenerator.js';
import { EN_WORDS } from './wordlists/en.js';
import { FR_WORDS } from './wordlists/fr.js';
import { buildResult, displayWpm, formatAccuracy } from './calculations.js';
import { getGraphState } from './graph.js';
import {
  loadPrefs,
  savePrefs,
  loadBests,
  recordBest,
  addHistoryEntry,
} from './storage.js';

const $ = (id) => document.getElementById(id);

let storage;
try {
  storage = window.localStorage;
} catch {
  const mem = new Map();
  storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
  };
}

const WORDLISTS = { en: EN_WORDS, fr: FR_WORDS };
const LANGUAGE_NAMES = { en: 'English', fr: 'Français' };

const prefs = loadPrefs(storage);
let session = null;
let timerId = null;
let charSpans = [];

const els = {
  viewport: $('viewport'),
  text: $('text'),
  caret: $('caret'),
  input: $('typing-input'),
  hint: $('hint'),
  typingView: $('typing-view'),
  results: $('results'),
  countdown: $('countdown'),
  liveWpm: $('live-wpm'),
  liveRaw: $('live-raw'),
  liveAccuracy: $('live-accuracy'),
  bestDisplay: $('best-display'),
  themeToggle: $('theme-toggle'),
};

function bestKey() {
  return `${prefs.duration}:${prefs.language}`;
}

function updateBestDisplay() {
  const best = loadBests(storage)[bestKey()];
  els.bestDisplay.textContent = best
    ? `Best ${prefs.duration}s · ${LANGUAGE_NAMES[prefs.language]}: ${displayWpm(best.wpm)} WPM · ${formatAccuracy(best.accuracy)}`
    : 'No personal best yet.';
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  els.themeToggle.setAttribute('aria-pressed', String(theme === 'dark'));
  els.themeToggle.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}

function savePrefsNow() {
  savePrefs(storage, { duration: prefs.duration, language: prefs.language, theme: prefs.theme });
}

function buildTextDOM(target) {
  els.text.textContent = '';
  charSpans = [];
  const words = target.split(' ');
  let index = 0;
  words.forEach((word, wi) => {
    const wordEl = document.createElement('span');
    wordEl.className = 'word';
    for (const ch of word) {
      const span = document.createElement('span');
      span.className = 'char';
      span.textContent = ch;
      span.dataset.index = String(index);
      wordEl.appendChild(span);
      charSpans[index] = span;
      index += 1;
    }
    els.text.appendChild(wordEl);
    if (wi < words.length - 1) {
      const space = document.createElement('span');
      space.className = 'char space';
      space.textContent = '\u00A0';
      space.dataset.index = String(index);
      els.text.appendChild(space);
      charSpans[index] = space;
      index += 1;
    }
  });
  paintAllChars();
  updateCaret();
}

function paintChar(i) {
  const span = charSpans[i];
  if (!span) return;
  span.classList.remove('correct', 'incorrect', 'current');
  const state = session.getCharState(i);
  if (state !== 'untyped') span.classList.add(state);
  if (i === session.getCursor()) span.classList.add('current');
}

function paintAllChars() {
  for (let i = 0; i < charSpans.length; i += 1) paintChar(i);
}

function paintAroundCursor() {
  const cursor = session.getCursor();
  paintChar(cursor - 1);
  paintChar(cursor);
  paintChar(cursor + 1);
}

function updateCaret() {
  if (!session) return;
  const cursor = session.getCursor();
  let left;
  let top;
  if (cursor < charSpans.length) {
    const span = charSpans[cursor];
    left = span.offsetLeft;
    top = span.offsetTop;
  } else if (charSpans.length) {
    const last = charSpans[charSpans.length - 1];
    left = last.offsetLeft + last.offsetWidth;
    top = last.offsetTop;
  } else {
    left = 0;
    top = 0;
  }
  const lineHeight = els.text.clientHeight ? parseFloat(getComputedStyle(els.text).lineHeight) || 24 : 24;
  // Keep the caret line visible in the 3-line viewport.
  if (top < els.viewport.scrollTop) {
    els.viewport.scrollTop = top;
  } else if (top + lineHeight > els.viewport.scrollTop + els.viewport.clientHeight) {
    els.viewport.scrollTop = top + lineHeight - els.viewport.clientHeight;
  }
  els.caret.style.left = `${left}px`;
  els.caret.style.top = `${top - els.viewport.scrollTop}px`;
}

function updateStatsUI() {
  els.countdown.textContent = String(session.getRemainingSeconds());
  const stats = session.getStats();
  if (session.getState() === 'idle') {
    els.liveWpm.textContent = '0';
    els.liveRaw.textContent = '0';
    els.liveAccuracy.textContent = '0.0%';
    return;
  }
  els.liveWpm.textContent = String(displayWpm(stats.wpm));
  els.liveRaw.textContent = String(displayWpm(stats.rawWpm));
  els.liveAccuracy.textContent = formatAccuracy(stats.accuracy);
}

function startTimerLoop() {
  if (timerId !== null) return;
  timerId = setInterval(() => {
    if (!session || session.getState() !== 'running') return;
    session.maybeSample();
    if (session.tick()) finishTest();
    updateStatsUI();
    updateCaret();
  }, 100);
}

function stopTimerLoop() {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

function newSession() {
  const target = generateForDuration(WORDLISTS[prefs.language], prefs.duration);
  session = createSession({ duration: prefs.duration, target, now: () => performance.now() });
  els.results.hidden = true;
  els.typingView.hidden = false;
  els.hint.hidden = false;
  buildTextDOM(target);
  updateStatsUI();
  updateBestDisplay();
}

function restart() {
  stopTimerLoop();
  newSession();
  els.input.focus({ preventScroll: true });
}

function extendTargetIfExhausted() {
  if (session.getState() !== 'running') return;
  if (session.getCursor() < session.getTarget().length) return;
  const current = session.getTarget();
  const lastWord = current.split(' ').at(-1);
  const extra = generateText(WORDLISTS[prefs.language], 60, Math.random, lastWord);
  const extended = `${current} ${extra}`;
  if (session.extendTarget(extended)) buildTextDOM(extended);
}

function handlePrintable(ch) {
  if (!session || session.getState() === 'finished') return;
  extendTargetIfExhausted();
  const wasIdle = session.getState() === 'idle';
  if (!session.inputChar(ch)) return;
  if (wasIdle) {
    startTimerLoop();
    els.hint.hidden = true;
  }
  paintAroundCursor();
  updateCaret();
  updateStatsUI();
}

function handleBackspace() {
  if (!session || !session.backspace()) return;
  paintAroundCursor();
  updateCaret();
  updateStatsUI();
}

function renderGraph(samples) {
  const state = getGraphState(samples);
  $('graph-wrap').innerHTML = state.html;
  $('graph-summary').textContent = state.summary;
}

function finishTest() {
  stopTimerLoop();
  const result = buildResult({
    target: session.getTarget(),
    typed: session.getTyped(),
    elapsedMs: session.getElapsedMs(),
    duration: prefs.duration,
    language: prefs.language,
  });
  const isNewBest = recordBest(storage, bestKey(), result);
  addHistoryEntry(storage, {
    ...result,
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `h-${Date.now()}`,
  });

  $('result-wpm').textContent = String(displayWpm(result.wpm));
  $('result-raw').textContent = String(displayWpm(result.rawWpm));
  $('result-accuracy').textContent = formatAccuracy(result.accuracy);
  $('result-correct').textContent = String(result.correctChars);
  $('result-incorrect').textContent = String(result.incorrectChars);
  $('result-total').textContent = String(result.totalChars);
  $('result-elapsed').textContent = `${(result.elapsedMs / 1000).toFixed(1)}s`;
  $('result-duration').textContent = `${result.duration}s`;
  $('result-language').textContent = LANGUAGE_NAMES[result.language];
  $('new-best-badge').hidden = !isNewBest;
  $('results-summary').textContent = `Finished in ${(result.elapsedMs / 1000).toFixed(1)} seconds at ${displayWpm(result.wpm)} WPM with ${formatAccuracy(result.accuracy)} accuracy.`;
  renderGraph(session.getSamples());
  updateBestDisplay();

  els.typingView.hidden = true;
  els.results.hidden = false;
  $('restart-button').focus({ preventScroll: true });
}

function setDuration(duration) {
  prefs.duration = duration;
  document.querySelectorAll('[data-duration]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.duration) === duration));
  });
  savePrefsNow();
  restart();
}

function setLanguage(language) {
  prefs.language = language;
  document.querySelectorAll('[data-language]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.language === language));
  });
  savePrefsNow();
  restart();
}

// --- Wiring ---

document.querySelectorAll('[data-duration]').forEach((btn) => {
  btn.addEventListener('click', () => setDuration(Number(btn.dataset.duration)));
});
document.querySelectorAll('[data-language]').forEach((btn) => {
  btn.addEventListener('click', () => setLanguage(btn.dataset.language));
});
$('restart-button').addEventListener('click', restart);
els.themeToggle.addEventListener('click', () => {
  prefs.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(prefs.theme);
  savePrefsNow();
});

function isOtherTextField(target) {
  return target !== els.input && target instanceof HTMLElement
    && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

document.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    if (isOtherTextField(document.activeElement)) return;
    e.preventDefault();
    restart();
    return;
  }
  if (e.key === 'Escape' && !isOtherTextField(document.activeElement)) {
    e.preventDefault();
    restart();
    return;
  }
  if (e.key === 'Tab' && document.activeElement === els.input) {
    e.preventDefault();
    restart();
    return;
  }
  if (document.activeElement !== els.input) return;
  if (e.key === 'Backspace') {
    e.preventDefault();
    handleBackspace();
    return;
  }
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    handlePrintable(e.key);
  }
});

document.addEventListener('click', (e) => {
  if (e.target instanceof Element && e.target.closest('button, a, input, textarea, select')) return;
  els.input.focus({ preventScroll: true });
});

window.addEventListener('resize', () => updateCaret());

// Initial state
if (prefs.theme) applyTheme(prefs.theme);
else applyTheme(document.documentElement.dataset.theme || 'light');
document.querySelectorAll('[data-duration]').forEach((btn) => {
  btn.setAttribute('aria-pressed', String(Number(btn.dataset.duration) === prefs.duration));
});
document.querySelectorAll('[data-language]').forEach((btn) => {
  btn.setAttribute('aria-pressed', String(btn.dataset.language === prefs.language));
});
newSession();
els.input.focus({ preventScroll: true });
