// GLSL for the single THREE.Points draw call. Pure strings, no Three import.

export const UNIFORMS = {
  uBloom: 'uBloom',
  uTime: 'uTime',
  uRotY: 'uRotY',
  uRotX: 'uRotX',
  uPixelRatio: 'uPixelRatio',
  uScale: 'uScale',
  uAtlas: 'uAtlas',
} as const;

export const VERTEX_SHADER = /* glsl */ `
attribute vec3 aBudPos;
attribute vec3 aOpenPos;
attribute vec3 aColor;
attribute float aGlyph;
attribute float aSize;
attribute float aLayer;
attribute float aSeed;
attribute float aBloomDelay;
attribute float aBloomDuration;
attribute float aTwistBud;
attribute float aTwistOpen;

uniform float uBloom;
uniform float uTime;
uniform float uRotY;
uniform float uRotX;
uniform float uPixelRatio;
uniform float uScale;

varying vec3 vColor;
varying float vGlyph;
varying float vSeed;
varying float vLayer;
varying float vTwist;
varying float vDepth;
varying float vBloomP;

mat2 rotX(float a) {
  float c = cos(a); float s = sin(a);
  return mat2(c, -s, s, c);
}
mat2 rotY(float a) {
  float c = cos(a); float s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  float p = smoothstep(0.0, 1.0, clamp((uBloom - aBloomDelay) / max(aBloomDuration, 1e-4), 0.0, 1.0));
  vec3 pos = mix(aBudPos, aOpenPos, p);
  // Y then X rotation, in-shader (no mesh rotation).
  pos.xz = rotY(uRotY) * pos.xz;
  pos.yz = rotX(uRotX) * pos.yz;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  // Closer default framing + larger aSize puts glyph-bearing points at
  // ~12-18 device px; keep the ceiling high enough that near points are
  // not clipped into square blobs.
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1) * uPixelRatio, 4.0, 40.0);
  vColor = aColor;
  vGlyph = aGlyph;
  vSeed = aSeed;
  vLayer = aLayer;
  vTwist = mix(aTwistBud, aTwistOpen, p);
  vDepth = -mv.z;
  vBloomP = p;
}
`;

export const FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uTime;

varying vec3 vColor;
varying float vGlyph;
varying float vSeed;
varying float vLayer;
varying float vTwist;
varying float vDepth;
varying float vBloomP;

void main() {
  vec2 pc = gl_PointCoord - 0.5; // -0.5..0.5
  float c = cos(vTwist);
  float s = sin(vTwist);
  vec2 rp = mat2(c, -s, s, c) * pc;
  rp = clamp(rp, -0.45, 0.45); // keep the sample inside this glyph cell
  vec2 cell = vec2(mod(vGlyph, 8.0), floor(vGlyph / 8.0));
  vec2 uv = (cell + rp + 0.5) / 8.0;
  // Sharpen the anti-aliased atlas alpha into a crisper letter stroke:
  // grey mid-tones (which read as pink mush) are pushed to stroke/void.
  // Crisp mask: grey mid-tones read as pink mush, so push them harder
  // to stroke/void than the previous 0.38..0.72 ramp.
  float glyphMask = smoothstep(0.34, 0.68, texture2D(uAtlas, uv).a);
  float d = length(pc) * 2.0; // 0 centre .. 1 edge
  // Weaker, tighter halo: the halo is the only thing visible outside
  // a glyph stroke, so cutting it raises stroke-vs-void contrast in
  // dense head/leaf regions instead of washing letters out.
  float halo = exp(-5.0 * d) * 0.035;
  float edgeFade = smoothstep(1.0, 0.78, d);
  float twinkle = 0.95 + 0.05 * sin(uTime * 2.0 + vSeed * 17.0);
  // Kept well under 1: additive stacking of ~114k overlapping glyphs
  // saturates to white otherwise. Petal surfaces stack ~4-6 effective
  // glyph strokes per pixel, so a single particle must contribute only
  // ~0.15-0.2 of full intensity for dense areas to stay pink.
  float brightness = twinkle * (0.16 + 0.08 * vBloomP);
  // In the compact bud ~114k particles stack in a small area; dim hard
  // until each layer has unfurled and spread out.
  brightness *= 0.15 + 0.85 * clamp(vBloomP * 1.2, 0.0, 1.0);
  float depthFade = clamp(1.1 - vDepth * 0.02, 0.7, 1.0);
  // Spiral (0) and inner (1) stack heavily in projection at the top;
  // dim them so the top does not blow out to white.
  float layerDim = vLayer < 0.5 ? 0.4 : (vLayer < 1.5 ? 0.6 : 1.0);
  vec3 col = vColor * (glyphMask * 0.55 + halo) * edgeFade * brightness * depthFade * layerDim;
  // Soft saturation clamp: a single particle can no longer reach white;
  // dense areas roll off to a saturated pink/magenta instead.
  col = 1.0 - exp(-col * 0.9);
  if (col.r + col.g + col.b < 0.005) discard;
  gl_FragColor = vec4(col, 1.0);
}
`;
