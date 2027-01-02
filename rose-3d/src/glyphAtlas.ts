// Runtime canvas glyph atlas: A-Z then a-z (52 glyphs) on a 1024x1024
// canvas, 8x8 grid of 128x128 cells. One CanvasTexture, sampled in the
// fragment shader. No geometry knowledge, no web font fetch.

export const GLYPH_COUNT = 52;
export const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export function buildGlyphAtlas(THREE: any): any {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d canvas context unavailable');
  ctx.clearRect(0, 0, 1024, 1024);
  ctx.fillStyle = '#ffffff';
  // Larger glyph in the 128px cell + a thin same-colour stroke thickens
  // strokes so letterforms stay legible at 12-18px point size.
  ctx.font = '700 112px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffffff';
  for (let i = 0; i < GLYPH_COUNT; i++) {
    const col = i % 8;
    const row = Math.floor(i / 8);
    ctx.fillText(GLYPHS[i], col * 128 + 64, row * 128 + 64);
    ctx.strokeText(GLYPHS[i], col * 128 + 64, row * 128 + 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  return texture;
}
