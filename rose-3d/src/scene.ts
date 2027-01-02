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
  getZoom(): number;
  setZoom(factor: number): void;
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

  // --- framing + zoom ---------------------------------------------------
  // Base (zoom=1) framing fits BOTH the head top (y~2.0) and the stem
  // base (y~-3.2): the visible window at z=0 spans topY..bottomY.
  // Cycle 3 (F1): the tilt is now gentle (front/side view, ~12 deg
  // landscape, ~5 deg portrait) so the dome reads from the side with
  // its underside skirt, not as a top-down disc. Landscape stays
  // top-anchored (head at top, stem base near the bottom); portrait
  // is centred vertically instead, because a width-driven distance
  // makes a top-anchored window expand far below the stem base.
  let baseDist = 6;
  let baseTiltDeg = 20;
  // Actual extremes: head top 1.94, stem base -3.21, leaf -3.12.
  // Margins are kept for front (positive-z) points, which project
  // beyond the z=0 fit window; tightening from 2.08/-3.42 to
  // 2.03/-3.32 recovers a little head width lost to the gentler
  // cycle-3 tilt without cropping the stem base.
  let baseTopY = 2.03;
  let baseBottomY = -3.32;
  let baseLookY = 0;
  let baseCamY = 2.5;
  let baseXHalf = 3.5;
  let baseAspect = 1;
  let zoomFactor = 1;
  let zoomAnchor: { x: number; y: number } | null = null; // world point at z=0

  function positionCamera(): void {
    const tilt = THREE.MathUtils.degToRad(baseTiltDeg);
    if (zoomFactor <= 1 || !zoomAnchor) {
      camera.position.set(0, baseCamY, baseDist);
      camera.lookAt(0, baseLookY, 0);
    } else {
      const dEff = baseDist / zoomFactor;
      camera.position.set(zoomAnchor.x, zoomAnchor.y + dEff * Math.tan(tilt), dEff);
      camera.lookAt(zoomAnchor.x, zoomAnchor.y, 0);
    }
    camera.updateProjectionMatrix();
  }

  // Unproject through the real (tilted, perspective) camera and
  // intersect the ray with the z=0 plane. A linear client->world
  // interpolation is wrong under tilt/perspective: wheel zoom
  // anchored ~1 world unit off the cursor (verified visually).
  const raycaster = new THREE.Raycaster();
  function worldFromClient(clientX: number, clientY: number): { x: number; y: number } {
    const w = window.innerWidth;
    const h = Math.max(window.innerHeight, 1);
    raycaster.setFromCamera(new THREE.Vector2((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1), camera);
    const { origin, direction } = raycaster.ray;
    if (Math.abs(direction.z) < 1e-6) return { x: 0, y: baseLookY };
    const t = -origin.z / direction.z;
    return { x: origin.x + direction.x * t, y: origin.y + direction.y * t };
  }

  function resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / Math.max(h, 1);
    baseAspect = aspect;
    camera.aspect = aspect;
    const tan21 = Math.tan(THREE.MathUtils.degToRad(21));
    // Cycle 3 (F1): front/side view. The previous 6+12*aspect tilt
    // (~22 deg at 1440) still looked down onto the head as a disc;
    // 2+6*aspect (~12 deg landscape, ~5 deg portrait) shows the
    // dome's side and its low outer skirt.
    const tiltDeg = THREE.MathUtils.clamp(2 + 6 * aspect, 4, 14);
    const distHeight = (baseTopY - baseBottomY)
      / (Math.tan(THREE.MathUtils.degToRad(tiltDeg + 21)) - Math.tan(THREE.MathUtils.degToRad(tiltDeg - 21)));
    const targetHalfWidth = aspect >= 1.2 ? 3.3 : aspect < 1.0 ? 2.6 : 2.9;
    const distWidth = targetHalfWidth * Math.cos(THREE.MathUtils.degToRad(tiltDeg)) / (tan21 * aspect);
    baseDist = Math.max(distHeight, distWidth);
    baseTiltDeg = tiltDeg;
    if (aspect < 1.0) {
      // Centred vertical fit: midpoint of the visible top/bottom at
      // z=0 equals the rose centre (midpoint of topY/bottomY), so
      // empty black is split top/bottom instead of piling below the
      // stem base, and the head top clears the title overlay.
      const centre = (baseTopY + baseBottomY) / 2;
      baseCamY = centre - baseDist * (Math.tan(THREE.MathUtils.degToRad(21 - tiltDeg)) - Math.tan(THREE.MathUtils.degToRad(21 + tiltDeg))) / 2;
      baseLookY = baseCamY - baseDist * Math.tan(THREE.MathUtils.degToRad(tiltDeg));
    } else {
      baseCamY = baseTopY + baseDist * Math.tan(THREE.MathUtils.degToRad(tiltDeg - 21));
      baseLookY = baseCamY - baseDist * Math.tan(THREE.MathUtils.degToRad(tiltDeg));
    }
    baseXHalf = (baseDist * tan21 * aspect) / Math.cos(THREE.MathUtils.degToRad(tiltDeg));
    positionCamera();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h);
    uniforms.uPixelRatio.value = pixelRatio;
    uniforms.uScale.value = (h * 0.5) / tan21;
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
  // Zoom: wheel dollies toward the world point under the cursor, so
  // dense head/leaf regions can be inspected at 1:1; double-click
  // toggles a 1.9x inspection zoom, a second double-click resets.
  function applyZoom(factor: number, anchor?: { x: number; y: number }): void {
    if (factor <= 1.001) {
      zoomFactor = 1;
      zoomAnchor = null;
    } else {
      zoomFactor = THREE.MathUtils.clamp(factor, 0.6, 3.2);
      if (anchor) zoomAnchor = anchor;
      else if (!zoomAnchor) zoomAnchor = { x: 0, y: 1.2 }; // head centre
    }
    positionCamera();
  }
  function onWheel(e: WheelEvent): void {
    if (e.deltaY === 0) return;
    e.preventDefault();
    applyZoom(zoomFactor * Math.exp(-e.deltaY * 0.0012), worldFromClient(e.clientX, e.clientY));
  }
  function onDblClick(e: MouseEvent): void {
    if (zoomFactor < 1.5) applyZoom(1.9, worldFromClient(e.clientX, e.clientY));
    else applyZoom(1);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === '+' || e.key === '=') { applyZoom(zoomFactor * 1.35); e.preventDefault(); return; }
    if (e.key === '-' || e.key === '_') { applyZoom(zoomFactor / 1.35); e.preventDefault(); return; }
    if (e.key === '0') { applyZoom(1); e.preventDefault(); return; }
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
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', onDblClick);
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
    getZoom(): number { return zoomFactor; },
    setZoom(factor: number): void { applyZoom(factor); },
    dispose(): void {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDblClick);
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
