import { FRAMES, frameIndexAt } from './rose.js';
import { renderFrame } from './render.js';

const container = document.getElementById('rose');
const replayButton = document.getElementById('replay');
const status = document.getElementById('status');

let rafId = null;
let generation = 0;

function hold() {
  replayButton.disabled = false;
  status.textContent = 'Rose in full bloom';
}

function play() {
  if (rafId !== null) cancelAnimationFrame(rafId);
  generation += 1;
  const run = generation;
  replayButton.disabled = true;
  status.textContent = '';
  const start = performance.now();
  let lastIndex = -1;

  const tick = () => {
    if (run !== generation) return;
    const index = frameIndexAt(performance.now() - start);
    if (index !== lastIndex) {
      lastIndex = index;
      renderFrame(container, FRAMES[index]);
    }
    if (index === FRAMES.length - 1) {
      rafId = null;
      hold();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
}

replayButton.addEventListener('click', play);

if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  renderFrame(container, FRAMES[FRAMES.length - 1]);
  hold();
} else {
  play();
}
