// DOM wiring only. Dynamic-imports scene.ts so a load / WebGL failure
// lands in the fallback instead of an unhandled rejection.
import type { RoseScene } from './scene.js';

declare global {
  interface Window {
    __rose3d?: Readonly<{
      getState: () => string;
      getBloomT: () => number;
      getRotation: () => { x: number; y: number };
      getZoom: () => number;
      setZoom: (factor: number) => void;
      particleCount: number;
      glyphCount: number;
      bloomMs: number;
    }>;
  }
}

function installErrorSeam(): void {
  window.__rose3d = Object.freeze({
    getState: () => 'error',
    getBloomT: () => 0,
    getRotation: () => ({ x: 0, y: 0 }),
    getZoom: () => 1,
    setZoom: () => undefined,
    particleCount: 0,
    glyphCount: 0,
    bloomMs: 0,
  });
}

async function init(): Promise<void> {
  const container = document.getElementById('scene-container');
  const status = document.getElementById('status');
  const button = document.getElementById('bloom-again') as HTMLButtonElement | null;
  const fallback = document.getElementById('fallback');
  if (!container || !button) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  button.disabled = true;

  let rose: RoseScene;
  try {
    const { createRoseScene } = await import('./scene.js');
    rose = createRoseScene(container, {
      reducedMotion,
      onBloomEnd: () => {
        button.disabled = false;
        // F4: don't leave "Blooming…" up after the bloom completes.
        if (status) {
          status.textContent = reducedMotion
            ? 'Rose in full bloom. Drag or use the arrow keys to turn it.'
            : 'In full bloom — slowly turning. Drag or use the arrow keys to turn it.';
        }
      },
    });
  } catch (err) {
    console.error('Failed to initialise the 3D rose:', err);
    if (fallback) fallback.hidden = false;
    button.disabled = true;
    installErrorSeam();
    return;
  }

  window.__rose3d = Object.freeze({
    getState: () => rose.getState(),
    getBloomT: () => rose.getBloomT(),
    getRotation: () => rose.getRotation(),
    getZoom: () => rose.getZoom(),
    setZoom: (factor: number) => rose.setZoom(factor),
    particleCount: rose.particleCount,
    glyphCount: rose.glyphCount,
    bloomMs: rose.bloomMs,
  });

  const zoomIn = document.getElementById('zoom-in') as HTMLButtonElement | null;
  const zoomOut = document.getElementById('zoom-out') as HTMLButtonElement | null;
  const zoomReset = document.getElementById('zoom-reset') as HTMLButtonElement | null;
  zoomIn?.addEventListener('click', () => rose.setZoom(rose.getZoom() * 1.35));
  zoomOut?.addEventListener('click', () => rose.setZoom(rose.getZoom() / 1.35));
  zoomReset?.addEventListener('click', () => rose.setZoom(1));

  if (status) {
    status.textContent = reducedMotion
      ? 'Rose in full bloom. Drag or use the arrow keys to turn it.'
      : 'Blooming… drag or use the arrow keys to turn the rose.';
  }
  if (reducedMotion) button.disabled = false;

  button.addEventListener('click', () => {
    const started = rose.startBloomAgain();
    if (started) {
      // In reduced-motion the replay jumps straight to open and onBloomEnd
      // already re-enabled the button; only disable for an animated bloom.
      if (!reducedMotion) button.disabled = true; // re-enabled by onBloomEnd
      if (status) status.textContent = reducedMotion ? 'Rose in full bloom.' : 'Blooming…';
    }
  });
}

void init();
