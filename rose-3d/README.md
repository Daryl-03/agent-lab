# The Letter Rose — 3D typographic bloom

A rose built entirely from letter glyphs (A–Z, a–z) in real 3D with
Three.js. On load it blooms once from a tight bud to an open rose over
~4 seconds, then rotates slowly. Drag the canvas (or use the arrow
keys) to turn it yourself; **Bloom again** replays the bloom.

## Run

No build step and no network needed:

```sh
cd rose-3d
python -m http.server 8000
# open http://localhost:8000/
```

ES modules and the vendored import require `http://` — do not open the
folder with `file://`.

## Tests

```sh
node --test tests/rose.test.js
```

Tests cover only the pure parametric module (`src/rose.js`):
determinism, glyph counts and letters, layer colours, bud vs open
poses, bloom clamping and per-layer timing.

## How it works

- `src/rose.js` — pure, seeded rose generation: four petal layers
  (spiral heart, inner, middle, outer), stem and leaves, with bud and
  open poses and per-layer bloom easing.
- `src/glyphs.js` — draws each of the 52 letters once onto a 128×128
  canvas (system serif stack, no web font) and makes a texture per
  letter.
- `src/scene.js` — the only Three.js module: builds one plane mesh per
  glyph, animates poses, handles drag/keyboard/resize.
- `src/main.js` — DOM wiring and a graceful fallback if Three.js or
  WebGL fails to load.

`prefers-reduced-motion` is checked at load: the open rose is shown
immediately with no bloom animation and no auto-rotation (drag and
Bloom again still work). It is not re-checked mid-session.

## Three.js provenance

Vendored, pinned, local — no CDN, no bundler, no import map:

- Package: `three@0.170.0`
- File: `build/three.module.min.js` from
  `https://registry.npmjs.org/three/-/three-0.170.0.tgz`
  (fetched once with `npm pack three@0.170.0`)
- Committed as `vendor/three.module.min.js` (691,648 bytes)
- SHA-256: `08FD7545D13D2C7FB65AB691530A802DAFEFD638596501854F267D0FB13C39E7`

## Controls

- Drag: rotate the rose (auto-rotation pauses, resumes after 1 s).
- Arrow keys (focus the canvas first): rotate and tilt.
- Bloom again: replay the bud → open bloom once.
