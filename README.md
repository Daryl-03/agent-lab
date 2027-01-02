<img src="assets/icon.svg" width="64" height="64" alt="">

# Cadence — Typing Speed Test

A quiet, local-only typing speed test. No accounts, no tracking, no network
requests. Timed tests (15 / 30 / 60 / 120 seconds) in English and French, with
live per-character feedback, WPM / raw WPM / accuracy, a performance graph,
personal bests, and persistent history — all stored in your browser.

## Features

- Durations: 15, 30, 60, 120 seconds
- Languages: English and French (accented characters included)
- Timer starts on your first printable keystroke — not on focus or click
- Live per-character feedback: correct, incorrect, and caret tracking;
  backspace corrects mistakes
- Live WPM, raw WPM, and accuracy while typing
- Results panel with a sampled performance graph (WPM and raw WPM over time)
- Personal bests per `duration:language`, with a "New personal best" badge
- History of your last 100 runs, newest first
- Preferences (duration, language, theme) persist across reloads
- Light and dark themes, following `prefers-color-scheme` until you choose
- Keyboard shortcuts (see below) and reduced-motion support
- Responsive down to 375 px; system fonts only

## How to run

A static server is required (ES modules do not load reliably from `file://`):

```sh
python -m http.server 8000   # then open http://localhost:8000
```

Alternatively: `npx --yes serve .`

There is no build step and no dependency to install. Node is only needed to
run the tests.

## Shortcuts

| Keys | Action |
| --- | --- |
| `Tab` | Instant restart — only while the typing stage has focus, so Tab still navigates buttons |
| `Esc` | Instant restart |
| `Ctrl` / `⌘` + `Enter` | Instant restart |

`R` is deliberately **not** a shortcut: it is a printable character.

Clicking anywhere outside a control returns focus to the typing input.
Changing the duration or language generates fresh text and resets to idle.

## How the metrics work

Target text is words joined by single spaces, with no trailing space. Typed
input is a single string; the cursor is `typed.length`. Input is capped at
the target length. Per-character state is derived from the *current* typed
string only — backspacing a mistake corrects it; historical keystroke errors
are not tracked.

- **Correct chars**: positions `i < typed.length` where `typed[i] === target[i]`
  (spaces count). **Incorrect chars** = `typed.length − correct`.
- **WPM** = `(correctChars / 5) / minutes` — correct characters only, using a
  standard 5-character word.
- **Raw WPM** = `(typed.length / 5) / minutes` — all typed characters,
  including incorrect ones and spaces.
- **Accuracy** = `typed.length === 0 ? 0 : correctChars / typed.length × 100`.
- **Minutes** are the actual elapsed time (`performance.now()` delta), never
  the configured duration. If elapsed time is ≤ 0, WPM and raw WPM are 0.
- Display rounding: WPM and raw WPM are integers (`Math.round`); accuracy is
  shown with one decimal place. Internal values keep full precision, so
  personal-best comparisons never use rounded numbers.

A test finishes only when the timer expires — typing the whole text early
does not finish it. Text length is `duration × 3 + 50` words (15 s → 95,
120 s → 410), never repeating a word consecutively.

## File layout

```
index.html                  # static shell, landmarks, hidden input, theme pre-paint script
styles.css                  # theme variables (light/dark), layout, caret, reduced motion
src/main.js                 # only module that touches the DOM: wiring, rendering,
                            #   caret/scroll, timer loop, event handling
src/calculations.js         # pure: WPM, raw WPM, accuracy, result assembly
src/graph.js                # pure: performance-graph SVG + <2-sample empty state
src/session.js              # pure: idle → running → finished state machine, sampling
src/textGenerator.js        # pure: word-list generation, no consecutive repeats
src/storage.js              # localStorage adapter: prefs, bests, history (validated)
src/wordlists/en.js         # 489 common lowercase English words
src/wordlists/fr.js         # 376 common lowercase French words (accents in scope)
tests/                      # node:test suites for the pure modules
```

Persistence uses versioned keys: `typing-test:prefs:v1`,
`typing-test:bests:v1`, `typing-test:history:v1`. Corrupt or wrongly-shaped
data is discarded; writes are best-effort, so quota errors or private-mode
browsers degrade to in-memory operation instead of crashing.

## Tests

```sh
npm test        # equivalent: node --test tests/*.test.js
```

Tests cover the metric definitions with hand-computed fixtures, session
transitions (start on first keystroke, finish only at expiry, backspace,
capping, sampling), text generation (length rule, no consecutive repeats,
word-list quality), and storage validation, tie-breaking, corruption, and
the 100-entry history cap.
