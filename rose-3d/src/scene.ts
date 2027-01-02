// The only module that imports Three. Builds ONE THREE.Points draw call
// from geometry.ts ParticleSpecs, owns the bloom/rotation state machine,
// drag, keyboard, resize and the animation loop.
// Compiled to dist/src/, so ../../vendor lands on rose-3d/vendor/.
import * as THREE from '../../vendor/three.module.min.js';
import { generateRoseParticles, bloomProgressAt, BLOOM_MS, type LayerId } from './geometry.js';
import { buildGlyphAtlas, GLYPH_COUNT } from './glyphAtlas.js';
import { VERTEX_SHADER, FRAGMENT_SHADER } from './shaders.js';

export type RoseState = 'blooming' | 'rotating' | 'open' | 'dragging' | 'error';

export interface RoseSceneOptions {
  reducedMotion?: boolean;
  onBloomEnd?: () => void;
}

export interface RoseScene {
  getState(): RoseState;
  getBloomT(): number;
  getRotation(): { x: number; y: number };
  startBloomAgain(): boolean;
  dispose(): void;
  particleCount: number;
  glyphCount: number;
  bloomMs: number;
}

const LAYER_INDEX: Record<LayerId, number> = {
  spiral: 0, inner: 1, middle: 2, outer: 3, stem: 4, leaf: 5,
};

export function createRoseScene(container: HTMLElement, options: RoseSceneOptions = {}): RoseScene {
  const reducedMotion = options.reducedMotion ?? false;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 1);
  container.appendChild(renderer.domElement);
  const canvas = renderer.domElement as HTMLCanvasElement;
  canvas.style.display = 'block';
  canvas.style.touchAction = 'none';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

  const { particles } = generateRoseParticles(42);
  const n = particles.length;

  const geometry = new THREE.BufferGeometry();
  const position = new Float32Array(n * 3);
  const budPos = new Float32Array(n * 3);
  const openPos = new Float32Array(n * 3);
  const color = new Float32Array(n * 3);
  const glyph = new Float32Array(n);
  const size = new Float32Array(n);
  const layer = new Float32Array(n);
  const seed = new Float32Array(n);
  const bloomDelay = new Float32Array(n);
  const bloomDuration = new Float32Array(n);
  const twistBud = new Float32Array(n);
  const twistOpen = new Float32Array(n);

  particles.forEach((p, i) => {
    position.set(p.openPos, i * 3);
    budPos.set(p.budPos, i * 3);
    openPos.set(p.openPos, i * 3);
    color.set(p.color, i * 3);
    glyph[i] = p.glyphIndex;
    size[i] = p.size;
    layer[i] = LAYER_INDEX[p.layer];
    seed[i] = p.seed;
    bloomDelay[i] = p.bloomDelay;
    bloomDuration[i] = p.bloomDuration;
    twistBud[i] = p.twistBud;
    twistOpen[i] = p.twistOpen;
  });

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aBudPos', new THREE.Float32BufferAttribute(budPos, 3));
  geometry.setAttribute('aOpenPos', new THREE.Float32BufferAttribute(openPos, 3));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute('aGlyph', new THREE.Float32BufferAttribute(glyph, 1));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  geometry.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  geometry.setAttribute('aBloomDelay', new THREE.Float32BufferAttribute(bloomDelay, 1));
  geometry.setAttribute('aBloomDuration', new THREE.Float32BufferAttribute(bloomDuration, 1));
  geometry.setAttribute('aTwistBud', new THREE.Float32BufferAttribute(twistBud, 1));
  geometry.setAttribute('aTwistOpen', new THREE.Float32BufferAttribute(twistOpen, 1));

  const atlas = buildGlyphAtlas(THREE);

  const uniforms = {
    uBloom: { value: reducedMotion ? 1 : 0 },
    uTime: { value: 0 },
    uRotY: { value: 0 },
    uRotX: { value: 0 },
    uPixelRatio: { value: 1 },
    uScale: { value: 1 },
    uAtlas: { value: atlas },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);

  // --- state machine -------------------------------------------------------
  let state: 'blooming' | 'rotating' | 'open' = reducedMotion ? 'open' : 'blooming';
  let bloomStart = performance.now();
  let bloomT = reducedMotion ? 1 : 0;
  let rotY = 0;
  let rotX = 0;
  let dragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let lastInteraction = -Infinity; // auto-rotation may run immediately after bloom
  let frozenTime = 0;
  let disposed = false;
  let raf = 0;
  let lastFrame = performance.now();

  function resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / Math.max(h, 1);
    camera.aspect = aspect;
    // Head-fit framing (replaces the 9.5 floor that made the head ~1/3
    // of the frame width in landscape): the head (max radial extent
    // ~2.2, top y ~1.9) must span a large portion of the width, so
    // distance is driven by whichever of the head's half-width (2.5)
    // or half-height (2.15) needs the larger distance. Wide screens
    // are height-driven (head ~64% wide, ~55% tall, stem to ~-2.3);
    // narrow/portrait screens are width-driven (head ~88% wide, whole
    // stem still in frame, head anchored at the top).
    const tan21 = Math.tan(THREE.MathUtils.degToRad(21));
    const dist = Math.max(2.5 / (tan21 * aspect), 2.3 / tan21);
    // Camera just above the head centre, tilted down so the visible
    // window's top edge sits at y ~2.15 (just above the head top) and
    // the head reads large at the top with the stem down the centre.
    const camY = 1.05;
    const tiltDeg = THREE.MathUtils.clamp(
      21 - THREE.MathUtils.radToDeg(Math.atan((2.15 - camY) / dist)),
      5, 18,
    );
    camera.position.set(0, camY, dist);
    camera.lookAt(0, camY - dist * Math.tan(THREE.MathUtils.degToRad(tiltDeg)), 0);
    camera.updateProjectionMatrix();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h);
    uniforms.uPixelRatio.value = pixelRatio;
    uniforms.uScale.value = (h * 0.5) / Math.tan(THREE.MathUtils.degToRad(21));
  }

  function tick(now: number): void {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;

    if (state === 'blooming') {
      bloomT = bloomProgressAt(now - bloomStart);
      uniforms.uBloom.value = bloomT;
      if (bloomT >= 1) {
        state = reducedMotion ? 'open' : 'rotating';
        options.onBloomEnd?.();
      }
    }

    if (!reducedMotion) {
      frozenTime = now / 1000;
    }
    uniforms.uTime.value = reducedMotion ? 0 : frozenTime;

    if (state === 'rotating' && !dragging && now - lastInteraction > 1000) {
      rotY += 0.25 * dt;
    }
    uniforms.uRotY.value = rotY;
    uniforms.uRotX.value = rotX;
    renderer.render(scene, camera);
  }

  // --- interaction ---------------------------------------------------------
  function onPointerDown(e: PointerEvent): void {
    dragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent): void {
    if (!dragging) return;
    rotY += (e.clientX - lastPointerX) * 0.01;
    rotX = THREE.MathUtils.clamp(rotX + (e.clientY - lastPointerY) * 0.01, -0.6, 0.6);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    lastInteraction = performance.now();
  }
  function onPointerUp(e: PointerEvent): void {
    if (!dragging) return;
    dragging = false;
    lastInteraction = performance.now();
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* already released */ }
  }
  function onKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (e.key === 'ArrowLeft') rotY -= 0.15;
    if (e.key === 'ArrowRight') rotY += 0.15;
    if (e.key === 'ArrowUp') rotX = THREE.MathUtils.clamp(rotX - 0.1, -0.6, 0.6);
    if (e.key === 'ArrowDown') rotX = THREE.MathUtils.clamp(rotX + 0.1, -0.6, 0.6);
    lastInteraction = performance.now();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  container.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', resize);

  resize();
  if (reducedMotion) {
    uniforms.uBloom.value = 1;
    bloomT = 1;
  }
  raf = requestAnimationFrame(tick);

  return {
    particleCount: n,
    glyphCount: GLYPH_COUNT,
    bloomMs: BLOOM_MS,
    getState(): RoseState {
      if (dragging) return 'dragging';
      return state;
    },
    getBloomT(): number { return bloomT; },
    getRotation(): { x: number; y: number } { return { x: rotX, y: rotY }; },
    startBloomAgain(): boolean {
      if (state === 'blooming') return false;
      if (reducedMotion) {
        bloomT = 1;
        uniforms.uBloom.value = 1;
        state = 'open';
        options.onBloomEnd?.();
        return true;
      }
      state = 'blooming';
      bloomStart = performance.now();
      bloomT = 0;
      uniforms.uBloom.value = 0;
      return true;
    },
    dispose(): void {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      container.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', resize);
      geometry.dispose();
      material.dispose();
      atlas.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
