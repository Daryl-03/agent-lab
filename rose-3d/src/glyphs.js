// Canvas-generated letter textures: one 128x128 canvas per letter,
// drawn once in white on transparency; material colour tints the glyph.
// System serif stack only — no web font.

export const GLYPH_CANVAS_SIZE = 128;

export function makeLetterCanvas(letter) {
  const canvas = document.createElement('canvas');
  canvas.width = GLYPH_CANVAS_SIZE;
  canvas.height = GLYPH_CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, GLYPH_CANVAS_SIZE, GLYPH_CANVAS_SIZE);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 96px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, GLYPH_CANVAS_SIZE / 2, GLYPH_CANVAS_SIZE / 2 + 4);
  return canvas;
}

/** Build a Map<letter, CanvasTexture> for all 52 letters. */
export function buildGlyphTextures(THREE) {
  const textures = new Map();
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  for (const letter of letters) {
    const texture = new THREE.CanvasTexture(makeLetterCanvas(letter));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    textures.set(letter, texture);
  }
  return textures;
}
