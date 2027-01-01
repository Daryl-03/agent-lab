'use strict';
/* LUMEN — a tiny light platformer. Pure Canvas + WebAudio, zero assets. */

// ===== canvas & view ======================================================
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const VIEW_W = 960, VIEW_H = 540, TILE = 32;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const s = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = Math.floor(VIEW_W * s) + 'px';
  canvas.style.height = Math.floor(VIEW_H * s) + 'px';
  canvas.width = Math.max(1, Math.round(VIEW_W * s * dpr));
  canvas.height = Math.max(1, Math.round(VIEW_H * s * dpr));
}
window.addEventListener('resize', resize);
resize();

// ===== helpers ============================================================
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177 | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}
function aabb(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}
function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
// ===== input ===============================================================
const keys = new Set();
const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW']);
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyM', 'KeyR', 'KeyQ', 'Enter', 'Escape',
  'ShiftLeft', 'ShiftRight']);
let jumpBufT = 0, jumpHeld = false, dashBufT = 0;

window.addEventListener('keydown', e => {
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  Sound.ensure();
  if (e.repeat) return;
  keys.add(e.code);
  if (JUMP_KEYS.has(e.code)) { jumpBufT = 0.14; jumpHeld = true; }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') dashBufT = DASH_BUF;
  if (e.code === 'KeyM') { Sound.toggleMute(); syncMuteBtn(); Sound.sfx('click'); return; }
  onPress(e.code);
});
window.addEventListener('keyup', e => {
  keys.delete(e.code);
  if (JUMP_KEYS.has(e.code)) {
    jumpHeld = false;
    if (P.vy < -180) P.vy = -180; // variable jump height
  }
});
window.addEventListener('blur', () => { keys.clear(); jumpHeld = false; dashBufT = 0; });

const sndBtn = document.getElementById('sndBtn');
function syncMuteBtn() { sndBtn.textContent = Sound.isMuted() ? '🔇' : '🔊'; }
sndBtn.addEventListener('click', () => { Sound.ensure(); Sound.toggleMute(); syncMuteBtn(); });
syncMuteBtn();

// ===== game state ==========================================================
const ST = { MENU: 0, INTRO: 1, PLAY: 2, PAUSE: 3, DYING: 4, OVER: 5, CLEAR: 6, WIN: 7 };
let state = ST.MENU, stateT = 0, tick = 0;
let lvlIdx = 0, def = null, theme = null, grid = [], gw = 0, gh = 0;
let gems = [], hearts = [], enemies = [], movers = [], checkpoints = [], vents = [], bounces = [];
let portal = null, startPt = null;
let gemsTotal = 0, gemsGot = 0, score = 0, scoreAtLevelStart = 0;
let hp = 3, maxHp = 3, deaths = 0, levelTime = 0, runTime = 0;
let respawnPt = null;
let cam = { x: 0, y: 0 }, shakeT = 0, shakeMag = 0, flashT = 0, hitstopT = 0;
let lockedMsgT = 0;
const parts = [], floaters = [], ambient = [];

const P = {
  x: 0, y: 0, w: 20, h: 26, vx: 0, vy: 0, face: 1,
  grounded: false, coyote: 0, jumps: 0, iframes: 0, dead: false,
  runT: 0, squash: 1, blink: 0, blinkT: 2, rider: null, scarf: [],
  dashT: 0, dashDir: 1, dashCharges: 1,
};
const dashTrail = [];

// physics constants
const GRAV = 1500, MAXFALL = 900, RUN = 262, ACC_G = 2100, ACC_A = 1450,
  FRIC = 2600, AIR_FRIC = 500, JUMP_V = 545, DJUMP_V = 500, COYOTE = 0.1,
  DASH_SPEED = 640, DASH_TIME = 0.15, DASH_BUF = 0.12;
// ===== state-driven key presses ===========================================
function onPress(code) {
  const confirm = code === 'Enter' || code === 'Space';
  switch (state) {
    case ST.MENU:
      if (confirm) { Sound.sfx('click'); startRun(); }
      break;
    case ST.INTRO:
      if (confirm) { state = ST.PLAY; stateT = 0; }
      break;
    case ST.PLAY:
      if (code === 'KeyP' || code === 'Escape') { state = ST.PAUSE; Sound.sfx('click'); }
      else if (code === 'KeyR') restartLevel();
      break;
    case ST.PAUSE:
      if (code === 'KeyP' || code === 'Escape' || confirm) { state = ST.PLAY; Sound.sfx('click'); }
      else if (code === 'KeyR') restartLevel();
      else if (code === 'KeyQ') toMenu();
      break;
    case ST.OVER:
      if (confirm) { Sound.sfx('click'); score = scoreAtLevelStart; loadLevel(lvlIdx); }
      else if (code === 'KeyQ') toMenu();
      break;
    case ST.WIN:
      if (confirm || code === 'KeyQ') { Sound.sfx('click'); toMenu(); }
      break;
  }
}

function startRun() {
  score = 0; deaths = 0; runTime = 0;
  loadLevel(0);
}
function toMenu() {
  state = ST.MENU; stateT = 0;
  Sound.startMusic('menu');
}
function restartLevel() {
  Sound.sfx('click');
  score = scoreAtLevelStart;
  loadLevel(lvlIdx);
}

// ===== level loading =======================================================
function tileCh(x, y) {
  if (x < 0 || x >= gw) return '#';       // side walls
  if (y < 0 || y >= gh) return '.';       // open sky / void below
  return grid[y][x];
}
const isSolid = (x, y) => tileCh(x, y) === '#';

function loadLevel(i) {
  lvlIdx = i; def = LEVELS[i]; theme = THEMES[def.theme];
  const w = Math.max(...def.rows.map(r => r.length)), h = def.rows.length;
  grid = []; gems = []; hearts = []; enemies = []; movers = [];
  checkpoints = []; vents = []; bounces = []; portal = null; startPt = null;
  for (let y = 0; y < h; y++) {
    grid[y] = [];
    const row = def.rows[y];
    for (let x = 0; x < w; x++) {
      let c = row[x] || '.';
      const px = x * TILE, py = y * TILE;
      if (c === 'P') { startPt = { x: px + 6, y: (y + 1) * TILE - 26 }; c = '.'; }
      else if (c === 'G') { portal = { x: (x + 0.5) * TILE, y: (y + 1) * TILE, t: 0 }; c = '.'; }
      else if (c === 'o') { gems.push({ x: px + 16, y: py + 16, got: false, t: rand(0, 6) }); c = '.'; }
      else if (c === '+') { hearts.push({ x: px + 16, y: py + 16, got: false, t: rand(0, 6) }); c = '.'; }
      else if (c === 'E') { enemies.push({ type: 'w', x: px + 3, y: (y + 1) * TILE - 20, w: 26, h: 20, dir: rand(0, 1) < 0.5 ? -1 : 1, speed: 52 + i * 8, alive: true, t: rand(0, 6) }); c = '.'; }
      else if (c === 'F') { enemies.push({ type: 'f', ax: px + 16, ay: py + 16, x: px + 16, y: py + 16, t: rand(0, 6), alive: true }); c = '.'; }
      else if (c === 'U') { enemies.push({ type: 'u', x: px + 16, y: (y + 1) * TILE - 12, r: 13, spin: rand(0, 6), alive: true }); c = '.'; }
      else if (c === 'B') { bounces.push({ x: px + 16, y: (y + 1) * TILE, squish: 0 }); c = '.'; }
      else if (c === 'C') { checkpoints.push({ x: px + 16, y: (y + 1) * TILE, lit: false, t: 0 }); c = '.'; }
      else if (c === 'T') { vents.push({ x: px + 16, y: (y + 1) * TILE, t: rand(0, 2.4) }); c = '.'; }
      grid[y][x] = (c === '#' || c === '=' || c === '^' || c === '~') ? c : '.';
    }
  }
  gw = w; gh = h;
  for (const m of def.movers) {
    movers.push({
      bx: m.tx * TILE, by: m.ty * TILE, x: m.tx * TILE, y: m.ty * TILE,
      w: 96, h: 14, axis: m.axis, amp: m.amp * TILE, speed: m.speed, phase: m.phase,
      t: rand(0, 6), dx: 0, dy: 0,
    });
  }
  gemsTotal = gems.length; gemsGot = 0;
  hp = maxHp; levelTime = 0; lockedMsgT = 0;
  scoreAtLevelStart = score;
  respawnPt = { x: startPt.x, y: startPt.y };
  parts.length = 0; floaters.length = 0; ambient.length = 0;
  placePlayer(respawnPt.x, respawnPt.y);
  cam.x = clamp(P.x - VIEW_W / 2, 0, Math.max(0, gw * TILE - VIEW_W));
  cam.y = clamp(P.y - VIEW_H / 2, 0, Math.max(0, gh * TILE - VIEW_H));
  state = ST.INTRO; stateT = 0;
  Sound.startMusic(def.music);
}

function placePlayer(x, y) {
  P.x = x; P.y = y; P.vx = 0; P.vy = 0; P.face = 1;
  P.grounded = false; P.coyote = 0; P.jumps = 0; P.iframes = 1;
  P.dead = false; P.rider = null; P.squash = 1;
  P.dashT = 0; P.dashCharges = 1; dashBufT = 0; dashTrail.length = 0;
  P.scarf = [];
  for (let k = 0; k < 6; k++) P.scarf.push({ x: x, y: y });
}
// ===== particles & floaters ================================================
function addPart(x, y, vx, vy, life, size, col, opt = {}) {
  if (parts.length > 700) parts.shift();
  parts.push({ x, y, vx, vy, life, maxLife: life, size, col, grav: opt.grav ?? 0, drag: opt.drag ?? 0, glow: !!opt.glow, shape: opt.shape || 'circle', rot: rand(0, 6), vr: opt.vr ?? 0 });
}
function burst(x, y, n, col, opt = {}) {
  for (let k = 0; k < n; k++) {
    const a = rand(0, Math.PI * 2), s = rand(opt.spdMin ?? 40, opt.spdMax ?? 190);
    addPart(x, y, Math.cos(a) * s, Math.sin(a) * s - (opt.up ?? 0), rand(opt.lMin ?? 0.3, opt.lMax ?? 0.8),
      rand(opt.sMin ?? 2, opt.sMax ?? 5), col, opt);
  }
}
function dust(x, y, n, col) {
  for (let k = 0; k < n; k++)
    addPart(x + rand(-8, 8), y, rand(-50, 50), rand(-60, -10), rand(0.25, 0.5), rand(2, 4.5), col, { grav: 60, drag: 2 });
}
function updateParts(dt) {
  for (let k = parts.length - 1; k >= 0; k--) {
    const p = parts[k];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(k, 1); continue; }
    p.vy += p.grav * dt;
    if (p.drag) { p.vx -= p.vx * p.drag * dt; p.vy -= p.vy * p.drag * dt; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.rot += p.vr * dt;
  }
}
function drawParts() {
  for (const p of parts) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.col;
    if (p.glow) { ctx.shadowColor = p.col; ctx.shadowBlur = 8; }
    const s = p.size * (0.5 + a * 0.5);
    if (p.shape === 'rect') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillRect(-s / 2, -s / 2, s, s); ctx.restore();
    } else {
      ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, 7); ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;
}
function addFloater(x, y, text, col = '#fff') {
  floaters.push({ x, y, text, col, t: 0 });
}
function updateFloaters(dt) {
  for (let k = floaters.length - 1; k >= 0; k--) {
    const f = floaters[k];
    f.t += dt; f.y -= 34 * dt;
    if (f.t > 1.1) floaters.splice(k, 1);
  }
}
function drawFloaters() {
  ctx.textAlign = 'center'; ctx.font = 'bold 15px "Segoe UI", sans-serif';
  for (const f of floaters) {
    ctx.globalAlpha = clamp(1.4 - f.t, 0, 1);
    ctx.fillStyle = '#0008'; ctx.fillText(f.text, f.x + 1, f.y + 1);
    ctx.fillStyle = f.col; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}
function shake(mag, t) { shakeMag = Math.max(shakeMag, mag); shakeT = Math.max(shakeT, t); }
// ===== player physics ======================================================
function playerRect() { return { x: P.x, y: P.y, w: P.w, h: P.h }; }

function updatePlayer(dt) {
  if (P.dead) return;
  // ride moving platform
  if (P.rider) {
    const m = P.rider;
    if (P.vy >= -1 && P.x + P.w > m.x - 4 && P.x < m.x + m.w + 4 && Math.abs(P.y + P.h - m.y) < 12) {
      P.x += m.dx; P.y += m.dy;
    } else P.rider = null;
  }
  // --- air dash ---
  dashBufT -= dt;
  if (P.dashT > 0 && jumpBufT > 0) P.dashT = 0; // jumping cancels a running dash
  if (P.dashT <= 0 && dashBufT > 0 && P.dashCharges > 0) {
    P.dashT = DASH_TIME; dashBufT = 0;
    P.dashDir = P.face;
    P.dashCharges--;
    P.vy = 0; P.rider = null; P.squash = 1.22;
    burst(P.x + P.w / 2, P.y + P.h / 2, 9, '#fff6d8', { glow: true, spdMin: 30, spdMax: 140, grav: 40 });
    shake(1.6, 0.09);
    Sound.sfx('dash');
  }
  const dashing = P.dashT > 0;
  if (dashing) {
    P.dashT -= dt;
    P.face = P.dashDir;
    dashTrail.push({ x: P.x, y: P.y, t: 0 });
    if (Math.random() < dt * 60)
      addPart(P.x + P.w / 2 - P.dashDir * 10, P.y + P.h / 2 + rand(-8, 8),
        -P.dashDir * rand(60, 140), rand(-20, 20), 0.25, rand(1.5, 3), '#fff6d8', { glow: true, drag: 2 });
  }
  // horizontal intent (velocity locked while dashing)
  if (dashing) {
    P.vx = P.dashDir * DASH_SPEED;
  } else {
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    const ax = (right ? 1 : 0) - (left ? 1 : 0);
    if (ax !== 0) {
      P.vx += ax * (P.grounded ? ACC_G : ACC_A) * dt;
      P.face = ax;
    } else {
      const f = (P.grounded ? FRIC : AIR_FRIC) * dt;
      if (Math.abs(P.vx) <= f) P.vx = 0; else P.vx -= Math.sign(P.vx) * f;
    }
    P.vx = clamp(P.vx, -RUN, RUN);
  }
  // gravity (suspended for the dash duration)
  P.vy = dashing ? 0 : Math.min(P.vy + GRAV * dt, MAXFALL);
  // jumping
  jumpBufT -= dt;
  P.coyote -= dt;
  if (jumpBufT > 0) {
    if (P.grounded || P.coyote > 0) {
      P.vy = -JUMP_V; P.jumps = 1; P.grounded = false; P.coyote = 0; jumpBufT = 0;
      P.rider = null; P.squash = 1.35;
      dust(P.x + P.w / 2, P.y + P.h, 6, '#ffffff88');
      Sound.sfx('jump');
    } else if (P.jumps < 2) {
      if (P.jumps === 0) P.jumps = 1;
      P.vy = -DJUMP_V; P.jumps = 2; jumpBufT = 0;
      P.squash = 1.3; P.rider = null;
      burst(P.x + P.w / 2, P.y + P.h, 10, '#ffe9a8', { glow: true, spdMin: 30, spdMax: 120, up: 40, grav: 200 });
      Sound.sfx('djump');
    }
  }
  const wasGrounded = P.grounded, fallSpeed = P.vy;
  // --- horizontal move & collide ---
  P.x += P.vx * dt;
  if (P.vx > 0) {
    const tx = Math.floor((P.x + P.w) / TILE);
    for (let ty = Math.floor(P.y / TILE); ty <= Math.floor((P.y + P.h - 1) / TILE); ty++)
      if (isSolid(tx, ty)) { P.x = tx * TILE - P.w - 0.01; P.vx = 0; break; }
  } else if (P.vx < 0) {
    const tx = Math.floor(P.x / TILE);
    for (let ty = Math.floor(P.y / TILE); ty <= Math.floor((P.y + P.h - 1) / TILE); ty++)
      if (isSolid(tx, ty)) { P.x = (tx + 1) * TILE + 0.01; P.vx = 0; break; }
  }
  // --- vertical move & collide ---
  const prevBottom = P.y + P.h;
  P.y += P.vy * dt;
  P.grounded = false;
  if (P.vy > 0) {
    const ty = Math.floor((P.y + P.h) / TILE);
    for (let tx = Math.floor(P.x / TILE); tx <= Math.floor((P.x + P.w - 1) / TILE); tx++) {
      const c = tileCh(tx, ty);
      if (c === '#' || (c === '=' && prevBottom <= ty * TILE + 7)) {
        P.y = ty * TILE - P.h; P.vy = 0; P.grounded = true; P.rider = null; break;
      }
    }
    // moving platforms (one-way from above)
    if (!P.grounded) {
      for (const m of movers) {
        if (P.x + P.w > m.x + 3 && P.x < m.x + m.w - 3 &&
          prevBottom <= m.y + 8 && P.y + P.h >= m.y) {
          P.y = m.y - P.h; P.vy = 0; P.grounded = true; P.rider = m; break;
        }
      }
    }
  } else if (P.vy < 0) {
    const ty = Math.floor(P.y / TILE);
    for (let tx = Math.floor(P.x / TILE); tx <= Math.floor((P.x + P.w - 1) / TILE); tx++)
      if (isSolid(tx, ty)) { P.y = (ty + 1) * TILE + 0.01; P.vy = 0; break; }
  }
  if (P.grounded) { P.coyote = COYOTE; P.jumps = 0; P.dashCharges = 1; }
  // landing feel
  if (P.grounded && !wasGrounded && fallSpeed > 330) {
    P.squash = 0.62;
    dust(P.x + P.w / 2, P.y + P.h, Math.min(10, fallSpeed / 90), '#ffffff77');
    Sound.sfx('land');
    if (fallSpeed > 700) shake(3, 0.12);
  }
  P.squash += (1 - P.squash) * Math.min(1, 12 * dt);
  if (P.iframes > 0) P.iframes -= dt;
  // animation timers
  P.runT += Math.abs(P.vx) * dt * 0.05;
  P.blinkT -= dt;
  if (P.blinkT <= 0) { P.blink = 0.13; P.blinkT = rand(1.8, 4.5); }
  if (P.blink > 0) P.blink -= dt;
  updateScarf(dt);
  for (let k = dashTrail.length - 1; k >= 0; k--) {
    const g = dashTrail[k]; g.t += dt;
    if (g.t > 0.26) dashTrail.splice(k, 1);
  }
  // run dust
  if (P.grounded && Math.abs(P.vx) > 150 && Math.random() < dt * 14)
    addPart(P.x + P.w / 2 - P.face * 8, P.y + P.h - 2, -P.face * rand(20, 60), rand(-30, -5), 0.3, rand(1.5, 3), '#ffffff55', { drag: 3 });
}

function updateScarf(dt) {
  const hx = P.x + P.w / 2 - P.face * 7, hy = P.y + 7;
  let px = hx, py = hy;
  for (const s of P.scarf) {
    s.x += (px - 4 * P.face - s.x) * Math.min(1, 16 * dt);
    s.y += (py + 2.4 - s.y) * Math.min(1, 16 * dt) + Math.sin(tick * 0.15 + s.x * 0.1) * 0.4;
    px = s.x; py = s.y;
  }
}
// ===== damage, death, respawn ==============================================
function hurtPlayer(srcX, killPlane = false) {
  if (P.iframes > 0 || P.dead || state !== ST.PLAY) return;
  P.dashT = 0; // a hit interrupts the dash
  hp--;
  flashT = 0.3; shake(6, 0.3);
  burst(P.x + P.w / 2, P.y + P.h / 2, 12, '#ff7b6b', { glow: true, spdMax: 220 });
  if (hp <= 0) { die(); return; }
  Sound.sfx('hurt');
  if (killPlane) {
    // hazard: respawn at checkpoint
    burst(P.x + P.w / 2, P.y + P.h / 2, 16, '#ffe9a8', { glow: true, spdMax: 260 });
    placePlayer(respawnPt.x, respawnPt.y);
    P.iframes = 1.3;
    cam.x = clamp(P.x - VIEW_W / 2, 0, Math.max(0, gw * TILE - VIEW_W));
    cam.y = clamp(P.y - VIEW_H / 2, 0, Math.max(0, gh * TILE - VIEW_H));
    burst(P.x + P.w / 2, P.y + P.h / 2, 16, '#ffe9a8', { glow: true, spdMax: 260 });
    Sound.sfx('djump');
  } else {
    const dir = Math.sign(P.x + P.w / 2 - srcX) || 1;
    P.vx = dir * 300; P.vy = -330; P.grounded = false; P.rider = null;
    P.iframes = 1.4;
  }
}

function die() {
  P.dead = true; state = ST.DYING; stateT = 0; deaths++;
  Sound.stopMusic(); Sound.sfx('die');
  burst(P.x + P.w / 2, P.y + P.h / 2, 34, '#ffe9a8', { glow: true, spdMax: 330, grav: 300, lMax: 1.1 });
  burst(P.x + P.w / 2, P.y + P.h / 2, 18, '#ff9d6b', { glow: true, spdMax: 240, grav: 200 });
  shake(9, 0.5);
}

function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.alive) continue;
    e.t += dt;
    if (e.type === 'w') {
      e.x += e.dir * e.speed * dt;
      const frontX = e.dir > 0 ? e.x + e.w + 2 : e.x - 2;
      const ftx = Math.floor(frontX / TILE);
      const bodyTy = Math.floor((e.y + e.h - 6) / TILE);
      const belowTy = Math.floor((e.y + e.h + 4) / TILE);
      if (isSolid(ftx, bodyTy) || !isSolid(ftx, belowTy) || e.x < 0 || e.x + e.w > gw * TILE)
        e.dir *= -1;
      e.x = clamp(e.x, 0, gw * TILE - e.w);
    } else if (e.type === 'f') {
      e.x = e.ax + Math.cos(e.t * 0.9) * 26;
      e.y = e.ay + Math.sin(e.t * 1.8) * 34;
      if (Math.random() < dt * 6)
        addPart(e.x + rand(-6, 6), e.y + rand(-4, 8), rand(-12, 12), rand(6, 26), 0.5, rand(1.5, 3),
          theme.dark ? '#c89bff' : '#ffd9a0', { glow: true });
    } else if (e.type === 'u') {
      e.spin += dt * 1.6;
    }
    // vs player
    if (P.dead || state !== ST.PLAY) continue;
    let r;
    if (e.type === 'w') r = { x: e.x, y: e.y, w: e.w, h: e.h };
    else if (e.type === 'f') r = { x: e.x - 12, y: e.y - 12, w: 24, h: 24 };
    else r = { x: e.x - 11, y: e.y - 11, w: 22, h: 22 };
    if (!aabb(P.x, P.y, P.w, P.h, r.x, r.y, r.w, r.h)) continue;
    const stompable = e.type !== 'u';
    if (stompable && P.vy > 60 && P.y + P.h - r.y < 18) {
      e.alive = false;
      score += 50;
      addFloater(e.x + r.w / 2, r.y - 6, '+50', '#ffe9a8');
      burst(e.x + r.w / 2, r.y + r.h / 2, 14, e.type === 'w' ? '#7ed086' : '#c89bff', { spdMax: 200, grav: 250 });
      P.vy = jumpHeld ? -560 : -390;
      P.jumps = 1; P.rider = null;
      hitstopT = 0.05; shake(3.5, 0.18);
      Sound.sfx('stomp');
    } else {
      hurtPlayer(e.type === 'w' ? e.x + e.w / 2 : e.x);
    }
  }
}

function ventPhase(v) { // 0..1 cycle; flame active when > 0.62, warning > 0.5
  return (v.t % 2.4) / 2.4;
}
function updateVents(dt) {
  for (const v of vents) {
    v.t += dt;
    const ph = ventPhase(v);
    if (ph > 0.62 && ph < 0.95) {
      if (Math.random() < dt * 40)
        addPart(v.x + rand(-9, 9), v.y - rand(4, 60), rand(-14, 14), rand(-120, -50), rand(0.2, 0.5), rand(2, 4),
          Math.random() < 0.5 ? '#ff8c42' : '#ffd166', { glow: true });
      if (state === ST.PLAY && !P.dead && P.iframes <= 0 &&
        aabb(P.x, P.y, P.w, P.h, v.x - 12, v.y - 74, 24, 74))
        hurtPlayer(v.x, true);
    } else if (ph > 0.5 && ph < 0.62 && Math.random() < dt * 12) {
      addPart(v.x + rand(-6, 6), v.y - 3, rand(-8, 8), rand(-40, -14), 0.35, rand(1.5, 2.5), '#ff8c4288', { glow: true });
    }
  }
}

function updateMovers(dt) {
  for (const m of movers) {
    m.t += dt;
    const off = Math.sin(m.t * m.speed * 2 + m.phase) * m.amp;
    const nx = m.axis === 'x' ? m.bx + off : m.bx;
    const ny = m.axis === 'y' ? m.by + off : m.by;
    m.dx = nx - m.x; m.dy = ny - m.y;
    m.x = nx; m.y = ny;
  }
}
// ===== world interactions ===================================================
let gemStreak = 0, gemStreakT = 0;

function updateWorld(dt) {
  // gems
  for (const g of gems) {
    if (g.got) continue;
    g.t += dt;
    if (aabb(P.x, P.y, P.w, P.h, g.x - 11, g.y - 11, 22, 22)) {
      g.got = true; gemsGot++; score += 100;
      gemStreakT = 2; gemStreak++;
      addFloater(g.x, g.y - 10, '+100', '#aef4ff');
      burst(g.x, g.y, 12, '#8fe8ff', { glow: true, spdMax: 160, grav: 120 });
      Sound.sfx('gem', gemStreak - 1);
      if (gemsGot === gemsTotal) {
        addFloater(P.x + P.w / 2, P.y - 18, 'the portal wakes!', '#ffe9a8');
        if (portal) burst(portal.x, portal.y - 30, 20, '#ffe9a8', { glow: true, spdMax: 200 });
      }
    }
  }
  if (gemStreakT > 0) { gemStreakT -= dt; if (gemStreakT <= 0) gemStreak = 0; }
  // hearts
  for (const hrt of hearts) {
    if (hrt.got) continue;
    hrt.t += dt;
    if (aabb(P.x, P.y, P.w, P.h, hrt.x - 11, hrt.y - 10, 22, 20)) {
      hrt.got = true;
      if (hp < maxHp) hp++;
      addFloater(hrt.x, hrt.y - 10, hp < maxHp ? '+1 ♥' : 'fully lit!', '#ff9db0');
      burst(hrt.x, hrt.y, 14, '#ff9db0', { glow: true, spdMax: 170, grav: 100 });
      Sound.sfx('heart');
    }
  }
  // checkpoints
  for (const c of checkpoints) {
    c.t += dt;
    if (!c.lit && aabb(P.x, P.y, P.w, P.h, c.x - 15, c.y - 44, 30, 44)) {
      c.lit = true;
      respawnPt = { x: c.x - P.w / 2, y: c.y - P.h };
      addFloater(c.x, c.y - 50, 'checkpoint', '#ffe9a8');
      burst(c.x, c.y - 24, 16, '#ffe9a8', { glow: true, spdMax: 180, grav: 80 });
      Sound.sfx('check');
    }
  }
  // bounce pads
  for (const b of bounces) {
    b.squish = Math.max(0, b.squish - dt * 4);
    if (P.vy >= -30 && Math.abs(P.x + P.w / 2 - b.x) < 22 &&
      P.y + P.h > b.y - 16 && P.y + P.h < b.y + 14) {
      P.vy = -830; P.jumps = 1; P.grounded = false; P.rider = null; P.squash = 1.4;
      b.squish = 1;
      burst(b.x, b.y - 6, 12, '#ff9d6b', { spdMax: 160, grav: 200, up: 60 });
      Sound.sfx('bounce');
    }
  }
  // tile hazards: spikes & liquid
  if (!P.dead && P.iframes <= 0) {
    const x0 = Math.floor(P.x / TILE), x1 = Math.floor((P.x + P.w - 1) / TILE);
    const y0 = Math.floor(P.y / TILE), y1 = Math.floor((P.y + P.h - 1) / TILE);
    outer:
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const c = tileCh(tx, ty);
        if (c === '^' && aabb(P.x, P.y, P.w, P.h, tx * TILE + 3, ty * TILE + 12, 26, 20)) {
          hurtPlayer(P.x + P.w / 2, true); break outer;
        }
        if (c === '~' && P.y + P.h > ty * TILE + 10) {
          hurtPlayer(P.x + P.w / 2, true); break outer;
        }
      }
    }
  }
  // void
  if (!P.dead && P.y > gh * TILE + 50) hurtPlayer(P.x, true);
  // portal
  if (portal) {
    portal.t += dt;
    const open = gemsGot >= gemsTotal;
    if (open && Math.random() < dt * 20)
      addPart(portal.x + rand(-20, 20), portal.y - rand(4, 60), rand(-10, 10), rand(-30, -8), rand(0.4, 0.9), rand(1.5, 3.5), '#ffe9a8', { glow: true });
    if (aabb(P.x, P.y, P.w, P.h, portal.x - 22, portal.y - 62, 44, 62)) {
      if (open) levelClear();
      else if (lockedMsgT <= 0) {
        lockedMsgT = 2.2;
        addFloater(portal.x, portal.y - 70, `the portal needs all shards (${gemsGot}/${gemsTotal})`, '#cfd8ff');
        Sound.sfx('locked');
      }
    }
  }
  lockedMsgT -= dt;
  // ambient particles
  spawnAmbient(dt);
}

function spawnAmbient(dt) {
  const rate = theme.ambient === 'ember' ? 14 : theme.ambient === 'firefly' ? 5 : 7;
  if (Math.random() < dt * rate && ambient.length < 90) {
    const x = cam.x + rand(-40, VIEW_W + 40), y = cam.y + rand(-20, VIEW_H + 20);
    if (theme.ambient === 'pollen')
      ambient.push({ x, y, vx: rand(-14, 14), vy: rand(-8, 16), life: rand(2, 5), maxLife: 5, s: rand(1, 2.6), c: 'rgba(255,255,220,0.7)', w: rand(0, 6) });
    else if (theme.ambient === 'firefly')
      ambient.push({ x, y, vx: rand(-20, 20), vy: rand(-20, 20), life: rand(2, 6), maxLife: 6, s: rand(1.2, 2.4), c: Math.random() < 0.5 ? '#9a6cff' : '#ff6ec7', w: rand(0, 6), glow: true });
    else
      ambient.push({ x: cam.x + rand(0, VIEW_W), y: cam.y + VIEW_H + 10, vx: rand(-12, 12), vy: rand(-70, -30), life: rand(1.5, 4), maxLife: 4, s: rand(1.2, 3), c: Math.random() < 0.6 ? '#ff8c42' : '#ffd166', w: rand(0, 6), glow: true });
  }
  for (let k = ambient.length - 1; k >= 0; k--) {
    const a = ambient[k];
    a.life -= dt; a.w += dt * 3;
    a.x += (a.vx + Math.sin(a.w) * 8) * dt; a.y += a.vy * dt;
    if (a.life <= 0) ambient.splice(k, 1);
  }
}
// ===== level clear & camera ================================================
function levelClear() {
  state = ST.CLEAR; stateT = 0;
  score += 1000;
  Sound.stopMusic(); Sound.sfx('portal');
  addFloater(portal.x, portal.y - 80, '+1000', '#ffe9a8');
  burst(portal.x, portal.y - 30, 40, '#ffe9a8', { glow: true, spdMax: 300, grav: 150 });
  burst(portal.x, portal.y - 30, 20, '#8fe8ff', { glow: true, spdMax: 220 });
  shake(5, 0.35);
}

function updateCamera(dt) {
  const tx = clamp(P.x + P.w / 2 - VIEW_W / 2, 0, Math.max(0, gw * TILE - VIEW_W));
  const ty = clamp(P.y + P.h / 2 - VIEW_H / 2 + 26, 0, Math.max(0, gh * TILE - VIEW_H));
  const k = Math.min(1, 6 * dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
}

// ===== update ===============================================================
function update(dt) {
  tick++;
  stateT += dt;
  if (flashT > 0) flashT -= dt;
  if (shakeT > 0) { shakeT -= dt; if (shakeT <= 0) shakeMag = 0; }
  switch (state) {
    case ST.MENU:
      break;
    case ST.INTRO:
      updateMovers(dt); spawnAmbient(dt); updateParts(dt); updateFloaters(dt);
      if (stateT > 2.4) { state = ST.PLAY; stateT = 0; }
      break;
    case ST.PLAY:
      levelTime += dt; runTime += dt;
      updatePlayer(dt); updateEnemies(dt); updateVents(dt); updateMovers(dt);
      updateWorld(dt); updateParts(dt); updateFloaters(dt); updateCamera(dt);
      break;
    case ST.PAUSE:
      break;
    case ST.DYING:
      updateParts(dt); updateFloaters(dt);
      if (stateT > 1.4) { state = ST.OVER; stateT = 0; }
      break;
    case ST.OVER:
      updateParts(dt);
      break;
    case ST.CLEAR:
      updateMovers(dt); updateParts(dt); updateFloaters(dt);
      if (stateT > 1.8) {
        if (lvlIdx + 1 < LEVELS.length) loadLevel(lvlIdx + 1);
        else { state = ST.WIN; stateT = 0; Sound.startMusic('win'); }
      }
      break;
    case ST.WIN:
      updateParts(dt);
      if (portal && Math.random() < dt * 6)
        burst(portal.x + rand(-70, 70), portal.y - rand(10, 90), 5,
          ['#ffe9a8', '#ff9d6b', '#8fe8ff'][randi(0, 2)], { glow: true, spdMax: 170, grav: 110 });
      break;
  }
}
// ===== background ===========================================================
function drawBackground(th) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, th.skyTop); g.addColorStop(1, th.skyBot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (th.sun) {
    const sx = th.sun.x * VIEW_W - cam.x * 0.03, sy = th.sun.y * VIEW_H - cam.y * 0.03;
    const rg = ctx.createRadialGradient(sx, sy, 4, sx, sy, th.sun.r * 3.2);
    rg.addColorStop(0, th.sun.glow); rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg; ctx.fillRect(sx - th.sun.r * 3.2, sy - th.sun.r * 3.2, th.sun.r * 6.4, th.sun.r * 6.4);
    ctx.fillStyle = th.sun.col;
    ctx.beginPath(); ctx.arc(sx, sy, th.sun.r, 0, 7); ctx.fill();
  }
  drawHills(th.hillFar, 0.18, VIEW_H * 0.68, 64, 1.7);
  drawClouds(th);
  drawHills(th.hillNear, 0.38, VIEW_H * 0.82, 46, 4.2);
  if (def && def.theme === 'cave') drawStalactites(th);
}

function drawHills(col, par, baseY, amp, seed) {
  const off = cam.x * par, voff = cam.y * par * 0.25;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(-4, VIEW_H + 4);
  for (let sx = -4; sx <= VIEW_W + 8; sx += 10) {
    const wx = sx + off;
    const y = baseY - voff + Math.sin(wx * 0.006 + seed) * amp + Math.sin(wx * 0.017 + seed * 2.3) * amp * 0.45;
    ctx.lineTo(sx, y);
  }
  ctx.lineTo(VIEW_W + 4, VIEW_H + 4);
  ctx.closePath(); ctx.fill();
}

function drawClouds(th) {
  ctx.fillStyle = th.cloud;
  const t = tick / 60;
  for (let i = 0; i < 6; i++) {
    const m = VIEW_W + 260;
    let cx = ((i * 197 + t * (7 + i * 2.4) - cam.x * 0.1) % m + m) % m - 130;
    const cy = 36 + ((i * 83) % 150) - cam.y * 0.06;
    const s = 0.7 + (i % 3) * 0.3;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 46 * s, 15 * s, 0, 0, 7);
    ctx.ellipse(cx + 30 * s, cy + 5 * s, 30 * s, 11 * s, 0, 0, 7);
    ctx.ellipse(cx - 32 * s, cy + 6 * s, 26 * s, 10 * s, 0, 0, 7);
    ctx.fill();
  }
}

function drawStalactites(th) {
  ctx.fillStyle = th.tileBody;
  ctx.globalAlpha = 0.85;
  const off = cam.x * 0.3, yTop = -cam.y - 4;
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const m = VIEW_W + 200;
    let x = ((i * 149 - off) % m + m) % m - 100;
    const w = 14 + (i * 37) % 22, h = 40 + (i * 53) % 90;
    ctx.moveTo(x, yTop); ctx.lineTo(x + w, yTop); ctx.lineTo(x + w / 2, yTop + h);
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}
// ===== tiles ===============================================================
function drawTiles(th) {
  const x0 = Math.max(0, Math.floor(cam.x / TILE) - 1), x1 = Math.min(gw - 1, Math.ceil((cam.x + VIEW_W) / TILE));
  const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1), y1 = Math.min(gh - 1, Math.ceil((cam.y + VIEW_H) / TILE));
  const t = tick / 60;
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const c = grid[ty][tx];
      if (c === '.') continue;
      const px = tx * TILE, py = ty * TILE;
      if (c === '#') {
        const openTop = tileCh(tx, ty - 1) !== '#';
        ctx.fillStyle = openTop ? th.tileBody : (tileCh(tx, ty - 2) === '#' ? th.deep : th.tileBody);
        ctx.fillRect(px, py, TILE + 1, TILE + 1); // +1 hides AA seams at fractional scale
        if (openTop) {
          ctx.fillStyle = th.tileTop;
          ctx.fillRect(px, py, TILE + 1, 9);
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.fillRect(px, py, TILE + 1, 3);
        }
        const h = hash2(tx, ty);
        if (h > 0.45) {
          ctx.fillStyle = th.speck;
          const sx = px + 5 + h * 20, sy = py + 13 + hash2(tx + 7, ty) * 14;
          ctx.fillRect(sx, sy, 3, 3);
          if (h > 0.8) ctx.fillRect(px + 22 - h * 10, py + 22, 2, 2);
        }
      } else if (c === '=') {
        ctx.fillStyle = th.plat;
        roundRect(ctx, px + 1, py + 2, TILE - 2, 10, 4); ctx.fill();
        ctx.fillStyle = th.platTop;
        ctx.fillRect(px + 3, py + 2, TILE - 6, 3);
      } else if (c === '^') {
        ctx.fillStyle = th.spike;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const bx = px + k * (TILE / 3);
          ctx.moveTo(bx + 1, py + TILE);
          ctx.lineTo(bx + TILE / 6, py + 8);
          ctx.lineTo(bx + TILE / 3 - 1, py + TILE);
        }
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(px, py + TILE - 3, TILE, 3);
      } else if (c === '~') {
        const surface = tileCh(tx, ty - 1) !== '~';
        const wob = surface ? Math.sin(t * 2.4 + tx * 0.9) * 2.5 : 0;
        const top = surface ? py + 7 + wob : py;
        ctx.fillStyle = th.liquid;
        ctx.globalAlpha = 0.88;
        ctx.fillRect(px, top, TILE + 1, py + TILE - top + 1);
        ctx.globalAlpha = 1;
        if (surface) {
          ctx.fillStyle = th.liquidGlow;
          ctx.fillRect(px, top, TILE + 1, 4);
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.fillRect(px + 4 + wob * 2, top, 7, 2);
        }
      }
    }
  }
}

function drawHints() {
  if (!def || !def.hints) return;
  ctx.textAlign = 'left';
  ctx.font = '600 13px "Segoe UI", sans-serif';
  for (const h of def.hints) {
    const hx = h.tx * TILE, hy = h.ty * TILE;
    if (hx < cam.x - 300 || hx > cam.x + VIEW_W + 60) continue;
    const a = 0.55 + 0.25 * Math.sin(tick * 0.05 + h.tx);
    ctx.fillStyle = `rgba(10,10,20,${a * 0.55})`;
    const w = ctx.measureText(h.text).width;
    roundRect(ctx, hx - 6, hy - 15, w + 12, 21, 6); ctx.fill();
    ctx.fillStyle = `rgba(255,252,240,${a + 0.25})`;
    ctx.fillText(h.text, hx, hy);
  }
}
// ===== entities rendering ===================================================
function drawCheckpoints() {
  for (const c of checkpoints) {
    ctx.fillStyle = '#4a4560';
    ctx.fillRect(c.x - 2.5, c.y - 40, 5, 40);
    ctx.beginPath(); ctx.arc(c.x, c.y - 44, 7, 0, 7);
    if (c.lit) {
      const g = ctx.createRadialGradient(c.x, c.y - 44, 1, c.x, c.y - 44, 16);
      g.addColorStop(0, 'rgba(255,220,140,0.9)'); g.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(c.x, c.y - 44, 16, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(c.x, c.y - 44 - Math.sin(c.t * 5) * 1.5, 5.5, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = '#6b6584'; ctx.fill();
    }
  }
}

function drawBounces() {
  for (const b of bounces) {
    const squish = b.squish;
    const capH = 13 * (1 - squish * 0.55), capY = b.y - 10 - capH + squish * 6;
    ctx.fillStyle = '#e8d8c8';
    ctx.fillRect(b.x - 4, b.y - 12, 8, 12);
    ctx.fillStyle = '#ff8c5a';
    ctx.beginPath(); ctx.ellipse(b.x, capY + capH / 2, 17, capH / 2 + 3, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(b.x - 6, capY + 3, 2.4, 0, 7); ctx.arc(b.x + 5, capY + 5, 1.8, 0, 7); ctx.fill();
  }
}

function drawVents(th) {
  for (const v of vents) {
    const ph = ventPhase(v);
    ctx.fillStyle = '#3c3044';
    ctx.beginPath();
    ctx.moveTo(v.x - 11, v.y); ctx.lineTo(v.x + 11, v.y);
    ctx.lineTo(v.x + 7, v.y - 9); ctx.lineTo(v.x - 7, v.y - 9);
    ctx.closePath(); ctx.fill();
    if (ph > 0.5 && ph <= 0.62) { // warning glow
      ctx.fillStyle = `rgba(255,140,66,${0.3 + 0.3 * Math.sin(tick * 0.6)})`;
      ctx.beginPath(); ctx.arc(v.x, v.y - 10, 4, 0, 7); ctx.fill();
    }
    if (ph > 0.62 && ph < 0.95) {
      const ramp = Math.min(1, (ph - 0.62) / 0.07);
      const flick = 0.86 + 0.14 * Math.sin(tick * 0.55 + v.x * 0.3);
      const h = 74 * ramp * flick;
      const g = ctx.createLinearGradient(0, v.y, 0, v.y - h);
      g.addColorStop(0, 'rgba(255,95,36,0.95)');
      g.addColorStop(0.55, 'rgba(255,209,102,0.8)');
      g.addColorStop(1, 'rgba(255,209,102,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(v.x - 10, v.y - 6);
      ctx.quadraticCurveTo(v.x - 4 + Math.sin(tick * 0.4) * 3, v.y - h * 0.6, v.x, v.y - h);
      ctx.quadraticCurveTo(v.x + 4 + Math.sin(tick * 0.47) * 3, v.y - h * 0.6, v.x + 10, v.y - 6);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawMovers(th) {
  for (const m of movers) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    roundRect(ctx, m.x + 3, m.y + 4, m.w, m.h, 6); ctx.fill();
    ctx.fillStyle = th.plat;
    roundRect(ctx, m.x, m.y, m.w, m.h, 6); ctx.fill();
    ctx.fillStyle = th.platTop;
    ctx.fillRect(m.x + 4, m.y + 1, m.w - 8, 3);
    ctx.fillStyle = `rgba(160,120,255,${0.4 + 0.25 * Math.sin(tick * 0.08 + m.bx)})`;
    ctx.fillRect(m.x + m.w / 2 - 8, m.y + m.h - 4, 16, 2.5);
  }
}

function drawPortal() {
  if (!portal) return;
  const open = gemsGot >= gemsTotal;
  const px = portal.x, py = portal.y - 30;
  const t = tick / 60;
  ctx.save();
  ctx.translate(px, py);
  // stone ring
  ctx.strokeStyle = '#7d7894'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.ellipse(0, 0, 21, 29, 0, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#59546e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 0, 25, 33, 0, 0, 7); ctx.stroke();
  // inner swirl
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
  if (open) {
    g.addColorStop(0, 'rgba(255,246,214,0.98)');
    g.addColorStop(0.6, 'rgba(255,209,102,0.75)');
    g.addColorStop(1, 'rgba(255,157,90,0.15)');
  } else {
    g.addColorStop(0, 'rgba(120,110,170,0.5)');
    g.addColorStop(1, 'rgba(60,50,100,0.12)');
  }
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, 18, 26, 0, 0, 7); ctx.fill();
  if (open) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const a = t * 1.6 + k * 2.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6 + k * 4, 10 + k * 5, a * 0.3, a, a + 2.2);
      ctx.stroke();
    }
  }
  ctx.restore();
  // base glow
  ctx.fillStyle = open ? 'rgba(255,220,140,0.35)' : 'rgba(130,120,180,0.2)';
  ctx.beginPath(); ctx.ellipse(px, portal.y + 2, 26, 6, 0, 0, 7); ctx.fill();
}

function drawPickups() {
  const t = tick / 60;
  for (const g of gems) {
    if (g.got) continue;
    const bob = Math.sin(t * 3 + g.t * 4) * 3;
    const sx = Math.abs(Math.sin(t * 2.2 + g.t * 3)) * 0.7 + 0.3;
    ctx.save();
    ctx.translate(g.x, g.y + bob);
    ctx.shadowColor = '#8fe8ff'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#aef4ff';
    ctx.beginPath();
    ctx.moveTo(0, -9 * sx); ctx.lineTo(7 * sx, 0); ctx.lineTo(0, 9 * sx); ctx.lineTo(-7 * sx, 0);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(-1.2 * sx, -4 * sx, 2.4 * sx, 4 * sx);
    ctx.restore();
  }
  for (const h of hearts) {
    if (h.got) continue;
    const bob = Math.sin(t * 2.6 + h.t * 4) * 2.5;
    drawHeart(h.x, h.y + bob, 8, '#ff9db0', '#ff6b8d');
  }
}

function drawHeart(x, y, s, fill, edge) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.35);
  ctx.bezierCurveTo(-s, -s * 0.45, -s * 0.5, -s * 1.1, 0, -s * 0.4);
  ctx.bezierCurveTo(s * 0.5, -s * 1.1, s, -s * 0.45, 0, s * 0.35);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
}

function drawEnemies() {
  const t = tick / 60;
  for (const e of enemies) {
    if (!e.alive) continue;
    if (e.type === 'w') {
      const sq = 1 + Math.sin(e.t * 7) * 0.08;
      const bw = e.w / sq, bh = e.h * sq;
      const bx = e.x + (e.w - bw) / 2, by = e.y + (e.h - bh);
      ctx.fillStyle = '#57a860';
      ctx.beginPath();
      ctx.moveTo(bx, by + bh);
      ctx.quadraticCurveTo(bx, by - 2, bx + bw / 2, by - 2);
      ctx.quadraticCurveTo(bx + bw, by - 2, bx + bw, by + bh);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7ed086';
      ctx.beginPath();
      ctx.ellipse(bx + bw / 2, by + bh * 0.42, bw * 0.36, bh * 0.34, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#1e3322';
      const ex = bx + bw / 2 + e.dir * 5;
      ctx.fillRect(ex - 4, by + 5, 2.6, 4); ctx.fillRect(ex + 2, by + 5, 2.6, 4);
    } else if (e.type === 'f') {
      const flap = Math.sin(e.t * 11) * 0.9;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.fillStyle = '#8a5fd0';
      ctx.beginPath();
      ctx.moveTo(-3, 0);
      ctx.quadraticCurveTo(-14, -6 - flap * 7, -19, 1 - flap * 4);
      ctx.quadraticCurveTo(-11, 3, -3, 4);
      ctx.moveTo(3, 0);
      ctx.quadraticCurveTo(14, -6 - flap * 7, 19, 1 - flap * 4);
      ctx.quadraticCurveTo(11, 3, 3, 4);
      ctx.fill();
      ctx.fillStyle = '#b08ae8';
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill();
      ctx.fillStyle = '#2a1b45';
      ctx.fillRect(-3.4, -2, 2.4, 3.4); ctx.fillRect(1, -2, 2.4, 3.4);
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.spin);
      ctx.fillStyle = '#4c4668';
      ctx.beginPath();
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
        ctx.lineTo(Math.cos(a + 0.18) * 14, Math.sin(a + 0.18) * 14);
        ctx.lineTo(Math.cos(a + 0.36) * 6, Math.sin(a + 0.36) * 6);
      }
      ctx.fill();
      ctx.fillStyle = '#6b6390';
      ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#2b2740';
      ctx.beginPath(); ctx.arc(-2.6, -1.5, 1.6, 0, 7); ctx.arc(2.6, -1.5, 1.6, 0, 7); ctx.fill();
      ctx.restore();
    }
  }
}
// ===== player rendering =====================================================
function drawDashTrail() {
  for (const g of dashTrail) {
    const a = clamp(1 - g.t / 0.26, 0, 1);
    ctx.globalAlpha = a * a * 0.32;
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.ellipse(g.x + P.w / 2, g.y + P.h / 2, P.w / 2 + 3, P.h / 2 + 2, 0, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlayer() {
  if (P.dead || state === ST.CLEAR || state === ST.OVER || state === ST.DYING || state === ST.WIN) return;
  if (P.iframes > 0 && Math.floor(tick / 4) % 2 === 0 && state === ST.PLAY) ctx.globalAlpha = 0.35;
  const cx = P.x + P.w / 2, cy = P.y + P.h / 2;
  // scarf (behind body)
  if (P.scarf.length) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,209,102,0.45)'; ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx - P.face * 6, P.y + 8);
    for (const s of P.scarf) ctx.lineTo(s.x, s.y);
    ctx.stroke();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - P.face * 6, P.y + 8);
    for (const s of P.scarf) ctx.lineTo(s.x, s.y);
    ctx.stroke();
  }
  // glow
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 30);
  g.addColorStop(0, 'rgba(255,244,200,0.5)'); g.addColorStop(1, 'rgba(255,244,200,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, 30, 0, 7); ctx.fill();
  // body with squash & stretch
  const sy = P.squash, sx = 2 - P.squash;
  const bw = (P.w / 2 + 3) * sx, bh = (P.h / 2 + 2) * sy;
  const by = P.y + P.h - bh; // feet planted
  ctx.fillStyle = '#fff8e8';
  ctx.beginPath(); ctx.ellipse(cx, by + bh, bw, bh, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,214,140,0.5)';
  ctx.beginPath(); ctx.ellipse(cx, by + bh * 1.45, bw * 0.8, bh * 0.45, 0, 0, 7); ctx.fill();
  // eyes
  const blink = P.blink > 0;
  ctx.fillStyle = '#3a3050';
  const ex = cx + P.face * 4;
  if (blink) {
    ctx.fillRect(ex - 6, P.y + 11, 4.4, 1.6);
    ctx.fillRect(ex + 2, P.y + 11, 4.4, 1.6);
  } else {
    ctx.beginPath();
    ctx.ellipse(ex - 4, P.y + 11, 2.2, 3, 0, 0, 7);
    ctx.ellipse(ex + 4, P.y + 11, 2.2, 3, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(ex - 5, P.y + 9, 1.6, 1.6);
    ctx.fillRect(ex + 3, P.y + 9, 1.6, 1.6);
  }
  // cheeks
  ctx.fillStyle = 'rgba(255,157,176,0.5)';
  ctx.beginPath();
  ctx.arc(ex - 7.5, P.y + 15, 2, 0, 7);
  ctx.arc(ex + 7.5, P.y + 15, 2, 0, 7);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawAmbient() {
  for (const a of ambient) {
    ctx.globalAlpha = clamp(a.life / 1.2, 0, 1) * 0.8;
    if (a.glow) { ctx.shadowColor = a.c; ctx.shadowBlur = 6; }
    ctx.fillStyle = a.c;
    ctx.beginPath(); ctx.arc(a.x, a.y, a.s, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;
}

function drawOverlayFX(th) {
  // vignette (centered on player in dark themes)
  const vcx = th.dark ? P.x + P.w / 2 - cam.x : VIEW_W / 2;
  const vcy = th.dark ? P.y + P.h / 2 - cam.y : VIEW_H / 2;
  const rIn = th.dark ? 130 : 260, rOut = th.dark ? 430 : 620;
  const g = ctx.createRadialGradient(vcx, vcy, rIn, vcx, vcy, rOut);
  g.addColorStop(0, 'rgba(8,6,18,0)');
  g.addColorStop(1, `rgba(8,6,18,${th.vignette})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (flashT > 0) {
    ctx.fillStyle = `rgba(255,80,60,${clamp(flashT * 1.4, 0, 0.4)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}
// ===== HUD & screens ========================================================
function text(str, x, y, size, col, align = 'center', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.fillStyle = col; ctx.fillText(str, x, y);
}

function fmtTime(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function drawHUD() {
  // hearts
  for (let i = 0; i < maxHp; i++) {
    const filled = i < hp;
    drawHeart(28 + i * 32, 30, 11,
      filled ? '#ff6b8d' : 'rgba(255,255,255,0.13)',
      filled ? '#ffd0da' : 'rgba(255,255,255,0.22)');
  }
  // shards
  ctx.save();
  ctx.translate(26, 64);
  ctx.fillStyle = '#aef4ff';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(6, 0); ctx.lineTo(0, 8); ctx.lineTo(-6, 0);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  text(`${gemsGot} / ${gemsTotal}`, 42, 70, 16, gemsGot >= gemsTotal ? '#ffe9a8' : 'rgba(255,255,255,0.85)', 'left');
  // dash availability pip (double chevron; dim while spent)
  const dashReady = P.dashCharges > 0;
  ctx.save();
  ctx.translate(26, 96);
  ctx.globalAlpha = dashReady ? 0.9 : 0.25;
  ctx.strokeStyle = dashReady ? '#ffd166' : 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (dashReady) { ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 6; }
  ctx.beginPath();
  ctx.moveTo(-3, -5); ctx.lineTo(2, 0); ctx.lineTo(-3, 5);
  ctx.moveTo(3, -5); ctx.lineTo(8, 0); ctx.lineTo(3, 5);
  ctx.stroke();
  ctx.restore();
  // score & realm
  text(String(score).padStart(6, '0'), VIEW_W - 22, 34, 21, '#fff', 'right');
  text(def ? def.name.toUpperCase() : '', VIEW_W - 22, 54, 11, 'rgba(255,255,255,0.55)', 'right', 600);
  text('P pause · M mute · R restart', 16, VIEW_H - 14, 11, 'rgba(255,255,255,0.35)', 'left', 600);
}

function drawMenu() {
  const t = stateT;
  // sparkles
  for (let i = 0; i < 26; i++) {
    const m = VIEW_W + 40;
    const x = ((i * 173 + t * (12 + (i % 5) * 5)) % m + m) % m - 20;
    const y = 70 + (i * 97) % 400 + Math.sin(t * 0.8 + i * 1.7) * 16;
    const a = 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(t * 2 + i * 2.4));
    ctx.globalAlpha = a;
    ctx.fillStyle = i % 3 === 0 ? '#ffd166' : '#fff6d8';
    ctx.beginPath(); ctx.arc(x, y, 1.4 + (i % 3), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // title
  ctx.save();
  ctx.shadowColor = 'rgba(255,220,140,0.9)'; ctx.shadowBlur = 26;
  text('L U M E N', VIEW_W / 2, 168, 84, '#fff8e8');
  ctx.restore();
  text('a tiny light platformer', VIEW_W / 2, 204, 17, 'rgba(255,250,235,0.75)', 'center', 500);
  // floating spirit
  const sx = VIEW_W / 2, sy = 292 + Math.sin(t * 1.7) * 9;
  const g = ctx.createRadialGradient(sx, sy, 4, sx, sy, 64);
  g.addColorStop(0, 'rgba(255,240,190,0.55)'); g.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(sx, sy, 64, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff8e8';
  ctx.beginPath(); ctx.ellipse(sx, sy, 20, 22 + Math.sin(t * 3.4) * 1.5, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#3a3050';
  ctx.beginPath();
  ctx.ellipse(sx - 6, sy - 4, 2.6, 3.6, 0, 0, 7);
  ctx.ellipse(sx + 6, sy - 4, 2.6, 3.6, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(sx - 7.5, sy - 7, 2, 2); ctx.fillRect(sx + 4.5, sy - 7, 2, 2);
  ctx.fillStyle = 'rgba(255,157,176,0.55)';
  ctx.beginPath();
  ctx.arc(sx - 11, sy + 3, 2.6, 0, 7); ctx.arc(sx + 11, sy + 3, 2.6, 0, 7);
  ctx.fill();
  // scarf trail
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx - 14, sy + 8);
  for (let k = 1; k <= 5; k++)
    ctx.lineTo(sx - 14 - k * 9, sy + 8 + k * 3 + Math.sin(t * 4 - k * 0.9) * 4);
  ctx.stroke();
  // prompts
  const pulse = 0.55 + 0.45 * Math.sin(t * 3.2);
  text('PRESS  ENTER  TO  BEGIN', VIEW_W / 2, 398, 21, `rgba(255,233,168,${pulse})`);
  text('← → / A D  move      SPACE  jump / double-jump      SHIFT  dash', VIEW_W / 2, 442, 14, 'rgba(255,255,255,0.65)', 'center', 500);
  text('stomp enemies from above      gather every shard to wake the portal', VIEW_W / 2, 466, 14, 'rgba(255,255,255,0.65)', 'center', 500);
  text('P pause · M mute · R restart', VIEW_W / 2, 490, 12, 'rgba(255,255,255,0.4)', 'center', 500);
  text('three realms await — mossway, glimmerdeep, ember ascent', VIEW_W / 2, 522, 12, 'rgba(255,255,255,0.45)', 'center', 500);
  // soft vignette
  const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 300, VIEW_W / 2, VIEW_H / 2, 640);
  vg.addColorStop(0, 'rgba(8,6,18,0)'); vg.addColorStop(1, 'rgba(8,6,18,0.35)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}
function dim(a) { ctx.fillStyle = `rgba(8,6,18,${a})`; ctx.fillRect(0, 0, VIEW_W, VIEW_H); }

function drawIntro() {
  const a = stateT < 0.4 ? stateT / 0.4 : stateT > 2.0 ? clamp((2.4 - stateT) / 0.4, 0, 1) : 1;
  ctx.globalAlpha = a;
  dim(0.45);
  const numeral = ['I', 'II', 'III'][lvlIdx] || String(lvlIdx + 1);
  text(`REALM ${numeral}`, VIEW_W / 2, 226, 18, 'rgba(255,233,168,0.9)');
  ctx.save();
  ctx.shadowColor = 'rgba(255,220,140,0.8)'; ctx.shadowBlur = 18;
  text(def.name, VIEW_W / 2, 278, 46, '#fff8e8');
  ctx.restore();
  text(def.sub, VIEW_W / 2, 310, 16, 'rgba(255,255,255,0.7)', 'center', 500);
  text(`shards to gather: ${gemsTotal}`, VIEW_W / 2, 344, 14, 'rgba(174,244,255,0.85)', 'center', 600);
  ctx.globalAlpha = 1;
}

function drawPause() {
  dim(0.6);
  text('PAUSED', VIEW_W / 2, 220, 46, '#fff8e8');
  text('P / ESC — resume', VIEW_W / 2, 280, 16, 'rgba(255,255,255,0.75)', 'center', 500);
  text('R — restart realm', VIEW_W / 2, 306, 16, 'rgba(255,255,255,0.75)', 'center', 500);
  text('Q — quit to menu', VIEW_W / 2, 332, 16, 'rgba(255,255,255,0.75)', 'center', 500);
  text(`score ${score} · shards ${gemsGot}/${gemsTotal}`, VIEW_W / 2, 376, 13, 'rgba(255,255,255,0.45)', 'center', 500);
}

function drawOver() {
  dim(0.7);
  ctx.save();
  ctx.shadowColor = 'rgba(255,90,70,0.7)'; ctx.shadowBlur = 20;
  text('THE LIGHT FADES', VIEW_W / 2, 224, 42, '#ffb3a0');
  ctx.restore();
  text(`your flame guttered out in ${def.name}`, VIEW_W / 2, 268, 16, 'rgba(255,255,255,0.7)', 'center', 500);
  text(`shards ${gemsGot}/${gemsTotal} · score ${score}`, VIEW_W / 2, 300, 15, 'rgba(255,255,255,0.6)', 'center', 500);
  const pulse = 0.55 + 0.45 * Math.sin(stateT * 3.2);
  text('ENTER — try again      Q — menu', VIEW_W / 2, 356, 17, `rgba(255,233,168,${pulse})`);
}

function drawClear() {
  ctx.fillStyle = `rgba(255,220,140,${clamp(0.3 - stateT * 0.15, 0, 0.3)})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const a = clamp(stateT / 0.3, 0, 1);
  ctx.globalAlpha = a;
  ctx.save();
  ctx.shadowColor = 'rgba(255,220,140,0.9)'; ctx.shadowBlur = 22;
  text('REALM CLEARED', VIEW_W / 2, 240, 46, '#fff3d0');
  ctx.restore();
  text('+1000', VIEW_W / 2, 286, 24, '#ffe9a8');
  text('the portal carries you onward…', VIEW_W / 2, 322, 15, 'rgba(255,255,255,0.7)', 'center', 500);
  ctx.globalAlpha = 1;
}

function drawWin() {
  dim(0.66);
  ctx.save();
  ctx.shadowColor = 'rgba(255,220,140,0.95)'; ctx.shadowBlur = 30;
  text('DAWN RESTORED', VIEW_W / 2, 200, 54, '#fff8e8');
  ctx.restore();
  text('you carried the tiny light through all three realms', VIEW_W / 2, 244, 17, 'rgba(255,255,255,0.8)', 'center', 500);
  text(`score ${score}`, VIEW_W / 2, 300, 22, '#ffe9a8');
  text(`falls: ${deaths} · time: ${fmtTime(runTime)}`, VIEW_W / 2, 332, 15, 'rgba(255,255,255,0.6)', 'center', 500);
  const pulse = 0.55 + 0.45 * Math.sin(stateT * 3.2);
  text('ENTER — back to menu', VIEW_W / 2, 392, 17, `rgba(255,233,168,${pulse})`);
}

// ===== render ===============================================================
function render() {
  const th = theme || THEMES.meadow;
  ctx.setTransform(canvas.width / VIEW_W, 0, 0, canvas.height / VIEW_H, 0, 0);
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  drawBackground(th);
  if (state === ST.MENU) { drawMenu(); return; }
  let ox = 0, oy = 0;
  if (shakeT > 0) {
    const m = shakeMag * clamp(shakeT / 0.3, 0, 1);
    ox = rand(-m, m); oy = rand(-m, m);
  }
  ctx.save();
  ctx.translate(Math.round(-cam.x + ox), Math.round(-cam.y + oy));
  drawTiles(th);
  drawCheckpoints();
  drawBounces();
  drawVents(th);
  drawMovers(th);
  drawPortal();
  drawPickups();
  drawEnemies();
  drawDashTrail();
  drawPlayer();
  drawParts();
  drawAmbient();
  if (state === ST.PLAY || state === ST.INTRO) drawHints();
  drawFloaters();
  ctx.restore();
  drawOverlayFX(th);
  drawHUD();
  if (state === ST.INTRO) drawIntro();
  else if (state === ST.PAUSE) drawPause();
  else if (state === ST.OVER) drawOver();
  else if (state === ST.CLEAR) drawClear();
  else if (state === ST.WIN) drawWin();
}

// ===== main loop ============================================================
let last = performance.now(), acc = 0;
const STEP = 1 / 60;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;
  if (hitstopT > 0) {
    hitstopT -= dt; // freeze the world for impact, keep rendering
  } else {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 5) { update(STEP); acc -= STEP; n++; }
    if (n === 5) acc = 0;
  }
  render();
}

Sound.startMusic('menu');
requestAnimationFrame(frame);