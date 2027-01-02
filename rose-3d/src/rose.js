// Pure, seeded parametric rose generation. No DOM, no Three.js.
// All rose knowledge (layers, colours, bud/open poses, bloom easing)
// lives behind generateRoseSpec() / poseAt() / bloomProgressAt().

export const BLOOM_MS = 4000;
export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~2.39996

// Per-layer bloom timing: outer opens first, inner later, spiral last.
export const LAYER_TIMING = {
  outer: { delay: 0.0, duration: 0.8 },
  middle: { delay: 0.12, duration: 0.75 },
  inner: { delay: 0.25, duration: 0.65 },
  spiral: { delay: 0.4, duration: 0.6 },
};

export const LAYER_COLOURS = {
  spiral: '#8e1f2f',
  inner: '#c9184a',
  middle: '#e6396b',
  outer: '#ff7096',
};
export const OUTER_TIP_COLOUR = '#ffb3c6';
export const STEM_COLOURS = ['#2d6a4f', '#40916c', '#74c69d'];

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

export function smoothstep(x) {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

/** Deterministic seeded RNG (mulberry32). No Math.random anywhere. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function bloomProgressAt(elapsedMs, bloomMs = BLOOM_MS) {
  if (bloomMs <= 0) return 1;
  return clamp01(elapsedMs / bloomMs);
}

/** Eased per-layer progress in [0,1] for a global bloom t in [0,1]. */
export function layerProgress(layer, t) {
  const timing = LAYER_TIMING[layer];
  if (!timing) return clamp01(t);
  return smoothstep((clamp01(t) - timing.delay) / timing.duration);
}

const lerp = (a, b, p) => a + (b - a) * p;

function lerpPose(bud, open, p) {
  return {
    position: [
      lerp(bud.position[0], open.position[0], p),
      lerp(bud.position[1], open.position[1], p),
      lerp(bud.position[2], open.position[2], p),
    ],
    rotation: [
      lerp(bud.rotation[0], open.rotation[0], p),
      lerp(bud.rotation[1], open.rotation[1], p),
      lerp(bud.rotation[2], open.rotation[2], p),
    ],
  };
}

/**
 * Pose of a glyph at global bloom progress t (0 = tight bud, 1 = open).
 * Static glyphs (stem/leaves) never move. Returns fresh arrays.
 */
export function poseAt(glyph, t) {
  const p = clamp01(t);
  if (glyph.isStatic) {
    return {
      position: [...glyph.bud.position],
      rotation: [...glyph.bud.rotation],
    };
  }
  return lerpPose(glyph.bud, glyph.open, layerProgress(glyph.layer, p));
}

/** Max horizontal (x/z) radius of non-static glyphs at bloom progress t. */
export function headBoundingRadius(spec, t) {
  let max = 0;
  for (const glyph of spec.glyphs) {
    if (glyph.isStatic) continue;
    const { position } = poseAt(glyph, t);
    max = Math.max(max, Math.hypot(position[0], position[2]));
  }
  return max;
}

const D2R = Math.PI / 180;

function petalPose({ angle, r, y, tilt, roll, jitter }) {
  return {
    position: [Math.cos(angle) * r, y, Math.sin(angle) * r],
    // y-rotation aims the plane normal outward; x = tilt, z = curl roll.
    rotation: [tilt + jitter[0], Math.PI / 2 - angle + jitter[1], roll + jitter[2]],
  };
}

function buildPetalLayer({ layer, petals, rows, cols, radius, width, size, rng, nextLetter }) {
  const glyphs = [];
  // Cup shape: petal bases sit low near the heart, petals arch up
  // then the tips fall — inner petals stay upright, outer tips droop.
  const yShape = {
    inner: (u) => 0.05 + u * 0.55,
    middle: (u) => -0.15 + Math.sin(u * Math.PI) * 0.55 - u * 0.45,
    outer: (u) => -0.25 + Math.sin(u * Math.PI) * 0.65 - u * 1.05,
  }[layer];
  // Small tilt keeps glyph faces turned toward the viewer.
  const tiltOpen = { inner: 0.12, middle: 0.28, outer: 0.45 }[layer];
  const offset = { inner: 0, middle: Math.PI / 8, outer: Math.PI / 10 }[layer];
  for (let p = 0; p < petals; p++) {
    const angle = offset + (p * 2 * Math.PI) / petals;
    for (let row = 0; row < rows; row++) {
      const u = (row + 0.5) / rows;
      for (let c = 0; c < cols; c++) {
        const v = cols === 1 ? 0 : (c / (cols - 1) - 0.5) * 2 * 0.85;
        const r = radius * (0.35 + 0.65 * u) + (rng() - 0.5) * 0.06;
        const offsetTangential = Math.sin(u * Math.PI) * width * v;
        const x = Math.cos(angle) * r - Math.sin(angle) * offsetTangential;
        const z = Math.sin(angle) * r + Math.cos(angle) * offsetTangential;
        const yOpen = yShape(u) + (rng() - 0.5) * 0.08;
        const jitter = [(rng() - 0.5) * 0.12, (rng() - 0.5) * 0.12, (rng() - 0.5) * 0.12];
        // Open pose: full radius, gentle outward tilt, flattened curl.
        const open = {
          position: [x, yOpen, z],
          rotation: [tiltOpen + jitter[0], Math.PI / 2 - angle + jitter[1], (rng() - 0.5) * 0.2 + jitter[2]],
        };
        // Bud pose: radius x~0.35, y compressed, tilted 70-80 deg inward, high curl.
        const budTilt = 72 * D2R + rng() * 8 * D2R;
        const budRoll = (v >= 0 ? 1 : -1) * (0.8 + rng() * 0.3);
        const bud = {
          position: [x * 0.35, yOpen * 0.45 + 0.18, z * 0.35],
          rotation: [budTilt + jitter[0], Math.PI / 2 - angle + jitter[1], budRoll],
        };
        glyphs.push({
          id: glyphs.length, // patched by caller for global uniqueness
          letter: nextLetter(),
          layer,
          color: layer === 'outer' && u > 0.66 ? OUTER_TIP_COLOUR : LAYER_COLOURS[layer],
          size,
          isStatic: false,
          petalIndex: p,
          u,
          v,
          bud,
          open,
        });
      }
    }
  }
  return glyphs;
}

function buildSpiral(rng, nextLetter) {
  const glyphs = [];
  const count = 36;
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    const r = 0.35 * Math.sqrt(frac);
    const angle = i * GOLDEN_ANGLE;
    const yOpen = 0.15 - r * 0.25 + (rng() - 0.5) * 0.06;
    const jitter = [(rng() - 0.5) * 0.1, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.1];
    const open = {
      position: [Math.cos(angle) * r, yOpen, Math.sin(angle) * r],
      rotation: [0.55 + jitter[0], Math.PI / 2 - angle + jitter[1], jitter[2]],
    };
    const bud = {
      position: [Math.cos(angle) * r * 0.55, yOpen * 0.35 + 0.1, Math.sin(angle) * r * 0.55],
      rotation: [75 * D2R + jitter[0], Math.PI / 2 - angle + jitter[1], 0.9],
    };
    glyphs.push({
      id: 0, letter: nextLetter(), layer: 'spiral', color: LAYER_COLOURS.spiral,
      size: 0.32, isStatic: false, petalIndex: 0, u: frac, v: 0, bud, open,
    });
  }
  return glyphs;
}

function buildStem(rng, nextLetter) {
  const glyphs = [];
  const count = 28;
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    const y = -0.9 - frac * 2.2; // -0.9 .. -3.1
    const x = Math.sin(frac * Math.PI * 1.4) * 0.14 + (rng() - 0.5) * 0.04;
    const z = -0.04 + (rng() - 0.5) * 0.04;
    const pose = {
      position: [x, y, z],
      rotation: [(rng() - 0.5) * 0.3, (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.3],
    };
    glyphs.push({
      id: 0, letter: nextLetter(), layer: 'stem',
      color: STEM_COLOURS[i % STEM_COLOURS.length],
      size: 0.3, isStatic: true, petalIndex: 0, u: frac, v: 0,
      bud: pose, open: { position: [...pose.position], rotation: [...pose.rotation] },
    });
  }
  return glyphs;
}

function buildLeaf({ base, dir, rows, cols, rng, nextLetter }) {
  const glyphs = [];
  const perp = [-dir[1], dir[0], 0]; // in-plane perpendicular
  for (let row = 0; row < rows; row++) {
    const s = (row + 0.5) / rows;
    for (let c = 0; c < cols; c++) {
      const v = (c / (cols - 1) - 0.5) * 2; // -1..1
      const length = 1.5 * s;
      const widthOffset = Math.sin(s * Math.PI) * 0.34 * v;
      const pos = [
        base[0] + dir[0] * length + perp[0] * widthOffset + (rng() - 0.5) * 0.04,
        base[1] + dir[1] * length + perp[1] * widthOffset + (rng() - 0.5) * 0.04,
        base[2] + (rng() - 0.5) * 0.08,
      ];
      const pose = {
        position: pos,
        rotation: [0.25 + (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.4, (rng() - 0.5) * 0.3],
      };
      glyphs.push({
        id: 0, letter: nextLetter(), layer: 'leaf',
        color: STEM_COLOURS[(row + c) % STEM_COLOURS.length],
        size: 0.34, isStatic: true, petalIndex: 0, u: s, v,
        bud: pose, open: { position: [...pose.position], rotation: [...pose.rotation] },
      });
    }
  }
  return glyphs;
}

/** Generate the full deterministic rose spec for a seed. */
export function generateRoseSpec(seed = 42) {
  const rng = mulberry32(seed);
  let counter = 0;
  const nextLetter = () => ALPHABET[counter++ % ALPHABET.length];

  const glyphs = [
    ...buildSpiral(rng, nextLetter),
    ...buildPetalLayer({ layer: 'inner', petals: 6, rows: 7, cols: 2, radius: 1.05, width: 0.36, size: 0.3, rng, nextLetter }),
    ...buildPetalLayer({ layer: 'middle', petals: 8, rows: 8, cols: 2, radius: 1.55, width: 0.5, size: 0.36, rng, nextLetter }),
    ...buildPetalLayer({ layer: 'outer', petals: 10, rows: 9, cols: 2, radius: 2.05, width: 0.62, size: 0.42, rng, nextLetter }),
    ...buildStem(rng, nextLetter),
    ...buildLeaf({ base: [0.1, -1.8, 0], dir: [-0.9, -0.35, 0], rows: 10, cols: 2, rng, nextLetter }),
    ...buildLeaf({ base: [-0.05, -2.6, 0], dir: [0.9, -0.25, 0], rows: 10, cols: 2, rng, nextLetter }),
  ];
  glyphs.forEach((g, i) => { g.id = i; });
  return { seed, glyphs };
}
