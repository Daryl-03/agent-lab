'use strict';

/* Cadence — UI layer. Pure calculations live in js/core.js. */
(function () {
  const Core = window.CadenceCore;
  const Words = window.CadenceWords;

  const $ = (sel) => document.querySelector(sel);
  const els = {
    html: document.documentElement,
    historyBtn: $('#historyBtn'), themeBtn: $('#themeBtn'),
    durationGroup: $('#durationGroup'), languageGroup: $('#languageGroup'),
    pbHint: $('#pbHint'),
    testView: $('#testView'), resultsView: $('#resultsView'), historyView: $('#historyView'),
    timerDisplay: $('#timerDisplay'), liveWpm: $('#liveWpm'), liveAccuracy: $('#liveAccuracy'),
    liveBest: $('#liveBest'), progressBar: $('#progressBar'),
    testArea: $('#testArea'), idleHint: $('#idleHint'),
    scroller: $('#textScroller'), wordsEl: $('#words'),
    restartBtn: $('#restartBtn'), hiddenInput: $('#hiddenInput'),
    pbBanner: $('#pbBanner'), pbBannerDetail: $('#pbBannerDetail'),
    resultWpm: $('#resultWpm'), resultSub: $('#resultSub'),
    resultRaw: $('#resultRaw'), resultAccuracy: $('#resultAccuracy'),
    resultConsistency: $('#resultConsistency'), resultChars: $('#resultChars'),
    resultDuration: $('#resultDuration'), resultLanguage: $('#resultLanguage'),
    chartMount: $('#chartMount'), chartTooltip: $('#chartTooltip'),
    resultsRestartBtn: $('#resultsRestartBtn'), resultsHistoryBtn: $('#resultsHistoryBtn'),
    pbGrid: $('#pbGrid'), historyBody: $('#historyBody'), historyEmpty: $('#historyEmpty'),
    clearHistoryBtn: $('#clearHistoryBtn'), backToTestBtn: $('#backToTestBtn'),
    hudTimer: document.querySelector('.hud-timer'),
  };

  // ---------- storage (localStorage with in-memory fallback) ----------
  const memoryStore = new Map();
  const storage = {
    get(key) {
      try { return window.localStorage.getItem(key); }
      catch (_) { return memoryStore.has(key) ? memoryStore.get(key) : null; }
    },
    set(key, value) {
      try { window.localStorage.setItem(key, value); }
      catch (_) { memoryStore.set(key, value); }
    },
    remove(key) {
      try { window.localStorage.removeItem(key); }
      catch (_) { memoryStore.delete(key); }
    },
  };
  const KEYS = { prefs: 'cadence:prefs:v1', history: 'cadence:history:v1', pb: 'cadence:pb:v1' };
  const readJson = (key, fallback) => {
    try { const v = storage.get(key); return v ? JSON.parse(v) : fallback; }
    catch (_) { return fallback; }
  };
  const writeJson = (key, value) => storage.set(key, JSON.stringify(value));

  let prefs = { duration: 60, language: 'en', theme: 'dark', ...readJson(KEYS.prefs, {}) };
  if (!Core.DURATIONS.includes(prefs.duration)) prefs.duration = 60;
  if (!Core.LANGUAGES.includes(prefs.language)) prefs.language = 'en';
  if (!['dark', 'light'].includes(prefs.theme)) prefs.theme = 'dark';
  let history = readJson(KEYS.history, []);
  if (!Array.isArray(history)) history = [];
  let personalBests = readJson(KEYS.pb, {});
  if (!personalBests || typeof personalBests !== 'object') personalBests = {};

  function savePrefs() { writeJson(KEYS.prefs, prefs); }

  // ---------- run state ----------
  let state = null;            // Core typing state
  let charEls = [];            // DOM span per target character
  let wordEls = [];            // DOM span per word
  let running = false;
  let finished = false;
  let startTime = 0;
  let endTime = 0;
  let tickId = null;
  let sampleId = null;
  let samples = [];            // { t, wpm, raw } cumulative, sampled each second
  let lastSampleSecond = 0;
  // Incremental correct-char delta per elapsed second (for consistency).
  let deltaBySecond = [];
  let tabPressedAt = 0;
  let clearArmTimer = null;

  const wordList = () => Words[prefs.language];
  const langName = () => (prefs.language === 'fr' ? 'French' : 'English');
  const elapsedSeconds = () => (startTime ? (performance.now() - startTime) / 1000 : 0);

  // ---------- rendering ----------
  function renderWordsBatch(words, startWithSeparator) {
    let index = charEls.length;
    const fragment = document.createDocumentFragment();
    words.forEach((word, wi) => {
      if (startWithSeparator || wi > 0) {
        const space = document.createElement('span');
        space.className = 'char pending space';
        space.textContent = '\u00A0';
        space.dataset.index = index++;
        fragment.appendChild(space);
        charEls.push(space);
      }
      const wordSpan = document.createElement('span');
      wordSpan.className = 'word';
      for (const ch of word) {
        const span = document.createElement('span');
        span.className = 'char pending';
        span.textContent = ch;
        span.dataset.index = index++;
        wordSpan.appendChild(span);
        charEls.push(span);
      }
      fragment.appendChild(wordSpan);
      wordEls.push(wordSpan);
    });
    els.wordsEl.appendChild(fragment);
  }

  function paintChar(index) {
    const el = charEls[index];
    if (!el) return;
    el.classList.remove('correct', 'incorrect', 'pending');
    el.classList.add(state.states[index]);
    el.classList.toggle('active', index === state.cursor);
  }

  function moveCaret() {
    charEls.forEach((el) => el.classList.remove('active'));
    if (state.cursor < charEls.length) charEls[state.cursor].classList.add('active');
  }

  function ensureMoreWords() {
    // Keep ~30+ words ahead of the cursor so the stream never runs dry.
    const remainingWords = wordEls.length - wordIndexOf(state.cursor);
    if (remainingWords < 30) {
      const fresh = Core.generateWords(wordList(), 80);
      const chars = [];
      fresh.forEach((w) => { chars.push(' '); chars.push(...w.split('')); });
      Core.extendTarget(state, chars);
      renderWordsBatch(fresh, true);
    }
  }

  function wordIndexOf(charIndex) {
    let count = 0;
    for (let i = 0; i < charEls.length && i <= charIndex; i++) {
      if (charEls[i].classList.contains('space') || i === 0) count++;
    }
    return count;
  }

  function scrollCaretIntoView() {
    if (!charEls[state.cursor]) return;
    const wordEl = charEls[state.cursor].closest('.word') || charEls[state.cursor];
    const top = wordEl.offsetTop;
    const bottom = top + wordEl.offsetHeight;
    const viewTop = els.scroller.scrollTop;
    const viewBottom = viewTop + els.scroller.clientHeight;
    if (top < viewTop + 12 || bottom > viewBottom - 12) {
      els.scroller.scrollTop = Math.max(0, top - els.scroller.clientHeight / 2 + wordEl.offsetHeight / 2);
    }
  }

  function updateHud() {
    const elapsed = elapsedSeconds();
    const metrics = state ? Core.snapshotMetrics(state, elapsed) : null;
    els.liveWpm.textContent = metrics && elapsed >= 1 ? String(Math.round(metrics.wpm)) : '0';
    els.liveAccuracy.textContent = metrics && metrics.totalKeystrokes
      ? `${Math.round(metrics.accuracy)}%` : '100%';
    if (running) {
      const remaining = Math.max(0, Math.ceil(prefs.duration - elapsed));
      els.timerDisplay.textContent = String(remaining);
      els.hudTimer.classList.toggle('urgent', remaining <= 5);
      els.progressBar.style.width = `${Math.min(100, (elapsed / prefs.duration) * 100)}%`;
    }
  }

  function updatePbHint() {
    const key = Core.personalBestKey(prefs.duration, prefs.language);
    const best = personalBests[key];
    els.liveBest.textContent = best ? String(Math.round(best.wpm)) : '—';
    if (best) {
      els.pbHint.hidden = false;
      els.pbHint.innerHTML = `personal best · <b>${Math.round(best.wpm)} wpm</b> · ${langName()} ${prefs.duration}s`;
    } else {
      els.pbHint.hidden = true;
    }
  }

  function showView(name) {
    els.testView.hidden = name !== 'test';
    els.resultsView.hidden = name !== 'results';
    els.historyView.hidden = name !== 'history';
    els.historyBtn.setAttribute('aria-pressed', String(name === 'history'));
  }

  // ---------- lifecycle ----------
  function stopTimers() {
    if (tickId) { clearInterval(tickId); tickId = null; }
    if (sampleId) { clearInterval(sampleId); sampleId = null; }
  }

  function restart() {
    stopTimers();
    running = false;
    finished = false;
    samples = [];
    deltaBySecond = [];
    lastSampleSecond = 0;
    startTime = 0;
    endTime = 0;
    els.wordsEl.innerHTML = '';
    charEls = [];
    wordEls = [];
    const words = Core.generateWords(wordList(), 120);
    state = Core.createTypingState(Core.buildTarget(words));
    renderWordsBatch(words, false);
    moveCaret();
    els.scroller.scrollTop = 0;
    els.idleHint.classList.remove('hidden');
    els.timerDisplay.textContent = String(prefs.duration);
    els.hudTimer.classList.remove('urgent');
    els.progressBar.style.width = '0%';
    els.liveWpm.textContent = '0';
    els.liveAccuracy.textContent = '100%';
    els.wordsEl.setAttribute('lang', prefs.language === 'fr' ? 'fr' : 'en');
    updatePbHint();
    showView('test');
    focusInput();
  }

  function startClock() {
    if (running) return;
    running = true;
    startTime = performance.now();
    lastSampleSecond = 0;
    els.idleHint.classList.add('hidden');
    tickId = setInterval(() => {
      updateHud();
      if (elapsedSeconds() >= prefs.duration) finish();
    }, 100);
    sampleId = setInterval(() => {
      const sec = Math.floor(elapsedSeconds());
      if (sec > lastSampleSecond) {
        const metrics = Core.snapshotMetrics(state, sec);
        samples.push({ t: sec, wpm: Core.round(metrics.wpm, 1), raw: Core.round(metrics.rawWpm, 1) });
        lastSampleSecond = sec;
      }
    }, 250);
  }

  function finish() {
    if (finished) return;
    finished = true;
    running = false;
    endTime = performance.now();
    stopTimers();
    const elapsed = prefs.duration; // results always span the configured duration
    const metrics = Core.snapshotMetrics(state, elapsed);
    // Final sample at the configured duration if we have not sampled it.
    if (!samples.length || samples[samples.length - 1].t < elapsed) {
      samples.push({ t: elapsed, wpm: Core.round(metrics.wpm, 1), raw: Core.round(metrics.rawWpm, 1) });
    }
    const consistency = Core.calculateConsistency(perSecondWpmFromChars());
    const result = {
      id: `${Date.now()}`,
      date: new Date().toISOString(),
      duration: prefs.duration,
      language: prefs.language,
      wpm: Core.round(metrics.wpm, 1),
      rawWpm: Core.round(metrics.rawWpm, 1),
      accuracy: Core.round(metrics.accuracy, 1),
      consistency: Core.round(consistency, 1),
      correctChars: metrics.correctChars,
      incorrectChars: metrics.incorrectChars,
      typedChars: metrics.typedChars,
      totalKeystrokes: metrics.totalKeystrokes,
    };
    const isPB = Core.isNewPersonalBest(personalBests, result);
    personalBests = Core.applyResultToPersonalBests(personalBests, result);
    history = Core.addResult(history, result, 100);
    writeJson(KEYS.history, history);
    writeJson(KEYS.pb, personalBests);
    renderResults(result, isPB);
    updatePbHint();
    showView('results');
    focusInput();
  }

  function perSecondWpmFromChars() {
    // A backspace in a later second can make a second's delta negative;
    // clamp so the pure calculator never sees an invalid input.
    return deltaBySecond.map((n) => Core.calculateWpm(Math.max(0, n), 1));
  }

  function handleKey(key) {
    if (finished) return;
    if (!state) return;
    const beforeCursor = state.cursor;
    const beforeCorrect = state.correctChars;
    const effect = Core.applyKeystroke(state, key);
    if (effect === 'ignored') return;
    if (!running) startClock();
    // Track incremental correct chars for this elapsed second.
    const secIdx = Math.max(0, Math.floor(elapsedSeconds()));
    if (!deltaBySecond[secIdx]) deltaBySecond[secIdx] = 0;
    deltaBySecond[secIdx] += state.correctChars - beforeCorrect;
    // The backspace path may have removed a correct char (negative delta) — fine.
    if (effect === 'backspace') {
      paintChar(beforeCursor - 1);
    } else {
      paintChar(beforeCursor);
    }
    moveCaret();
    if (state.cursor >= state.target.length - 1) ensureMoreWords();
    scrollCaretIntoView();
    updateHud();
  }

  function focusInput() {
    // Defer slightly so focus does not fight a button click that triggered us.
    setTimeout(() => { try { els.hiddenInput.focus({ preventScroll: true }); } catch (_) {} }, 0);
  }

  // ---------- results & chart ----------
  function renderResults(result, isPB) {
    els.resultWpm.textContent = Math.round(result.wpm);
    els.resultSub.textContent = `${langName()} · ${result.duration} seconds · ${result.typedChars} characters typed`;
    els.resultRaw.textContent = Math.round(result.rawWpm);
    els.resultAccuracy.textContent = `${Math.round(result.accuracy)}%`;
    els.resultConsistency.textContent = `${Math.round(result.consistency)}%`;
    els.resultChars.textContent = `${result.correctChars} / ${result.incorrectChars}`;
    els.resultDuration.textContent = `${result.duration}s`;
    els.resultLanguage.textContent = langName();
    els.pbBanner.hidden = !isPB;
    if (isPB) {
      els.pbBannerDetail.textContent = `${langName()} · ${result.duration}s`;
    }
    renderChart(samples, result.duration);
  }

  function renderChart(data, duration) {
    const mount = els.chartMount;
    mount.innerHTML = '';
    els.chartTooltip.hidden = true;
    if (!data.length) return;
    const W = 840, H = 260, padL = 44, padR = 16, padT = 18, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxY = Math.max(10, Math.ceil(Math.max(...data.map((d) => Math.max(d.wpm, d.raw))) * 1.15));
    const x = (t) => padL + (t / duration) * plotW;
    const y = (v) => padT + plotH - (v / maxY) * plotH;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Speed graph: WPM rose to ${data[data.length - 1].wpm} over ${duration} seconds.`);
    const axisColor = getComputedStyle(document.documentElement).getPropertyValue('--border').trim() || '#888';
    const dimColor = getComputedStyle(document.documentElement).getPropertyValue('--text-dim').trim() || '#999';
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffb454';
    const teal = getComputedStyle(document.documentElement).getPropertyValue('--teal').trim() || '#6fd3e7';

    const yTicks = 4;
    for (let i = 0; i <= yTicks; i++) {
      const v = (maxY / yTicks) * i;
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', padL); line.setAttribute('x2', W - padR);
      line.setAttribute('y1', y(v)); line.setAttribute('y2', y(v));
      line.setAttribute('stroke', axisColor); line.setAttribute('stroke-width', '1');
      line.setAttribute('stroke-dasharray', i === 0 ? '' : '3 4');
      svg.appendChild(line);
      const label = document.createElementNS(ns, 'text');
      label.setAttribute('x', padL - 8); label.setAttribute('y', y(v) + 4);
      label.setAttribute('text-anchor', 'end'); label.setAttribute('font-size', '11');
      label.setAttribute('fill', dimColor); label.setAttribute('font-family', 'monospace');
      label.textContent = Math.round(v);
      svg.appendChild(label);
    }
    const xStep = duration <= 15 ? 5 : duration <= 30 ? 10 : 15;
    for (let t = 0; t <= duration; t += xStep) {
      const label = document.createElementNS(ns, 'text');
      label.setAttribute('x', x(t)); label.setAttribute('y', H - 10);
      label.setAttribute('text-anchor', 'middle'); label.setAttribute('font-size', '11');
      label.setAttribute('fill', dimColor); label.setAttribute('font-family', 'monospace');
      label.textContent = `${t}s`;
      svg.appendChild(label);
    }

    function buildPath(key) {
      return data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(d.t).toFixed(1)} ${y(d[key]).toFixed(1)}`).join(' ');
    }
    const rawPath = document.createElementNS(ns, 'path');
    rawPath.setAttribute('d', buildPath('raw'));
    rawPath.setAttribute('fill', 'none'); rawPath.setAttribute('stroke', teal);
    rawPath.setAttribute('stroke-width', '2'); rawPath.setAttribute('stroke-linejoin', 'round');
    rawPath.setAttribute('opacity', '0.9');
    svg.appendChild(rawPath);

    const wpmPath = document.createElementNS(ns, 'path');
    wpmPath.setAttribute('d', buildPath('wpm'));
    wpmPath.setAttribute('fill', 'none'); wpmPath.setAttribute('stroke', accent);
    wpmPath.setAttribute('stroke-width', '3'); wpmPath.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(wpmPath);

    data.forEach((d) => {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', x(d.t)); dot.setAttribute('cy', y(d.wpm));
      dot.setAttribute('r', '4.5'); dot.setAttribute('fill', accent);
      dot.setAttribute('stroke', '#0e1014'); dot.setAttribute('stroke-width', '1.5');
      dot.style.cursor = 'pointer';
      dot.addEventListener('mouseenter', () => showTooltip(d, x(d.t), y(d.wpm)));
      dot.addEventListener('mouseleave', () => { els.chartTooltip.hidden = true; });
      dot.addEventListener('focus', () => showTooltip(d, x(d.t), y(d.wpm)));
      dot.setAttribute('tabindex', '0');
      svg.appendChild(dot);
    });

    function showTooltip(d, cx, cy) {
      const rect = mount.getBoundingClientRect();
      const scaleX = rect.width / W;
      els.chartTooltip.hidden = false;
      els.chartTooltip.style.left = `${cx * scaleX}px`;
      els.chartTooltip.style.top = `${cy * (rect.height / H)}px`;
      els.chartTooltip.textContent = `${d.t}s · ${d.wpm} wpm · ${d.raw} raw`;
    }

    mount.appendChild(svg);
  }

  // ---------- history ----------
  function renderHistory() {
    const bests = Core.computePersonalBests(history);
    els.pbGrid.innerHTML = '';
    const keys = Object.keys(bests).sort();
    if (!keys.length) {
      els.pbGrid.innerHTML = '<p class="empty-state">No personal bests yet.</p>';
    }
    for (const key of keys) {
      const [lang, dur] = key.split(':');
      const b = bests[key];
      const card = document.createElement('div');
      card.className = 'pb-card';
      card.innerHTML = `<div class="pb-lang">${lang === 'fr' ? 'French' : 'English'} · ${dur}s</div>
        <div class="pb-value">${Math.round(b.wpm)} <small>wpm</small></div>
        <div class="pb-when">${new Date(b.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · ${Math.round(b.accuracy)}% acc</div>`;
      els.pbGrid.appendChild(card);
    }
    els.historyEmpty.hidden = history.length > 0;
    els.historyBody.innerHTML = '';
    for (const r of history) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${new Date(r.date).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
        <td>${r.duration}s</td><td>${r.language.toUpperCase()}</td>
        <td class="wpm">${Math.round(r.wpm)}</td><td>${Math.round(r.rawWpm)}</td>
        <td>${Math.round(r.accuracy)}%</td><td>${Math.round(r.consistency)}%</td>`;
      els.historyBody.appendChild(tr);
    }
  }

  // ---------- config & theme ----------
  function syncConfigUI() {
    els.durationGroup.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.duration) === prefs.duration));
    });
    els.languageGroup.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.language === prefs.language));
    });
  }

  function applyTheme(theme) {
    prefs.theme = theme;
    els.html.dataset.theme = theme;
    els.themeBtn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    els.themeBtn.setAttribute('aria-pressed', String(theme === 'light'));
    savePrefs();
  }

  els.durationGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-duration]');
    if (!btn) return;
    const d = Number(btn.dataset.duration);
    if (d === prefs.duration) return;
    prefs.duration = d;
    savePrefs();
    syncConfigUI();
    restart();
  });
  els.languageGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-language]');
    if (!btn) return;
    if (btn.dataset.language === prefs.language) return;
    prefs.language = btn.dataset.language;
    savePrefs();
    syncConfigUI();
    restart();
  });
  els.themeBtn.addEventListener('click', () => {
    applyTheme(prefs.theme === 'dark' ? 'light' : 'dark');
  });
  els.restartBtn.addEventListener('click', () => { deltaBySecond = []; restart(); });
  els.resultsRestartBtn.addEventListener('click', () => { deltaBySecond = []; restart(); });
  els.historyBtn.addEventListener('click', () => {
    if (els.historyView.hidden) { renderHistory(); showView('history'); }
    else restart();
  });
  els.resultsHistoryBtn.addEventListener('click', () => { renderHistory(); showView('history'); });
  els.backToTestBtn.addEventListener('click', () => restart());
  els.clearHistoryBtn.addEventListener('click', () => {
    if (els.clearHistoryBtn.dataset.armed) {
      history = [];
      personalBests = {};
      storage.remove(KEYS.history);
      storage.remove(KEYS.pb);
      els.clearHistoryBtn.textContent = 'Clear history';
      delete els.clearHistoryBtn.dataset.armed;
      renderHistory();
      updatePbHint();
    } else {
      els.clearHistoryBtn.dataset.armed = '1';
      els.clearHistoryBtn.textContent = 'Click again to confirm';
      clearArmTimer = setTimeout(() => {
        delete els.clearHistoryBtn.dataset.armed;
        els.clearHistoryBtn.textContent = 'Clear history';
      }, 3000);
    }
  });

  // ---------- input ----------
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      tabPressedAt = performance.now();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      deltaBySecond = [];
      restart();
      return;
    }
    if (e.key === 'Enter' && performance.now() - tabPressedAt < 1200) {
      e.preventDefault();
      deltaBySecond = [];
      restart();
      return;
    }
    if (e.key === 'Escape') {
      if (!els.historyView.hidden) { restart(); return; }
      if (running || finished) { deltaBySecond = []; restart(); }
      return;
    }
    if (finished) return;
    const target = e.target;
    if (target !== els.hiddenInput && target !== document.body && target !== els.testArea) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Backspace' || e.key.length === 1) {
      e.preventDefault();
      handleKey(e.key);
    }
  });

  els.hiddenInput.addEventListener('input', () => { els.hiddenInput.value = ''; });
  els.hiddenInput.addEventListener('paste', (e) => e.preventDefault());
  els.testArea.addEventListener('click', () => focusInput());
  document.addEventListener('click', (e) => {
    if (e.target.closest('button') || e.target.closest('a')) return;
    if (!els.testView.hidden && !finished) focusInput();
  });
  window.addEventListener('resize', () => { if (state && !finished) scrollCaretIntoView(); });

  // ---------- init ----------
  applyTheme(prefs.theme);
  syncConfigUI();
  restart();
})();
