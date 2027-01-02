# Rose Blooming

A single-page ASCII rose that blooms once from a bud to full bloom, then
holds the final rose. Colours are an ANSI-style palette (petals red/pink,
stem and leaves green, ground muted) rendered with CSS classes; shapes use
ASCII characters only.

## Run

Serve this directory (ES modules do not work from `file://`):

```sh
python -m http.server 8000
```

Then open <http://localhost:8000/>. The bloom auto-plays once (12 frames,
500 ms apart), then holds. Use **Replay bloom** to play it again. With
`prefers-reduced-motion: reduce`, the final bloom is shown immediately.

## Tests

```sh
node --test "tests/**/*.test.js"
```

No dependencies, no build step.
