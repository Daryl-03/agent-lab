// Three.js wiring only: renderer/scene/camera/lights, mesh build,
// animation state machine, drag, keyboard, resize. The only module
// importing Three. Rose knowledge lives in ./rose.js (pure).
import * as THREE from '../vendor/three.module.min.js';
import { generateRoseSpec, poseAt, bloomProgressAt } from './rose.js';
import { buildGlyphTextures } from './glyphs.js';

const ROTATION_SPEED = 0.25; // rad/s
const RESUME_DELAY_MS = 1000;
const DRAG_FACTOR = 0.01;
const TILT_LIMIT = 0.6;

export function createRoseScene(container, { reducedMotion = false, onBloomComplete } = {}) {
  // Throws if WebGL is unavailable — main.js catches and shows fallback.
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x160a1f);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
  // Pull back on narrow (portrait) viewports so the head (radius ~2.1)
  // stays fully in frame horizontally.
  function frameCamera() {
    const aspect = window.innerWidth / window.innerHeight;
    camera.aspect = aspect;
    camera.position.set(0, 0.2, Math.max(8.5, 3.1 / (Math.tan(THREE.MathUtils.degToRad(21)) * aspect)));
    camera.lookAt(0, -0.4, 0);
    camera.updateProjectionMatrix();
  }
  frameCamera();

  scene.add(new THREE.AmbientLight(0xffffff, 0.85));
  const hemi = new THREE.HemisphereLight(0xfff2e0, 0x2a1a2e, 0.6);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.3);
  key.position.set(3, 4, 5);
  scene.add(key);

  const spec = generateRoseSpec(42);
  const textures = buildGlyphTextures(THREE);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const materialCache = new Map();
  const materialFor = (letter, color) => {
    const keyName = `${letter}|${color}`;
    if (!materialCache.has(keyName)) {
      materialCache.set(keyName, new THREE.MeshLambertMaterial({
        map: textures.get(letter),
        color,
        side: THREE.DoubleSide,
        transparent: true,
        alphaTest: 0.5,
      }));
    }
    return materialCache.get(keyName);
  };

  const group = new THREE.Group();
  scene.add(group);
  const meshes = spec.glyphs.map((glyph) => {
    const mesh = new THREE.Mesh(geometry, materialFor(glyph.letter, glyph.color));
    mesh.scale.set(glyph.size, glyph.size, 1);
    // Yaw first, then tilt: rotation.y aims the normal radially,
    // rotation.x then tips the glyph face up/down relative to that.
    mesh.rotation.order = 'YXZ';
    group.add(mesh);
    return mesh;
  });

  const applyPose = (glyph, mesh, t) => {
    const { position, rotation } = poseAt(glyph, t);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  };
  const applyAll = (t) => {
    spec.glyphs.forEach((glyph, i) => applyPose(glyph, meshes[i], t));
  };

  // --- State machine: blooming -> rotating (reduced: open, no auto-rotate)
  let state = reducedMotion ? 'reduced' : 'blooming';
  let bloomT = reducedMotion ? 1 : 0;
  let startTime = performance.now();
  let generation = 0;
  let dragging = false;
  let resumeAt = 0; // auto-rotation paused until this wall-clock time
  let lastFrame = performance.now();
  let rafId = 0;

  applyAll(bloomT);

  function finishBloom(gen) {
    if (gen !== generation) return; // stale generation: no-op
    state = reducedMotionInitial ? 'reduced' : 'rotating';
    bloomT = 1;
    applyAll(1);
    onBloomComplete?.();
  }
  // reducedMotion flag as set at load (replay still honours it).
  const reducedMotionInitial = reducedMotion;

  function startBloom() {
    generation++;
    const gen = generation;
    state = 'blooming';
    bloomT = 0;
    startTime = performance.now();
    applyAll(0);
    return gen;
  }

  function pauseAutoRotation() {
    resumeAt = performance.now() + RESUME_DELAY_MS;
  }

  // --- Drag: custom PointerEvents on the canvas only.
  let lastX = 0;
  let lastY = 0;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    group.rotation.y += (e.clientX - lastX) * DRAG_FACTOR;
    group.rotation.x = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, group.rotation.x + (e.clientY - lastY) * DRAG_FACTOR));
    lastX = e.clientX;
    lastY = e.clientY;
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    pauseAutoRotation();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // --- Keyboard rotation on the focusable container.
  container.addEventListener('keydown', (e) => {
    const step = 0.15;
    if (e.key === 'ArrowLeft') group.rotation.y -= step;
    else if (e.key === 'ArrowRight') group.rotation.y += step;
    else if (e.key === 'ArrowUp') group.rotation.x = Math.max(-TILT_LIMIT, group.rotation.x - 0.1);
    else if (e.key === 'ArrowDown') group.rotation.x = Math.min(TILT_LIMIT, group.rotation.x + 0.1);
    else return;
    e.preventDefault();
    pauseAutoRotation();
  });

  function onResize() {
    frameCamera();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  function tick() {
    const now = performance.now();
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;

    if (state === 'blooming') {
      const next = bloomProgressAt(now - startTime);
      if (next >= 1) {
        finishBloom(generation);
      } else {
        bloomT = next;
        applyAll(bloomT);
      }
    } else if (state === 'rotating' && !dragging && now >= resumeAt) {
      group.rotation.y += dt * ROTATION_SPEED;
    }
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  }
  rafId = requestAnimationFrame(tick);

  return {
    glyphCount: spec.glyphs.length,
    startBloom,
    getState: () => (dragging ? 'dragging' : state),
    getBloomT: () => bloomT,
    getRotation: () => ({ x: group.rotation.x, y: group.rotation.y }),
    dispose() {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    },
  };
}
