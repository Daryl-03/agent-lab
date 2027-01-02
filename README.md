<img src="assets/cadence.svg" width="64" height="64" alt="">

# Cadence

A local-only typing speed test. Pick a duration (15, 30, 60 or 120 seconds)
and a language (English or French), type the generated words, and get WPM,
raw WPM, accuracy, a per-second performance graph, personal bests, and a
persistent history — all stored in your browser, with no backend or network
requests.

## Run

```sh
python -m http.server 8000
```

Then open <http://localhost:8000>. ES modules do not work from `file://`,
so serve the directory over HTTP.

## Tests

```sh
node --test "tests/*.test.js"
```

Pure logic (scoring, word lists, storage, timer, graph) is covered by
Node's built-in test runner; there are no dependencies.

## Shortcuts

| Key | Action |
|---|---|
| Type | Start the timer on the first keystroke |
| `Tab` / `Enter` | Instant restart |
| `Shift+Tab` | Previous duration (when idle) |
| `Esc` | Cancel a running test, or dismiss results |
| `1`–`4` | Duration 15 / 30 / 60 / 120 (when idle) |
| `L` | Toggle English / French (when idle) |
| `T` | Toggle light / dark theme (from System, goes to Dark) |
| `H` | Toggle history panel |

While a test is running, every letter is typing; only restart, cancel,
backspace, and typing work.

## Themes

The theme button in the header cycles **System → Light → Dark →
System**, and always shows the current setting (with the next choice
in its tooltip / accessible name). `System` follows the operating
system's light/dark preference live. `T` is an explicit light ↔ dark
toggle only: from System it goes to Dark, so use the button to return
to System.

## Input

Typing is handled on `keydown` (so `Tab`/`Enter`/`Esc`/backspace
shortcuts and event-based scoring work), with a deduplicated `input`
fallback for single-character `insertText` insertions that arrive
without a keydown — accented characters, IME commits, and mobile
keyboards. Each keystroke counts exactly once; composition and paste
are not typed.

## Layout

- `index.html`, `styles.css` — page and theme tokens
- `src/main.js` — wiring only; `src/state.js` — session state machine
- `src/scoring.js`, `src/words.js`, `src/timer.js`, `src/storage.js`,
  `src/graph.js` — pure, DOM-free modules
- `src/render.js`, `src/keyboard.js` — DOM and key routing
- `src/words/en.js`, `src/words/fr.js` — word lists
