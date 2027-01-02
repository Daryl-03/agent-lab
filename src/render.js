import { buildLinePath, buildAreaPath } from './graph.js';

// DOM adapter only. No scoring decisions here.

export function renderText(container, target, typed, caretIndex) {
  // container contains a single .words-inner child; create it if absent.
  let inner = container.querySelector('.words-inner');
  if (!inner) {
    inner = document.createElement('div');
    inner.className = 'words-inner';
    container.appendChild(inner);
  }
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < target.length; i += 1) {
    if (i === caretIndex) {
      const caret = document.createElement('span');
      caret.className = 'caret';
      caret.setAttribute('aria-hidden', 'true');
      fragment.appendChild(caret);
    }
    const span = document.createElement('span');
    span.className = 'char';
    if (target[i] === ' ') {
      span.classList.add('space');
      span.textContent = '\u00A0';
    } else {
      span.textContent = target[i];
    }
    if (i < typed.length) {
      span.classList.add(typed[i] === target[i] ? 'correct' : 'incorrect');
    } else {
      span.classList.add('untyped');
    }
    fragment.appendChild(span);
  }
  if (caretIndex >= target.length) {
    const caret = document.createElement('span');
    caret.className = 'caret';
    caret.setAttribute('aria-hidden', 'true');
    fragment.appendChild(caret);
  }
  inner.replaceChildren(fragment);
  // Centre the current line: shift by whole line-heights so the caret
  // line is the middle of the 3-line window.
  const caretEl = inner.querySelector('.caret');
  const lineHeight = parseFloat(getComputedStyle(container).lineHeight) || 0;
  if (caretEl && lineHeight > 0) {
    const lineIndex = Math.round(caretEl.offsetTop / lineHeight);
    const shift = lineIndex >= 2 ? (lineIndex - 1) * lineHeight : 0;
    inner.style.transform = shift ? `translateY(${-shift}px)` : '';
  } else {
    inner.style.transform = '';
  }
}

export function renderGraph(svg, samples, width = 640, height = 180) {
  if (!svg) return;
  const padding = { top: 16, right: 12, bottom: 28, left: 36 };
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'WPM per second graph');
  svg.replaceChildren();
  const ns = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  if (Array.isArray(samples) && samples.length) {
    const maxWpm = Math.max(...samples.map((s) => s.wpm), 0);
    const maxSecond = Math.max(...samples.map((s) => s.second), 0);
    svg.appendChild(make('path', { d: buildAreaPath(samples, width, height, padding), class: 'graph-area' }));
    svg.appendChild(make('path', { d: buildLinePath(samples, width, height, padding), class: 'graph-line' }));
    // Axis labels: max WPM on the left, last second at the bottom right.
    const yLabel = make('text', { x: 4, y: padding.top + 4, class: 'graph-axis' });
    yLabel.textContent = `${Math.round(maxWpm)} wpm`;
    const xLabel = make('text', { x: width - padding.right, y: height - 6, class: 'graph-axis', 'text-anchor': 'end' });
    xLabel.textContent = `${maxSecond}s`;
    const zeroLabel = make('text', { x: 4, y: height - padding.bottom + 4, class: 'graph-axis' });
    zeroLabel.textContent = '0';
    svg.append(yLabel, xLabel, zeroLabel);
  }
}

export function renderResults(el, result) {
  el.replaceChildren();
  const big = document.createElement('div');
  big.className = 'results-big';
  big.innerHTML = `<span class="results-wpm">${result.wpm}</span><span class="results-unit">wpm</span>`;
  el.appendChild(big);

  if (result.isPersonalBest) {
    const flag = document.createElement('p');
    flag.className = 'pb-flag';
    flag.textContent = 'New personal best';
    el.appendChild(flag);
  }

  const row = document.createElement('div');
  row.className = 'results-row';
  const stats = [
    ['raw wpm', result.rawWpm],
    ['accuracy', `${result.accuracy.toFixed(1)}%`],
  ];
  if (result.consistency !== null && result.consistency !== undefined) {
    stats.push(['consistency', `${result.consistency.toFixed(1)}%`]);
  }
  stats.push(['correct', result.correctChars], ['incorrect', result.incorrectChars]);
  for (const [label, value] of stats) {
    const item = document.createElement('div');
    item.className = 'result-stat';
    const v = document.createElement('div');
    v.className = 'result-value';
    v.textContent = value;
    const l = document.createElement('div');
    l.className = 'result-label';
    l.textContent = label;
    item.append(v, l);
    row.appendChild(item);
  }
  el.appendChild(row);

  if (Array.isArray(result.samples) && result.samples.length) {
    const wrap = document.createElement('div');
    wrap.className = 'graph-wrap';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    wrap.appendChild(svg);
    el.appendChild(wrap);
    renderGraph(svg, result.samples);
  }

  const prompt = document.createElement('p');
  prompt.className = 'results-prompt';
  prompt.textContent = 'Press Enter or Tab to try again';
  el.appendChild(prompt);
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return iso;
  }
}

export function renderHistory(el, entries) {
  el.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = 'No tests yet. Finish a test and it will appear here.';
    el.appendChild(empty);
    return;
  }
  const table = document.createElement('table');
  table.className = 'history-table';
  const head = document.createElement('thead');
  head.innerHTML = '<tr><th scope="col">date</th><th scope="col">duration</th><th scope="col">language</th><th scope="col">wpm</th><th scope="col">raw wpm</th><th scope="col">accuracy</th></tr>';
  table.appendChild(head);
  const body = document.createElement('tbody');
  for (const e of entries) {
    const tr = document.createElement('tr');
    const cells = [
      formatDate(e.date), `${e.duration}s`, e.language.toUpperCase(),
      String(e.wpm), String(e.rawWpm), `${e.accuracy.toFixed(1)}%`,
    ];
    for (const text of cells) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
  table.appendChild(body);
  el.appendChild(table);
}
