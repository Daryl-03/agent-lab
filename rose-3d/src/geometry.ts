/**
 * Pure, seeded, DOM/Three-free particle generation for the rose.
 *
 * Every particle carries two poses — a tight bud and the open bloom — so the
 * vertex shader can unfurl the surface by interpolating between them. The
 * bud pose is not a scaled copy: petals are rolled inward (radial
 * compression + angular roll + y compression), so `mix(bud, open)` fans the
 * surface open instead of uniformly scaling the whole rose.
 */

export type Vec3 = [number, number, number];
export type LayerId = 'spiral' | 'inner' | 'middle' | 'outer' | 'stem' | 'leaf';

export interface ParticleSpec {
  budPos: Vec3;
  openPos: Vec3;
  glyphIndex: number; // 0..51  A-Z then a-z
  color: [number, number, number]; // linear RGB, 0..1
  size: number; // world units, ~0.042..0.085
  layer: LayerId;
  bloomDelay: number; // fraction of BLOOM_MS
  bloomDuration: number; // fraction of BLOOM_MS
  twistBud: number; // rad, glyph rotation in bud pose
  twistOpen: number;
  seed: number; // 0..1, per-particle shimmer seed
}

export interface RoseConfig {
  seed?: number;
  spiral?: number;
  innerPetals?: number;
  innerPerPetal?: number;
  middlePetals?: number;
  middlePerPetal?: number;
  outerPetals?: number;
  outerPerPetal?: number;
  stem?: number;
  leafCounts?: [number, number, number];
}

export interface RoseParticles {
  particles: ParticleSpec[];
  counts: Record<LayerId, number>;
}

export const BLOOM_MS = 4500;

export const LAYER_TIMING: Record<LayerId, { delay: number; duration: number }> = {
  outer: { delay: 0, duration: 0.8 },
  middle: { delay: 0.12, duration: 0.75 },
  inner: { delay: 0.25, duration: 0.65 },
  spiral: { delay: 0.42, duration: 0.58 },
  stem: { delay: 0, duration: 1 },
  leaf: { delay: 0, duration: 1 },
};

export function bloomProgressAt(elapsedMs: number): number {
  return clamp(elapsedMs / BLOOM_MS, 0, 1);
}

// NOTE (correction cycle 1, F5): `layerProgress` was removed — it was
// tested but unused. The shader computes the equivalent smoothstep per
// particle from `aBloomDelay`/`aBloomDuration`, which are set from
// `LAYER_TIMING` below; that is the single source of truth.

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HEAD_Y = 1.2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** sRGB hex -> linear RGB triple. */
function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const chan = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return [chan((n >> 16) & 255), chan((n >> 8) & 255), chan(n & 255)];
}

function mixHex(a: string, b: string, t: number, bright: number): [number, number, number] {
  const ca = hexToLinear(a);
  const cb = hexToLinear(b);
  // Interpolate in linear space then apply a per-particle brightness jitter.
  return [clamp(lerp(ca[0], cb[0], t) * bright, 0, 1), clamp(lerp(ca[1], cb[1], t) * bright, 0, 1), clamp(lerp(ca[2], cb[2], t) * bright, 0, 1)];
}

interface PetalRing {
  layer: 'inner' | 'middle' | 'outer';
  petals: number;
  perPetal: number;
  baseR: number;
  length: number;
  width: number;
  baseY: number;
  rise: number;
  droop: number;
  ruffleAmp: number;
  baseColor: string;
}

function petalPosition(
  ring: PetalRing,
  theta: number,
  u: number,
  v: number,
  bud: boolean,
  budFactor: number,
): Vec3 {
  const er = [Math.cos(theta), Math.sin(theta)] as const; // radial in XZ
  const et = [-Math.sin(theta), Math.cos(theta)] as const; // tangential in XZ
  // Broad across most of the petal, pointed only at the very tip, so
  // neighbouring petals overlap instead of leaving black gaps.
  const widthAt = ring.width * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 0.7);
  // Damped ruffle/cup: strong waves fold the surface back on itself in
  // projection, concentrating particles into white streaks along crests.
  const ruffle = Math.sin(u * 3 * Math.PI + theta * 2.1 + v * 0.8) * (0.02 + ring.ruffleAmp * u);
  const edgeCurl = 0.1 * v * v * (0.35 + u); // edges lift, cupping the petal
  // Sloping sheet: base high, tip low and outward. The broad face therefore
  // faces up/outward and reads as a sheet from a slightly-raised camera,
  // instead of a horizontal disc seen edge-on. Near the tip the petal
  // curls back under (radial + extra drop), filling the head's underside
  // instead of leaving hanging strands.
  const tipT = clamp((u - 0.55) / 0.45, 0, 1);
  const yProfile = ring.baseY - ring.droop * Math.pow(u, 1.2) + ring.rise * Math.sin(Math.PI * u) * 0.25 - 0.38 * tipT * tipT;

  if (!bud) {
    // Stronger tip curl-under: tips fold inward and down around the stem
    // top instead of hanging as separate sheets with a gap below the head.
    const r = ring.baseR + u * ring.length - 0.42 * ring.length * tipT * tipT;
    const y = yProfile + ruffle + edgeCurl;
    const tang = v * widthAt + 0.04 * Math.sin(u * 4 * Math.PI + theta);
    return [er[0] * r + et[0] * tang, y, er[1] * r + et[1] * tang];
  }

  // Bud: strongly rolled inward — radial compression, a large angular
  // roll toward the centre, and the tip curled back in, so `mix(bud,
  // open)` visibly rolls/unfurls the petal surface instead of just
  // expanding its radius (F3). y is compressed toward (and lifted
  // above) the head centre, and the cross-petal cup is deepened.
  const thetaB = theta + 1.05 * (1 - u) + 0.2 * u;
  const erB = [Math.cos(thetaB), Math.sin(thetaB)] as const;
  const etB = [-Math.sin(thetaB), Math.cos(thetaB)] as const;
  let r = ring.baseR * 0.38 + u * ring.length * 0.24 * budFactor;
  r -= 0.28 * Math.sin(Math.PI * u); // curl the tip back in
  const yOpen = yProfile + ruffle + edgeCurl;
  const y = 1.48 + (yOpen - 1.48) * 0.35 + 0.22 * Math.sin(Math.PI * u) + 0.12 * v * v;
  const tang = v * widthAt * 0.35;
  return [erB[0] * r + etB[0] * tang, y, erB[1] * r + etB[1] * tang];
}

function makePetalRing(rng: () => number, ring: PetalRing, out: ParticleSpec[]): void {
  const timing = LAYER_TIMING[ring.layer];
  for (let petal = 0; petal < ring.petals; petal++) {
    const theta = (petal / ring.petals) * Math.PI * 2 + petal * 0.37;
    const phase = petal * GOLDEN;
    const budFactor = 0.92 + rng() * 0.16; // 0.92..1.08 variation per petal
    const twistBud = -0.9 - rng() * 0.6; // -0.9..-1.5: glyphs rotate open with the petal

    // Jittered grid (70%) + random fill (30%) to reach perPetal exactly.
    // Grid aspect follows physical extent: v spans 2*width, u spans length,
    // otherwise points form dense u-lines with dark gaps across v.
    const gridCount = Math.floor(ring.perPetal * 0.7);
    const aspect = (2 * ring.width) / ring.length;
    const nU = Math.max(12, Math.round(Math.sqrt(gridCount / aspect)));
    const nV = Math.max(8, Math.ceil(gridCount / nU));
    const uv: [number, number][] = [];
    for (let iu = 0; iu < nU && uv.length < gridCount; iu++) {
      for (let iv = 0; iv < nV && uv.length < gridCount; iv++) {
        uv.push([(iu + 0.5 + (rng() - 0.5) * 0.8) / nU, (iv + 0.5 + (rng() - 0.5) * 0.8) / nV * 2 - 1]);
      }
    }
    while (uv.length < ring.perPetal) uv.push([rng(), rng() * 2 - 1]);

    for (const [uRaw, vRaw] of uv) {
      const u = clamp(uRaw, 0.02, 0.99);
      const v = clamp(vRaw, -1, 1);
      const openPos = petalPosition(ring, theta, u, v, false, 1);
      const budPos = petalPosition(ring, theta, u, v, true, budFactor);
      // small jitter so the surface reads as grain, not a lattice
      const j = () => (rng() - 0.5) * 0.035;
      openPos[0] += j(); openPos[1] += j(); openPos[2] += j();
      budPos[0] += j(); budPos[1] += j(); budPos[2] += j();
      const bright = 0.55 + rng() * 0.3;
      out.push({
        budPos,
        openPos,
        glyphIndex: Math.floor(rng() * 52),
        color: mixHex(ring.baseColor, '#ffb3c6', Math.pow(u, 1.15) * 0.65, bright),
        // Larger glyph-bearing points (legibility at the closer framing).
        size: 0.052 + rng() * 0.028,
        layer: ring.layer,
        bloomDelay: timing.delay + (rng() - 0.5) * 0.04,
        bloomDuration: timing.duration,
        twistBud: twistBud + (rng() - 0.5) * 0.2,
        twistOpen: (rng() - 0.5) * 0.5,
        seed: rng(),
      });
      void phase;
    }
  }
}

interface LeafDef {
  base: [number, number];
  dir: [number, number];
  length: number;
  width: number;
  count: number;
}

function makeLeaf(rng: () => number, def: LeafDef, out: ParticleSpec[]): void {
  const len = Math.hypot(def.dir[0], def.dir[1]);
  const dx = def.dir[0] / len;
  const dy = def.dir[1] / len;
  const px = -dy; // perpendicular in XY
  const py = dx;
  for (let i = 0; i < def.count; i++) {
    const s = rng();
    const v = rng() * 2 - 1;
    const wp = Math.pow(Math.sin(Math.PI * s), 0.8) * def.width; // pointed tip, narrow base
    const x = def.base[0] + dx * s * def.length + px * v * wp;
    const y = def.base[1] + dy * s * def.length + py * v * wp + 0.12 * Math.sin(Math.PI * s);
    const z = -0.32 * Math.abs(v) * wp + 0.18 * s * s - 0.05; // midrib fold + gentle forward curl
    const bright = 0.55 + rng() * 0.3;
    const t = clamp(s * 0.7 + (1 - Math.abs(v)) * 0.3, 0, 1);
    const pos: Vec3 = [x, y, z];
    out.push({
      budPos: [...pos],
      openPos: pos,
      glyphIndex: Math.floor(rng() * 52),
      color: mixHex('#0f6b3a', '#1faa5e', clamp(t, 0, 0.75), bright),
      // brighten the midrib / tip with the highlight green
      size: 0.05 + rng() * 0.025,
      layer: 'leaf',
      bloomDelay: 0,
      bloomDuration: 1,
      twistBud: 0,
      twistOpen: (rng() - 0.5) * 0.4,
      seed: rng(),
    });
    // overlay highlight tint for near-midrib particles
    if (Math.abs(v) < 0.25) {
      const p = out[out.length - 1];
      const hi = hexToLinear('#6ee7a0');
      p.color = [clamp(lerp(p.color[0], hi[0], 0.35), 0, 1), clamp(lerp(p.color[1], hi[1], 0.35), 0, 1), clamp(lerp(p.color[2], hi[2], 0.35), 0, 1)];
    }
  }
}

export function generateRoseParticles(config: RoseConfig | number = 42): RoseParticles {
  const cfg: RoseConfig = typeof config === 'number' ? { seed: config } : config;
  const rng = mulberry32(cfg.seed ?? 42);
  const particles: ParticleSpec[] = [];

  // Spiral heart: golden-angle spiral, r <= 0.55, domed.
  const spiralCount = cfg.spiral ?? 7000;
  for (let i = 0; i < spiralCount; i++) {
    const t = (i + 0.5) / spiralCount;
    const r = 0.55 * Math.sqrt(t) * (1 + 0.06 * Math.sin(i * 0.7));
    const ang = i * GOLDEN;
    const x = r * Math.cos(ang);
    const z = r * Math.sin(ang) * 0.72;
    const y = 1.82 - r * 0.85 + (rng() - 0.5) * 0.05 + 0.08 * Math.sin(ang * 3);
    const openPos: Vec3 = [x, y, z];
    const budPos: Vec3 = [x * 0.45, 1.62 + (y - 1.62) * 0.3, z * 0.45];
    particles.push({
      budPos,
      openPos,
      glyphIndex: Math.floor(rng() * 52),
      color: mixHex('#7b1030', '#c9184a', clamp(r / 0.55, 0, 1), 0.55 + rng() * 0.3),
      size: 0.055 + rng() * 0.03,
      layer: 'spiral',
      bloomDelay: LAYER_TIMING.spiral.delay + (rng() - 0.5) * 0.04,
      bloomDuration: LAYER_TIMING.spiral.duration,
      twistBud: -0.8 - rng() * 0.4,
      twistOpen: (rng() - 0.5) * 0.5,
      seed: rng(),
    });
  }

  // Wider petals + more droop: neighbouring sheets overlap and the tips
  // fold down around the stem top, closing the black gaps between sheets.
  makePetalRing(rng, { layer: 'inner', petals: cfg.innerPetals ?? 6, perPetal: cfg.innerPerPetal ?? 3400, baseR: 0.35, length: 0.8, width: 0.68, baseY: 1.7, rise: 0.3, droop: 0.9, ruffleAmp: 0.05, baseColor: '#c9184a' }, particles);
  makePetalRing(rng, { layer: 'middle', petals: cfg.middlePetals ?? 8, perPetal: cfg.middlePerPetal ?? 4000, baseR: 0.55, length: 1.1, width: 0.92, baseY: 1.55, rise: 0.35, droop: 1.35, ruffleAmp: 0.08, baseColor: '#ff4d8d' }, particles);
  makePetalRing(rng, { layer: 'outer', petals: cfg.outerPetals ?? 10, perPetal: cfg.outerPerPetal ?? 3600, baseR: 0.8, length: 1.25, width: 1.12, baseY: 1.4, rise: 0.4, droop: 1.7, ruffleAmp: 0.11, baseColor: '#ff7ab0' }, particles);

  // Stem: thin cylinder, y 0.15..-3.2 — top rises into the head underside
  // so the stem meets the drooping outer petals (no visible gap).
  const stemCount = cfg.stem ?? 8000;
  for (let i = 0; i < stemCount; i++) {
    const t = i / (stemCount - 1);
    const y = 0.15 - t * 3.35 + (rng() - 0.5) * 0.03;
    const bend = 0.045 * Math.sin(y * 1.15 + 0.4);
    const ang = rng() * Math.PI * 2;
    const rad = 0.055 * Math.sqrt(rng());
    const pos: Vec3 = [bend + Math.cos(ang) * rad, y, Math.sin(ang) * rad];
    particles.push({
      budPos: [...pos],
      openPos: pos,
      glyphIndex: Math.floor(rng() * 52),
      color: mixHex('#0f6b3a', '#1faa5e', rng() * 0.6, 0.55 + rng() * 0.3),
      size: 0.042 + rng() * 0.02,
      layer: 'stem',
      bloomDelay: 0,
      bloomDuration: 1,
      twistBud: 0,
      twistOpen: (rng() - 0.5) * 0.3,
      seed: rng(),
    });
  }

  const leafCounts = cfg.leafCounts ?? [4500, 4000, 2500];
  // Thinner, more pointed leaves (reference: thin pointed leaves, not
  // chunky ovals); bases nudged so they attach near the stem.
  // Bases raised so all three leaves stay in frame at the closer
  // head-fit framing (wide screens cut off below ~y -2.6).
  makeLeaf(rng, { base: [0.08, -1.7], dir: [-0.92, -0.32], length: 1.7, width: 0.38, count: leafCounts[0] }, particles);
  makeLeaf(rng, { base: [-0.04, -2.2], dir: [0.92, -0.22], length: 1.6, width: 0.36, count: leafCounts[1] }, particles);
  makeLeaf(rng, { base: [0.04, -2.45], dir: [0.55, -0.8], length: 0.9, width: 0.25, count: leafCounts[2] }, particles);

  const counts: Record<LayerId, number> = { spiral: 0, inner: 0, middle: 0, outer: 0, stem: 0, leaf: 0 };
  for (const p of particles) counts[p.layer]++;
  void HEAD_Y;
  return { particles, counts };
}
