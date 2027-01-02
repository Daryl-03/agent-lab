import { GLYPH_ROLE } from './rose.js';

// Render one frame into a <pre> element. Non-space glyphs become
// <span class="g-*"> elements built with textContent only (never
// innerHTML with art data). Spaces stay plain text so the monospace
// grid alignment is preserved.
export function renderFrame(container, frame) {
  const fragment = document.createDocumentFragment();

  frame.forEach((row, rowIndex) => {
    if (rowIndex > 0) fragment.appendChild(document.createTextNode('\n'));
    for (const glyph of row) {
      if (glyph === ' ') {
        fragment.appendChild(document.createTextNode(' '));
        continue;
      }
      const role = GLYPH_ROLE[glyph];
      if (!role) throw new Error(`Unknown glyph: ${JSON.stringify(glyph)}`);
      const span = document.createElement('span');
      span.className = role;
      span.textContent = glyph;
      fragment.appendChild(span);
    }
  });

  container.replaceChildren(fragment);
}
