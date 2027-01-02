<img src="assets/icon.svg" width="64" height="64" alt="">

# cadence. — typing speed test

A minimal, distraction-free typing speed test that runs entirely in
your browser. No backend, no build step, no external services — just
open the page.

- **Durations:** 15, 30, 60 and 120 seconds
- **Languages:** English and French (accented characters included)
- **Live feedback:** per-character correct / error highlighting, a
  blinking caret, live WPM and accuracy, countdown and progress bar
- **Results:** WPM, raw WPM, accuracy, consistency, correct/error
  counts, and an interactive speed-over-time chart
- **Personal bests & history:** per duration + language, persisted in
  `localStorage` (last 100 tests)
- **Themes:** light and dark, following your system preference on first
  visit and remembered afterwards

## Run it

Open `index.html` directly in a browser, or serve the folder:

```sh
python -m http.server 8000
# then visit http://localhost:8000
```

## Shortcuts

| Keys | Action |
| --- | --- |
| `Tab` then `Enter` | Instant restart |
| `Ctrl`/`⌘` + `Enter` | Instant restart |
| `Esc` | Reset the current test |

Changing the duration or language restarts the test immediately. The
clock starts on your first keystroke; `Backspace` can correct a
mistake (the original keystroke still counts against accuracy).

## How the numbers are calculated

- **WPM** = (correct characters currently on screen ÷ 5) ÷ minutes
- **Raw WPM** = (all characters currently typed ÷ 5) ÷ minutes
- **Accuracy** = correct keystrokes ÷ all keystrokes
- **Consistency** = `100 − (stddev ÷ mean × 100)` over per-second WPM

The pure calculation engine in `js/core.js` is DOM-free and unit
tested. Run the tests with:

```sh
node --test tests/core.test.js
```

## Layout

```
index.html        markup
css/styles.css    themes and layout
js/core.js        WPM/accuracy/consistency, typing state machine,
                  word generation, history & personal bests
js/words.js       English and French word lists
js/app.js         rendering, timers, input, chart, storage
tests/            Node test runner suite for js/core.js + js/words.js
```
