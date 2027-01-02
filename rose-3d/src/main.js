// DOM wiring only. Dynamic-imports the scene (and thereby Three.js)
// so a load/WebGL failure lands in the fallback message, not an
// unhandled rejection.
const container = document.getElementById('scene-container');
const button = document.getElementById('bloom-again');
const status = document.getElementById('status');
const fallback = document.getElementById('fallback');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function showFallback() {
  fallback.hidden = false;
  button.disabled = true;
  status.textContent = 'The 3D rose could not be loaded.';
  window.__rose3d = {
    getState: () => 'error',
    getBloomT: () => 0,
    getRotation: () => ({ x: 0, y: 0 }),
    glyphCount: 0,
  };
}

try {
  const { createRoseScene } = await import('./scene.js');
  const controller = createRoseScene(container, {
    reducedMotion,
    onBloomComplete() {
      button.disabled = false;
      status.textContent = 'Rose in full bloom';
    },
  });

  // Read-only verification seam for tests / reviewer assertions.
  window.__rose3d = Object.freeze({
    getState: () => controller.getState(),
    getBloomT: () => controller.getBloomT(),
    getRotation: () => controller.getRotation(),
    glyphCount: controller.glyphCount,
  });

  if (reducedMotion) {
    status.textContent = 'Rose in full bloom';
  } else {
    button.disabled = true;
    status.textContent = 'Blooming…';
  }

  button.addEventListener('click', () => {
    if (controller.getState() === 'blooming') return;
    button.disabled = true;
    status.textContent = 'Blooming…';
    controller.startBloom();
  });
} catch (err) {
  console.error('Failed to load 3D rose', err);
  showFallback();
}
