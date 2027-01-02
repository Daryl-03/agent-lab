# The Letter Rose — dense GLSL typographic particle rose

One `THREE.Points` draw call of 108,600 particles (spiral heart + three
ruffled petal rings + stem + three leaves). Every particle renders a
micro letter (A–Z / a–z) in the fragment shader from a runtime canvas
glyph atlas — no dot sprites, no textured planes, no post-processing.
The rose auto-blooms once from a rolled bud to full bloom over 4.5 s,
then rotates slowly. Drag or use arrow keys to turn it.

## Build / run

```powershell
cd rose-3d
npm.cmd install      # once: dev-only TypeScript (+ @types/node)
npm.cmd run build    # tsc only, no bundler
npm.cmd run test     # build + node --test (pure geometry / bloom)
python -m http.server 8000
# open http://localhost:8000/
```

`dist/` and `node_modules/` are gitignored. The page is fully local:
HTML, CSS, `dist/*.js` and the vendored Three.js only.

## Layout

- `src/geometry.ts` — pure, seeded (mulberry32, seed 42), DOM/Three-free
  particle generation: bud/open poses, colours, bloom timing windows.
- `src/shaders.ts` — vertex/fragment GLSL (atlas sampling, glow halo,
  bud→open interpolation, rotation).
- `src/glyphAtlas.ts` — one 1024×1024 canvas texture, 8×8 grid, 52 glyphs.
- `src/scene.ts` — the only Three import; renderer, one `Points`, state
  machine, drag/keyboard/resize.
- `src/main.ts` — DOM wiring, dynamic import + WebGL fallback, read-only
  frozen `window.__rose3d` debug seam (`getState`, `getBloomT`,
  `getRotation`, `particleCount`, `glyphCount`, `bloomMs`).

## Provenance

Three.js is vendored, pinned `three@0.170.0`:
`vendor/three.module.min.js`, 691,648 bytes,
SHA-256 `08FD7545D13D2C7FB65AB691530A802DAFEFD638596501854F267D0FB13C39E7`.
It is kept byte-identical and never re-downloaded.
