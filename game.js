'use strict';
// Glimmer Hollow — all art & sound generated procedurally with Canvas + Web Audio.
const TILE = 32, VIEW_W = 960, VIEW_H = 540, ROWS = 15;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function hash(x, y) { let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967295; }
function fmtTime(s) { s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

// ---------- Audio ----------
const AudioSys = {
  ctx: null, muted: false, musicTimer: null, step: 0,
  init() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; } }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(freq, dur, type = 'sine', vol = 0.15, slide = 0, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.ctx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  },
  jump() { this.tone(300, 0.16, 'sine', 0.18, 320); },
  double() { this.tone(420, 0.18, 'sine', 0.16, 380); },
  dash() { this.tone(950, 0.15, 'sawtooth', 0.07, -700); this.tone(1500, 0.12, 'sine', 0.06, -850, 0.02); },
  collect() { this.tone(880, 0.1, 'triangle', 0.14); this.tone(1318, 0.14, 'triangle', 0.12, 0, 0.05); },
  stomp() { this.tone(200, 0.14, 'square', 0.14, -120); this.tone(520, 0.1, 'sine', 0.1, 0, 0.04); },
  hurt() { this.tone(220, 0.25, 'sawtooth', 0.14, -140); },
  heart() { this.tone(660, 0.12, 'triangle', 0.14); this.tone(880, 0.18, 'triangle', 0.13, 0, 0.07); },
  checkpoint() { this.tone(523, 0.1, 'triangle', 0.13); this.tone(784, 0.16, 'triangle', 0.12, 0, 0.08); },
  click() { this.tone(600, 0.07, 'triangle', 0.1); },
  goal() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.15, 0, i * 0.09)); },
  gameOver() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.14, 0, i * 0.14)); },
  startMusic() {
    if (this.musicTimer) return;
    this.step = 0;
    this.musicTimer = setInterval(() => {
      if (this.muted || !this.ctx || game.state !== 'playing') return;
      const scale = [0, 2, 4, 7, 9, 12, 9, 7];
      const base = LEVELS[game.levelIndex].baseFreq;
      const s = this.step++;
      if (s % 8 === 0) this.tone(base / 2, 0.4, 'sine', 0.06);
      if (s % 2 === 0) this.tone(base * Math.pow(2, scale[s % scale.length] / 12) * 2, 0.16, 'triangle', 0.045);
    }, 240);
  },
  toggleMute() { this.muted = !this.muted; $('muteBtn').textContent = this.muted ? '🔇' : '🔊'; return this.muted; }
};

// ---------- Input ----------
const keys = new Set();
let touchHeld = { left: false, right: false, jump: false };
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'jump', KeyW: 'jump', Space: 'jump' };
addEventListener('keydown', e => {
  AudioSys.init();
  if (KEYMAP[e.code] || e.code === 'Space') e.preventDefault();
  if (KEYMAP[e.code]) {
    if (!keys.has(KEYMAP[e.code])) keys.add(KEYMAP[e.code]);
    if (KEYMAP[e.code] === 'jump') game.jumpBuffered = 0.12;
  }
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat && game.state === 'playing') game.dashBuffered = 0.12;
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyR' && (game.state === 'playing' || game.state === 'paused')) restartLevel();
  if (e.code === 'KeyM') AudioSys.toggleMute();
  if (e.code === 'Enter' && game.state === 'menu') startGame();
  if (e.code === 'Enter' && game.state === 'levelComplete') nextLevel();
  if (e.code === 'Enter' && game.state === 'victory') startGame();
});
addEventListener('keyup', e => { if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]); });
document.querySelectorAll('#touch button').forEach(btn => {
  const k = btn.dataset.k;
  const on = e => { e.preventDefault(); AudioSys.init(); touchHeld[k] = true; if (k === 'jump') game.jumpBuffered = 0.12; };
  const off = e => { e.preventDefault(); touchHeld[k] = false; };
  btn.addEventListener('pointerdown', on); btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off); btn.addEventListener('pointercancel', off);
});

// ---------- Game state ----------
const game = {
  state: 'menu', levelIndex: 0, score: 0, scoreAtLevelStart: 0, totalMotes: 0, totalTime: 0,
  hearts: 3, levelTime: 0, camX: 0, camY: 0, shake: 0, time: 0,
  intro: 0, flash: 0, flashColor: '#ff5d6c', // display-only: banner + flash overlays
  grid: [], width: 0, player: null, enemies: [], motes: [], heartsP: [], checkpoints: [],
  platforms: [], particles: [], floaters: [], dashTrail: [], goal: null, respawn: null,
  jumpBuffered: 0, jumpHeld: false, dashBuffered: 0
};

function show(id) { ['menu', 'pause', 'levelDone', 'gameOver', 'victory'].forEach(o => $(o).hidden = o !== id); if (!id) ['menu', 'pause', 'levelDone', 'gameOver', 'victory'].forEach(o => $(o).hidden = true); }
function setState(s) {
  game.state = s;
  show(s === 'menu' ? 'menu' : s === 'paused' ? 'pause' : s === 'levelComplete' ? 'levelDone' : s === 'gameOver' ? 'gameOver' : s === 'victory' ? 'victory' : null);
  $('touch').classList.toggle('playing', s === 'playing');
  $('pauseBtn').textContent = s === 'paused' ? '▶' : '⏸';
}
function updateHUD() {
  const lvl = LEVELS[game.levelIndex];
  $('levelLabel').textContent = 'Level ' + (game.levelIndex + 1) + ' · ' + lvl.name;
  $('hearts').textContent = '♥'.repeat(Math.max(0, game.hearts)) + '♡'.repeat(Math.max(0, 3 - game.hearts));
  $('moteLabel').textContent = '✦ ' + game.motes.filter(m => m.taken).length + ' / ' + game.motes.length;
  $('scoreLabel').textContent = 'Score ' + game.score;
  $('timeLabel').textContent = fmtTime(game.levelTime);
  const dashEl = $('dashLabel');
  if (dashEl && game.player) {
    dashEl.textContent = game.player.dashAvailable ? '💨 Dash' : '💨 Dash ···';
    dashEl.dataset.ready = game.player.dashAvailable ? '1' : '0';
    dashEl.classList.toggle('spent', !game.player.dashAvailable);
    dashEl.title = game.player.dashAvailable ? 'Air dash ready — press Shift mid-air' : 'Air dash spent — land to recharge';
  }
}
function spawnAt(tile, w, h) { return { x: tile[0] * TILE + (TILE - w) / 2, y: (tile[1] + 1) * TILE - h, w, h }; }

function loadLevel(idx, keepScore = true) {
  const L = LEVELS[idx];
  game.levelIndex = idx; game.levelTime = 0; game.hearts = 3;
  if (!keepScore) game.score = 0;
  game.scoreAtLevelStart = game.score;
  game.width = Math.max(...L.solids.map(s => s[0] + s[2]), ...L.oneWays.map(s => s[0] + s[2]), L.goal[0] + 2, 20);
  game.grid = Array.from({ length: ROWS }, () => Array(game.width).fill('.'));
  const put = (x, y, ch) => { if (y >= 0 && y < ROWS && x >= 0 && x < game.width) game.grid[y][x] = ch; };
  L.solids.forEach(([x, y, w, h]) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(i, j, '#'); });
  L.oneWays.forEach(([x, y, w]) => { for (let i = x; i < x + w; i++) put(i, y, '='); });
  L.spikes.forEach(([x, y, w]) => { for (let i = x; i < x + w; i++) put(i, y, '^'); });
  game.player = Object.assign(spawnAt(L.spawn, 26, 30), {
    vx: 0, vy: 0, onGround: false, coyote: 0, jumps: 0, face: 1, runPhase: 0,
    invuln: 0, landTimer: 0, wasGround: false, standingPlat: null, puff: 0,
    dashAvailable: true, dashTimer: 0, dashDir: 1
  });
  game.intro = 2.4; game.flash = 0;
  game.respawn = { x: game.player.x, y: game.player.y };
  game.enemies = L.enemies.map(e => {
    const p = spawnAt([e.x, e.y], e.type === 'flyer' ? 30 : 28, e.type === 'flyer' ? 22 : 24);
    return Object.assign(p, { type: e.type, vx: 0, vy: 0, dir: -1, t: hash(e.x, e.y) * 6, range: e.range || 0, alive: true, baseX: p.x, baseY: p.y });
  });
  game.motes = L.motes.map(([x, y]) => ({ x: x * TILE + 16, y: y * TILE + 16, taken: false, phase: hash(x, y) * 6.28 }));
  game.heartsP = L.hearts.map(([x, y]) => ({ x: x * TILE + 16, y: y * TILE + 16, taken: false, phase: hash(x * 2, y) * 6.28 }));
  game.checkpoints = L.checkpoints.map(([x, y]) => ({ x: x * TILE + 16, y: (y + 1) * TILE, on: false, ty: y }));
  game.platforms = L.platforms.map(p => ({ ...p, px: p.x * TILE, py: p.y * TILE, dx: 0, dy: 0, dir: 1 }));
  game.goal = { x: L.goal[0] * TILE + 16, y: (L.goal[1] + 1) * TILE, phase: 0 };
  game.particles = []; game.floaters = []; game.dashTrail = []; game.dashBuffered = 0;
  game.camX = clamp(game.player.x - VIEW_W / 2, 0, Math.max(0, game.width * TILE - VIEW_W));
  game.camY = 0; game.shake = 0;
  updateHUD();
}
function tileAt(tx, ty) {
  if (tx < 0 || tx >= game.width) return '#';
  if (ty < 0 || ty >= ROWS) return '.';
  return game.grid[ty][tx];
}
function isSolid(ch) { return ch === '#'; }
function rectsOverlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

// ---------- Particles & floaters ----------
function burst(x, y, n, colors, speed = 220, size = 4, grav = 500, life = 0.6) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.85);
    game.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: life * (0.6 + Math.random() * 0.7), max: life, size: size * (0.6 + Math.random() * 0.8), color: colors[i % colors.length], grav, shape: Math.random() < 0.5 ? 'dot' : 'spark' });
  }
}
function dust(x, y, n = 5) { for (let i = 0; i < n; i++) game.particles.push({ x: x + (Math.random() - 0.5) * 20, y, vx: (Math.random() - 0.5) * 90, vy: -20 - Math.random() * 40, life: 0.35 + Math.random() * 0.2, max: 0.5, size: 3 + Math.random() * 3, color: 'rgba(255,255,255,.8)', grav: -60, shape: 'dot' }); }
function floater(x, y, text, color = '#ffd166') { game.floaters.push({ x, y, text, color, life: 1.1 }); }

// ---------- Collision ----------
function collideTiles(body, prevX, prevY, wasFalling) {
  // Horizontal
  const y0 = Math.floor(body.y / TILE), y1 = Math.floor((body.y + body.h - 1) / TILE);
  if (body.vx > 0) {
    const tx = Math.floor((body.x + body.w) / TILE);
    for (let ty = y0; ty <= y1; ty++) if (isSolid(tileAt(tx, ty))) { body.x = tx * TILE - body.w - 0.01; body.vx = 0; break; }
  } else if (body.vx < 0) {
    const tx = Math.floor(body.x / TILE);
    for (let ty = y0; ty <= y1; ty++) if (isSolid(tileAt(tx, ty))) { body.x = (tx + 1) * TILE + 0.01; body.vx = 0; break; }
  }
  // Vertical
  const x0 = Math.floor((body.x + 1) / TILE), x1 = Math.floor((body.x + body.w - 1) / TILE);
  if (body.vy > 0) {
    const ty = Math.floor((body.y + body.h) / TILE);
    for (let tx = x0; tx <= x1; tx++) {
      const ch = tileAt(tx, ty);
      if (isSolid(ch) || (ch === '=' && prevY + body.h <= ty * TILE + 2)) { body.y = ty * TILE - body.h - 0.01; body.vy = 0; body.onGround = true; break; }
    }
  } else if (body.vy < 0) {
    const ty = Math.floor(body.y / TILE);
    for (let tx = x0; tx <= x1; tx++) if (isSolid(tileAt(tx, ty))) { body.y = (ty + 1) * TILE + 0.01; body.vy = 0; break; }
  }
  return wasFalling;
}
function collidePlatforms(body, prevY) {
  let landed = false;
  for (const p of game.platforms) {
    const rect = { x: p.px, y: p.py, w: p.w * TILE, h: 16 };
    if (body.vy >= 0 && prevY + body.h <= p.py + 10 && body.x + body.w > p.px + 2 && body.x < p.px + p.w * TILE - 2 && body.y + body.h >= p.py && body.y + body.h <= p.py + 18) {
      body.y = p.py - body.h - 0.01; body.vy = 0; body.onGround = true; landed = true; body.standingPlat = p;
    } else if (rectsOverlap(body, rect) && body.standingPlat !== p) {
      // side push
      if (body.x + body.w / 2 < p.px + p.w * TILE / 2 && body.vx > 0) { body.x = p.px - body.w - 0.01; body.vx = 0; }
      else if (body.x + body.w / 2 > p.px + p.w * TILE / 2 && body.vx < 0) { body.x = p.px + p.w * TILE + 0.01; body.vx = 0; }
    }
  }
  if (!landed && body.standingPlat && (body.x + body.w <= body.standingPlat.px || body.x >= body.standingPlat.px + body.standingPlat.w * TILE)) body.standingPlat = null;
  return landed;
}

// ---------- Player ----------
function hurtPlayer(fromX) {
  const p = game.player; if (p.invuln > 0 || game.state !== 'playing') return;
  game.hearts--; AudioSys.hurt(); game.shake = 8; game.flash = 0.35; game.flashColor = '#ff5d6c';
  burst(p.x + p.w / 2, p.y + p.h / 2, 14, ['#ff6b9d', '#ffd166', '#ffffff'], 240, 4, 400, 0.5);
  if (game.hearts <= 0) { game.state = 'dying'; setTimeout(() => { if (game.state === 'dying') { AudioSys.gameOver(); setState('gameOver'); } }, 700); return; }
  p.invuln = 1.2; p.vy = -420; p.vx = (p.x + p.w / 2 < fromX ? -1 : 1) * 220; p.dashTimer = 0; // a hit interrupts a dash
  updateHUD();
}
function respawnPlayer() {
  const p = game.player;
  p.x = game.respawn.x; p.y = game.respawn.y; p.vx = 0; p.vy = 0; p.invuln = 1.2; p.jumps = 0;
  p.dashAvailable = true; p.dashTimer = 0;
  game.camX = clamp(p.x - VIEW_W / 2, 0, Math.max(0, game.width * TILE - VIEW_W));
}
function updatePlayer(dt) {
  const p = game.player, L = LEVELS[game.levelIndex];
  const left = keys.has('left') || touchHeld.left, right = keys.has('right') || touchHeld.right;
  const jumpDown = keys.has('jump') || touchHeld.jump;
  // carry by moving platform
  if (p.standingPlat) { p.x += p.standingPlat.dx; p.y += p.standingPlat.dy; }
  const wasAirborne = !p.onGround; // dash may only start if already airborne this frame
  if (p.dashTimer > 0) {
    p.vx = p.dashDir * 520; // hold dash speed; horizontal input must not fight it
  } else {
    const maxSpeed = 285, accel = p.onGround ? 2600 : 1900;
    if (left && !right) { p.vx = Math.max(p.vx - accel * dt, -maxSpeed); p.face = -1; }
    else if (right && !left) { p.vx = Math.min(p.vx + accel * dt, maxSpeed); p.face = 1; }
    else { const f = p.onGround ? 2200 : 300; p.vx = Math.abs(p.vx) <= f * dt ? 0 : p.vx - Math.sign(p.vx) * f * dt; }
  }
  if (p.onGround) { p.coyote = 0.1; p.jumps = 0; } else p.coyote -= dt;
  if (game.jumpBuffered > 0) game.jumpBuffered -= dt;
  if (game.jumpBuffered > 0 && (p.onGround || p.coyote > 0)) {
    p.vy = -735; p.onGround = false; p.coyote = 0; game.jumpBuffered = 0; p.jumps = 1; p.dashTimer = 0; AudioSys.jump();
    dust(p.x + p.w / 2, p.y + p.h, 5);
    game.particles.push({ x: p.x + p.w / 2, y: p.y + p.h - 2, vx: 0, vy: 0, life: 0.35, max: 0.35, size: 10, color: '#ffffff', grav: 0, shape: 'ring' });
  } else if (game.jumpBuffered > 0 && L.doubleJump && p.jumps === 1) {
    p.vy = -660; game.jumpBuffered = 0; p.jumps = 2; p.dashTimer = 0; AudioSys.double();
    burst(p.x + p.w / 2, p.y + p.h, 10, ['#2ec4b6', '#ffffff', '#ffd166'], 150, 3, 200, 0.4);
    game.particles.push({ x: p.x + p.w / 2, y: p.y + p.h - 2, vx: 0, vy: 0, life: 0.4, max: 0.4, size: 12, color: '#2ec4b6', grav: 0, shape: 'ring' });
  }
  // Air dash: one per airborne sequence, 150ms, gravity suspended.
  if (game.dashBuffered > 0) game.dashBuffered -= dt;
  if (game.dashBuffered > 0 && wasAirborne && !p.onGround && p.dashAvailable && p.dashTimer <= 0) {
    p.dashTimer = 0.15; p.dashAvailable = false; p.dashDir = p.face;
    p.vx = p.dashDir * 520; p.vy = 0; game.dashBuffered = 0; AudioSys.dash();
    burst(p.x + p.w / 2 - p.dashDir * 12, p.y + p.h / 2, 6, ['#2ec4b6', '#ffd166', '#ffffff'], 140, 3, 0, 0.3);
  }
  const dashing = p.dashTimer > 0;
  if (dashing) { p.dashTimer -= dt; p.vy = 0; } // gravity suspended during the dash
  else {
    if (!jumpDown && p.vy < -220) p.vy = -220; // variable jump height
    p.vy = Math.min(p.vy + 1900 * dt, 950);
  }
  const prevX = p.x, prevY = p.y, wasGround = p.onGround, fallSpeed = p.vy;
  p.onGround = false;
  p.x += p.vx * dt; collideTiles(p, prevX, prevY, false);
  if (dashing && p.vx === 0) p.dashTimer = 0; // a wall stopped the dash — collisions still apply
  p.y += p.vy * dt; collideTiles(p, prevX, prevY, true);
  if (p.vy >= 0) collidePlatforms(p, prevY);
  if (p.onGround) { p.dashAvailable = true; p.dashTimer = 0; } // landing restores the dash
  if (dashing && p.dashTimer > 0) {
    game.dashTrail.push({ x: p.x, y: p.y, face: p.face, life: 0.32, max: 0.32 });
    game.particles.push({ x: p.x + p.w / 2 - p.dashDir * 14, y: p.y + p.h / 2, vx: -p.dashDir * 120, vy: (Math.random() - 0.5) * 40, life: 0.3, max: 0.3, size: 3, color: '#2ec4b6', grav: 0, shape: 'spark' });
  }
  if (p.onGround && !wasGround && fallSpeed > 420) { dust(p.x + p.w / 2, p.y + p.h, 7); p.landTimer = 0.12; }
  if (p.onGround) p.landTimer = Math.max(0, p.landTimer - dt);
  if (Math.abs(p.vx) > 20 && p.onGround) p.runPhase += dt * Math.abs(p.vx) * 0.055;
  if (p.onGround && Math.abs(p.vx) > 80) { p.puff -= dt; if (p.puff <= 0) { p.puff = 0.16; dust(p.x + p.w / 2 - p.face * 10, p.y + p.h, 2); } }
  if (p.invuln > 0) p.invuln -= dt;
  // hazards: spikes
  if (p.invuln <= 0) {
    const x0 = Math.floor(p.x / TILE), x1 = Math.floor((p.x + p.w - 1) / TILE);
    const y0 = Math.floor(p.y / TILE), y1 = Math.floor((p.y + p.h - 1) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (tileAt(tx, ty) === '^' && rectsOverlap(p, { x: tx * TILE + 4, y: ty * TILE + 14, w: TILE - 8, h: TILE - 14 })) { hurtPlayer(tx * TILE + 16); }
    }
  }
  // fell in a pit
  if (p.y > ROWS * TILE + 40) {
    game.hearts--; AudioSys.hurt(); game.flash = 0.35; game.flashColor = '#ff5d6c'; updateHUD();
    if (game.hearts <= 0) { setState('gameOver'); AudioSys.gameOver(); } else respawnPlayer();
  }
  // pickups
  for (const m of game.motes) if (!m.taken && rectsOverlap(p, { x: m.x - 14, y: m.y - 14, w: 28, h: 28 })) {
    m.taken = true; game.score += 25; game.totalMotes++; AudioSys.collect();
    burst(m.x, m.y, 8, ['#ffd166', '#ffffff'], 130, 3, 120, 0.4); floater(m.x, m.y - 14, '+25'); updateHUD();
  }
  for (const h of game.heartsP) if (!h.taken && rectsOverlap(p, { x: h.x - 14, y: h.y - 14, w: 28, h: 28 })) {
    h.taken = true; game.score += 50; game.hearts = Math.min(3, game.hearts + 1); AudioSys.heart();
    burst(h.x, h.y, 10, ['#ff6b9d', '#ffffff'], 150, 3, 100, 0.45); floater(h.x, h.y - 14, '+♥', '#ff8fb3'); updateHUD();
  }
  for (const c of game.checkpoints) if (!c.on && rectsOverlap(p, { x: c.x - 14, y: c.y - 48, w: 28, h: 48 })) {
    c.on = true; game.respawn = { x: c.x - 13, y: c.y - 30 }; AudioSys.checkpoint();
    burst(c.x, c.y - 30, 12, ['#2ec4b6', '#ffd166', '#ffffff'], 170, 3, 150, 0.5); floater(c.x, c.y - 58, 'Checkpoint!', '#2ec4b6');
  }
  if (rectsOverlap(p, { x: game.goal.x - 20, y: game.goal.y - 64, w: 40, h: 64 })) completeLevel();
}

// ---------- Enemies & platforms ----------
function updateEnemies(dt) {
  for (const e of game.enemies) {
    if (!e.alive) continue; e.t += dt;
    if (e.type === 'flyer') {
      e.x += e.dir * 95 * dt;
      if (e.x > e.baseX + e.range * TILE) e.dir = -1;
      if (e.x < e.baseX - e.range * TILE) e.dir = 1;
      e.y = e.baseY + Math.sin(e.t * 2.6) * 14;
    } else {
      const speed = e.type === 'spiky' ? 70 : 105;
      e.vx = e.dir * speed; e.vy = Math.min(e.vy + 1900 * dt, 900);
      const px = e.x, py = e.y; e.onGround = false;
      e.x += e.vx * dt;
      const y0 = Math.floor(e.y / TILE), y1 = Math.floor((e.y + e.h - 1) / TILE);
      if (e.vx > 0) { const tx = Math.floor((e.x + e.w) / TILE); if (y0 <= y1 && isSolid(tileAt(tx, y0)) || isSolid(tileAt(tx, y1))) { e.x = tx * TILE - e.w - 0.01; e.dir = -1; } }
      else { const tx = Math.floor(e.x / TILE); if (isSolid(tileAt(tx, y0)) || isSolid(tileAt(tx, y1))) { e.x = (tx + 1) * TILE + 0.01; e.dir = 1; } }
      e.y += e.vy * dt;
      const ty = Math.floor((e.y + e.h) / TILE);
      const hit = isSolid(tileAt(Math.floor((e.x + 2) / TILE), ty)) || isSolid(tileAt(Math.floor((e.x + e.w - 2) / TILE), ty));
      if (hit) { e.y = ty * TILE - e.h - 0.01; e.vy = 0; e.onGround = true; }
      else if (e.onGround === false && e.vy > 0) {
        const aheadX = e.dir > 0 ? Math.floor((e.x + e.w + 4) / TILE) : Math.floor((e.x - 5) / TILE);
        if (!isSolid(tileAt(aheadX, ty)) && e.y > 100) e.dir *= -1; // turn at ledges
      }
      void px; void py;
    }
    // player interaction
    const p = game.player;
    if (rectsOverlap(p, e) && p.invuln <= 0) {
      const stomping = p.vy > 80 && (p.y + p.h - e.y) < 20;
      if (stomping && e.type !== 'spiky') {
        e.alive = false; game.score += 100; AudioSys.stomp(); game.shake = Math.max(game.shake, 4);
        p.vy = keys.has('jump') || touchHeld.jump ? -780 : -620; p.jumps = 1;
        burst(e.x + e.w / 2, e.y + e.h / 2, 16, ['#ff8a5c', '#ffd166', '#ffffff'], 260, 4, 550, 0.55);
        floater(e.x + e.w / 2, e.y - 8, '+100'); updateHUD();
      } else hurtPlayer(e.x + e.w / 2);
    }
  }
}
function updatePlatforms(dt) {
  for (const p of game.platforms) {
    const nx = p.px + (p.axis === 'x' ? p.dir * p.speed * dt : 0);
    const ny = p.py + (p.axis === 'y' ? p.dir * p.speed * dt : 0);
    const minX = p.x * TILE, maxX = minX + p.range * TILE;
    const minY = p.y * TILE, maxY = minY + p.range * TILE;
    if (p.axis === 'x' && (nx > maxX || nx < minX)) { p.dir *= -1; p.px += p.dir * p.speed * dt; } else p.px = nx;
    if (p.axis === 'y' && (ny > maxY || ny < minY)) { p.dir *= -1; p.py += p.dir * p.speed * dt; } else p.py = ny;
    p.dx = p.px - (p._ox ?? p.px); p.dy = p.py - (p._oy ?? p.py); p._ox = p.px; p._oy = p.py;
  }
}
function completeLevel() {
  if (game.state !== 'playing') return;
  const bonus = Math.max(0, 120 - Math.floor(game.levelTime)) * 5 + game.hearts * 100;
  game.score += bonus; AudioSys.goal(); game.flash = 0.4; game.flashColor = '#ffd166';
  burst(game.goal.x, game.goal.y - 32, 40, ['#ffd166', '#ff6b9d', '#2ec4b6', '#ffffff'], 320, 4, 400, 0.9);
  if (game.levelIndex === LEVELS.length - 1) {
    game.totalTime += game.levelTime;
    $('winScore').textContent = game.score; $('winMotes').textContent = game.totalMotes; $('winTime').textContent = fmtTime(game.totalTime);
    setState('victory');
  } else {
    game.totalTime += game.levelTime;
    $('doneTitle').innerHTML = '✦ Level ' + (game.levelIndex + 1) + ' <em>Clear!</em>';
    $('doneMotes').textContent = game.motes.filter(m => m.taken).length + ' / ' + game.motes.length;
    $('doneBonus').textContent = bonus; $('doneScore').textContent = game.score; $('doneTime').textContent = fmtTime(game.levelTime);
    $('doneFlavor').textContent = LEVELS[game.levelIndex + 1].name + ' awaits — ' + LEVELS[game.levelIndex + 1].subtitle + '.';
    setState('levelComplete');
  }
}
function update(dt) {
  game.time += dt; game.levelTime += dt;
  game.intro = Math.max(0, game.intro - dt); game.flash = Math.max(0, game.flash - dt);
  updatePlatforms(dt); updatePlayer(dt); updateEnemies(dt);
  // ambient life, themed per level: pollen / ash & embers / snow-sparkle
  if (Math.random() < dt * 6 && game.particles.length < 90) {
    const L = LEVELS[game.levelIndex];
    const cfg = L.ambient === 'ash' ? { colors: ['#9a8ab0', '#ff8a3d', '#ffd166'], vy: -22, size: 2.4, life: 2.6 }
      : L.ambient === 'snow' ? { colors: ['#cfe8ff', '#ffffff', '#6ee7ff'], vy: 26, size: 2.2, life: 3 }
      : { colors: ['#fff3b0', '#ffd166', '#ffffff'], vy: -6, size: 2.4, life: 2.4 };
    game.particles.push({ x: game.camX + Math.random() * VIEW_W, y: 110 + Math.random() * 360, vx: (Math.random() - 0.5) * 22, vy: cfg.vy + (Math.random() - 0.5) * 12, life: cfg.life, max: cfg.life, size: cfg.size * (0.7 + Math.random() * 0.6), color: cfg.colors[Math.floor(Math.random() * cfg.colors.length)], grav: 0, shape: 'dot', ambient: true });
  }
  for (const pt of game.particles) { pt.life -= dt; pt.vy += (pt.grav || 0) * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; }
  game.particles = game.particles.filter(pt => pt.life > 0);
  for (const f of game.floaters) { f.life -= dt; f.y -= 34 * dt; }
  game.floaters = game.floaters.filter(f => f.life > 0);
  for (const g of game.dashTrail) g.life -= dt;
  game.dashTrail = game.dashTrail.filter(g => g.life > 0);
  const targetX = clamp(game.player.x + game.player.w / 2 - VIEW_W / 2, 0, Math.max(0, game.width * TILE - VIEW_W));
  game.camX = lerp(game.camX, targetX, 1 - Math.pow(0.0015, dt));
  game.camY = clamp(game.player.y - VIEW_H * 0.55, 0, Math.max(0, ROWS * TILE - VIEW_H));
  game.shake = Math.max(0, game.shake - dt * 26);
  updateHUD();
}

// ---------- Drawing ----------
// Storybook ink-and-glow renderer. Display-only: reads game state, never
// writes physics, scoring or layout state.
const INK = '#241536';
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
function circle(x, y, r, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function ellipse(x, y, rx, ry, fill, rot = 0) { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); }
function groundShadow(cx, feetY, maxW = 26) {
  const ty0 = Math.floor((feetY + 2) / TILE);
  for (let dy = 0; dy < 5; dy++) {
    if (tileAt(Math.floor(cx / TILE), ty0 + dy) === '#' || tileAt(Math.floor(cx / TILE), ty0 + dy) === '=') {
      const dist = (ty0 + dy) * TILE - feetY;
      ellipse(cx - game.camX, (ty0 + dy) * TILE - game.camY + 3, maxW * clamp(1 - dist * 0.002, 0.45, 1), 4.5, 'rgba(20,10,35,' + clamp(0.34 - dist * 0.0022, 0.06, 0.34) + ')');
      return;
    }
  }
}
function ridge(factor, color, base, amp, seed) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, VIEW_H);
  for (let x = 0; x <= VIEW_W; x += 20) {
    const wx = x + game.camX * factor;
    ctx.lineTo(x, base + Math.sin(wx * 0.011 + seed) * amp + Math.sin(wx * 0.029 + seed * 2) * amp * 0.45);
  }
  ctx.lineTo(VIEW_W, VIEW_H); ctx.closePath(); ctx.fill();
}
function drawBackground(L) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, L.sky[0]); g.addColorStop(0.55, L.sky[1]); g.addColorStop(1, L.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // celestial body: sun / ember moon / pale moon
  const cx = 790 - (game.camX * 0.02) % 200, cy = 92;
  const flicker = L.theme === 'ember' ? 1 + Math.sin(game.time * 7) * 0.04 : 1;
  ctx.save();
  const halo = ctx.createRadialGradient(cx, cy, 20, cx, cy, 76 * flicker);
  halo.addColorStop(0, rgba(L.sun, 0.5)); halo.addColorStop(1, rgba(L.sun, 0));
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, 76 * flicker, 0, Math.PI * 2); ctx.fill();
  circle(cx, cy, 33 * flicker, L.sun);
  if (L.theme === 'crystal') { ctx.fillStyle = 'rgba(160,170,210,.5)'; circle(cx - 10, cy - 6, 6, 'rgba(160,170,210,.5)'); circle(cx + 11, cy + 9, 4.5, 'rgba(160,170,210,.45)'); circle(cx + 4, cy - 14, 3.5, 'rgba(160,170,210,.4)'); }
  else { ctx.fillStyle = 'rgba(255,255,255,.55)'; circle(cx - 11, cy - 9, 5, 'rgba(255,255,255,.55)'); circle(cx + 13, cy + 8, 4, 'rgba(255,255,255,.45)'); }
  ctx.restore();
  // stars (ember / crystal)
  if (game.levelIndex > 0) {
    for (let i = 0; i < 60; i++) {
      const sx = ((hash(i, 7) * (VIEW_W + 200) - game.camX * 0.08) % (VIEW_W + 40) + VIEW_W + 40) % (VIEW_W + 40) - 20;
      const sy = hash(i, 3) * 230 + 8, tw = 0.35 + 0.65 * Math.abs(Math.sin(game.time * 2 + i));
      ctx.globalAlpha = tw; ctx.fillStyle = '#ffffff';
      if (hash(i, 11) > 0.85) { ctx.fillRect(sx - 1, sy - 5, 2, 10); ctx.fillRect(sx - 5, sy - 1, 10, 2); }
      else ctx.fillRect(sx, sy, 2.4, 2.4);
    }
    ctx.globalAlpha = 1;
  }
  // aurora ribbons (crystal night)
  if (L.theme === 'crystal') {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = ['rgba(46,196,182,.14)', 'rgba(110,231,255,.12)', 'rgba(255,107,157,.08)'][r];
      ctx.beginPath(); ctx.moveTo(0, 60 + r * 26);
      for (let x = 0; x <= VIEW_W; x += 24) ctx.lineTo(x, 60 + r * 26 + Math.sin((x + game.camX * 0.1) * 0.008 + game.time * 0.4 + r * 1.7) * 22);
      for (let x = VIEW_W; x >= 0; x -= 24) ctx.lineTo(x, 96 + r * 26 + Math.sin((x + game.camX * 0.1) * 0.008 + game.time * 0.4 + r * 1.7) * 22);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // clouds / smoke: meadow puffs, ember smoke, crystal mist
  if (L.theme === 'meadow' || L.theme === 'ember') {
    for (let i = 0; i < 5; i++) {
      const wx = hash(i, 21) * 2600 - game.camX * 0.15, sx = ((wx % (VIEW_W + 300)) + VIEW_W + 300) % (VIEW_W + 300) - 150;
      const sy = 52 + hash(i, 22) * 90, w = 90 + hash(i, 23) * 70;
      ctx.fillStyle = L.cloud;
      ctx.beginPath(); ctx.ellipse(sx, sy, w * 0.5, 13, 0, 0, Math.PI * 2); ctx.ellipse(sx - w * 0.3, sy + 4, w * 0.3, 10, 0, 0, Math.PI * 2); ctx.ellipse(sx + w * 0.32, sy + 3, w * 0.32, 11, 0, 0, Math.PI * 2); ctx.fill();
      if (L.theme === 'meadow') { ctx.fillStyle = 'rgba(255,180,120,.35)'; ctx.beginPath(); ctx.ellipse(sx, sy + 6, w * 0.45, 8, 0, 0, Math.PI); ctx.fill(); }
    }
  }
  // parallax ridges + silhouettes
  ridge(0.18, L.far, 398, 42, 1.3);
  ridge(0.36, L.mid, 452, 30, 4.1);
  const step = L.silhouette === 'crystal' ? 165 : 128;
  for (let wx = Math.floor((game.camX * 0.7) / step) * step; wx < game.camX * 0.7 + VIEW_W + step; wx += step) {
    const sx = wx - game.camX * 0.7, h = 44 + hash(wx, 1) * 44, sy = 478;
    ctx.fillStyle = L.mid;
    if (L.silhouette === 'pine') {
      ctx.fillRect(sx + 8, sy - h * 0.4, 7, h * 0.4);
      for (let t = 0; t < 3; t++) { const ty = sy - h * 0.3 - t * h * 0.22, tw = 20 - t * 4; ctx.beginPath(); ctx.moveTo(sx + 11, ty - 22); ctx.lineTo(sx + 11 - tw, ty); ctx.lineTo(sx + 11 + tw, ty); ctx.closePath(); ctx.fill(); }
    } else if (L.silhouette === 'spire') {
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 9, sy - h * 0.6); ctx.lineTo(sx + 13, sy - h); ctx.lineTo(sx + 18, sy - h * 0.55); ctx.lineTo(sx + 24, sy); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,138,61,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx + 13, sy - h); ctx.lineTo(sx + 11, sy - h * 0.55); ctx.stroke();
    } else {
      for (let c = 0; c < 3; c++) { const ox = sx + c * 14 - 8, ch = h * (0.55 + hash(wx + c, 2) * 0.45); ctx.beginPath(); ctx.moveTo(ox, sy); ctx.lineTo(ox + 7, sy - ch); ctx.lineTo(ox + 14, sy); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(110,231,255,.6)'; ctx.beginPath(); ctx.moveTo(ox + 7, sy - ch); ctx.lineTo(ox + 10, sy - ch + 12); ctx.lineTo(ox + 4, sy - ch + 12); ctx.closePath(); ctx.fill(); ctx.fillStyle = L.mid; }
    }
  }
  // low fog band
  ctx.fillStyle = L.fog; ctx.fillRect(0, 400, VIEW_W, 140);
}
function drawTile(x, y, ch, L) {
  const sx = x * TILE - game.camX, sy = y * TILE - game.camY;
  if (sx < -TILE || sx > VIEW_W || sy < -TILE || sy > VIEW_H) return;
  const r = hash(x, y), r2 = hash(x * 3 + 1, y * 7 + 2);
  if (ch === '#') {
    const aboveAir = tileAt(x, y - 1) !== '#', belowAir = tileAt(x, y + 1) !== '#';
    ctx.fillStyle = L.tileBody; ctx.fillRect(sx, sy, TILE, TILE);
    ctx.fillStyle = 'rgba(20,10,35,.18)'; ctx.fillRect(sx, sy + TILE - 7, TILE, 7);
    ctx.fillStyle = 'rgba(20,10,35,.12)'; ctx.fillRect(sx, sy, 4, TILE);
    // stratified speckles + one light stone
    ctx.fillStyle = L.tileDark; ctx.fillRect(sx + 5 + r * 14, sy + 18 + r * 8, 4, 3); ctx.fillRect(sx + 18 - r * 8, sy + 25, 3, 3);
    ctx.fillStyle = L.rockLight; ctx.fillRect(sx + 6 + r2 * 18, sy + 13 + r2 * 10, 3, 3);
    // exposed underside tapers into a rock point
    if (belowAir) {
      ctx.fillStyle = L.tileDark; ctx.beginPath(); ctx.moveTo(sx + 4, sy + TILE); ctx.lineTo(sx + TILE - 4, sy + TILE); ctx.lineTo(sx + 16, sy + TILE + 12); ctx.closePath(); ctx.fill();
      if (L.theme === 'meadow' && r2 > 0.6) { ctx.strokeStyle = L.grassDark; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx + 10, sy + TILE); ctx.quadraticCurveTo(sx + 8 + Math.sin(game.time * 2 + x) * 2, sy + TILE + 7, sx + 12, sy + TILE + 11); ctx.stroke(); }
    }
    // top surface, per level material
    if (aboveAir) {
      ctx.fillStyle = L.tileTop; ctx.fillRect(sx, sy, TILE, 11);
      ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(sx, sy, TILE, 3);
      ctx.strokeStyle = 'rgba(36,21,54,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx, sy + 1); ctx.lineTo(sx + TILE, sy + 1); ctx.stroke();
      if (L.theme === 'meadow') {
        ctx.strokeStyle = L.grassDark; ctx.lineWidth = 2; ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) { const bx = sx + 5 + i * 11 + r * 3, sway = Math.sin(game.time * 2.2 + x * 1.3 + i) * 1.6; ctx.beginPath(); ctx.moveTo(bx, sy + 2); ctx.quadraticCurveTo(bx + sway, sy - 3, bx + sway * 1.6, sy - 6); ctx.stroke(); }
        if (r2 > 0.78) { circle(sx + 8 + r2 * 14, sy - 1, 2.6, L.flower); circle(sx + 8 + r2 * 14, sy - 1, 1.1, '#fff3b0'); }
      } else if (L.theme === 'ember') {
        ctx.strokeStyle = 'rgba(20,10,35,.6)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(sx + 4 + r * 10, sy + 4); ctx.lineTo(sx + 14 + r * 8, sy + 9); ctx.stroke();
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; circle(sx + 8 + r * 16, sy + 6, 2.2, 'rgba(255,138,61,' + (0.6 + Math.sin(game.time * 6 + x) * 0.3) + ')'); ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.moveTo(sx + 6, sy); ctx.lineTo(sx + 13, sy); ctx.lineTo(sx + 9, sy + 8); ctx.closePath(); ctx.fill();
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; circle(sx + 22, sy + 5, 1.8, 'rgba(110,231,255,.8)'); ctx.restore();
      }
    }
  } else if (ch === '=') {
    // hanging vine platform
    ctx.fillStyle = L.tileTop; ctx.beginPath(); ctx.roundRect(sx, sy + 4, TILE, 11, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(36,21,54,.6)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(sx + 4, sy + 5, TILE - 8, 3);
    ctx.strokeStyle = L.grassDark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx + 6, sy + 15); ctx.quadraticCurveTo(sx + 5, sy + 21, sx + 8, sy + 24); ctx.moveTo(sx + 25, sy + 15); ctx.quadraticCurveTo(sx + 27, sy + 20, sx + 24, sy + 23); ctx.stroke();
    ctx.fillStyle = L.tileTop; ctx.beginPath(); ctx.ellipse(sx + 9, sy + 16, 4, 3, -0.5, 0, Math.PI * 2); ctx.ellipse(sx + 24, sy + 17, 4, 3, 0.5, 0, Math.PI * 2); ctx.fill();
  } else if (ch === '^') {
    // thorns / obsidian spikes / crystal shards — same hitbox, new material
    if (L.theme === 'crystal') {
      for (let i = 0; i < 3; i++) { const bx = sx + 2 + i * 11; ctx.fillStyle = L.tileTop; ctx.beginPath(); ctx.moveTo(bx, sy + TILE); ctx.lineTo(bx + 5, sy + 6 + (i % 2) * 6); ctx.lineTo(bx + 10, sy + TILE); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.beginPath(); ctx.moveTo(bx + 5, sy + 6 + (i % 2) * 6); ctx.lineTo(bx + 7, sy + TILE); ctx.lineTo(bx + 3, sy + TILE); ctx.closePath(); ctx.fill(); }
    } else if (L.theme === 'ember') {
      for (let i = 0; i < 4; i++) { const bx = sx + i * 8; ctx.fillStyle = '#2a1b3d'; ctx.beginPath(); ctx.moveTo(bx, sy + TILE); ctx.lineTo(bx + 4, sy + 10); ctx.lineTo(bx + 8, sy + TILE); ctx.closePath(); ctx.fill(); ctx.save(); ctx.globalCompositeOperation = 'lighter'; circle(bx + 4, sy + 11, 2, 'rgba(255,138,61,.9)'); ctx.restore(); }
    } else {
      for (let i = 0; i < 4; i++) { const bx = sx + i * 8; ctx.fillStyle = '#3d6b35'; ctx.beginPath(); ctx.moveTo(bx, sy + TILE); ctx.lineTo(bx + 4, sy + 12); ctx.lineTo(bx + 8, sy + TILE); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#7fbf5a'; ctx.beginPath(); ctx.moveTo(bx + 4, sy + 12); ctx.lineTo(bx + 5.5, sy + TILE); ctx.lineTo(bx + 2.5, sy + TILE); ctx.closePath(); ctx.fill(); }
      if (r > 0.5) circle(sx + 6 + r * 20, sy + 8, 3, L.flower);
    }
  }
}
function drawPlayer() {
  const p = game.player; if (!p) return;
  const sx = p.x - game.camX + p.w / 2, sy = p.y - game.camY + p.h;
  groundShadow(p.x + p.w / 2, p.y + p.h, 26);
  if (p.invuln > 0 && Math.floor(game.time * 14) % 2 === 0) ctx.globalAlpha = 0.35;
  const dashing = p.dashTimer > 0;
  const bob = p.onGround && Math.abs(p.vx) <= 20 ? Math.sin(game.time * 3) * 1.2 : 0;
  const squashY = p.landTimer > 0 ? 0.78 : !p.onGround ? clamp(1 - p.vy * 0.00012, 0.94, 1.1) : 1;
  const run = Math.abs(p.vx) > 20 && p.onGround ? Math.sin(p.runPhase) * 5 : 0;
  const legA = p.onGround ? Math.sin(p.runPhase) : 0.5, legB = p.onGround ? Math.sin(p.runPhase + Math.PI) : -0.4;
  ctx.save(); ctx.translate(sx, sy + bob); ctx.scale(p.face * (2 - squashY) * 0.5 + p.face * 0.5, squashY);
  if (dashing) ctx.rotate(-0.16);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // tail: fluffy, cream-tipped, wagging
  const wag = Math.sin(game.time * 6 + p.runPhase) * 3;
  ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(-10, -14); ctx.quadraticCurveTo(-20, -19 + run * 0.3, -23, -28 + wag); ctx.stroke();
  ctx.strokeStyle = '#ff8a3d'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-10, -14); ctx.quadraticCurveTo(-20, -19 + run * 0.3, -23, -28 + wag); ctx.stroke();
  ctx.strokeStyle = '#fff2d9'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-21, -23 + wag * 0.7); ctx.quadraticCurveTo(-22, -26 + wag, -23, -28 + wag); ctx.stroke();
  // legs
  ctx.strokeStyle = INK; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-5, -8); ctx.lineTo(-5 + legA * 5, p.onGround ? 0 : -3); ctx.moveTo(5, -8); ctx.lineTo(5 + legB * 5, p.onGround ? 0 : -3); ctx.stroke();
  ctx.strokeStyle = '#e86a2a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-5, -8); ctx.lineTo(-5 + legA * 5, p.onGround ? 0 : -3); ctx.moveTo(5, -8); ctx.lineTo(5 + legB * 5, p.onGround ? 0 : -3); ctx.stroke();
  // body
  ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.ellipse(0, -14, 11, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff2d9'; ctx.beginPath(); ctx.ellipse(2.5, -11, 6.5, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(36,21,54,.18)'; ctx.beginPath(); ctx.ellipse(-2, -8.5, 8, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  // head
  ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.arc(9, -24, 8.5, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  const earTilt = dashing ? -0.12 : Math.sin(game.time * 2.4) * 0.04;
  for (const [ex, ey, tipX, tipY] of [[3, -30, 2, -41], [12, -31, 15, -41]]) {
    ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(tipX + earTilt * 10, tipY); ctx.lineTo(ex + 7, ey + 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff9db8'; ctx.beginPath(); ctx.moveTo(ex + 2, ey); ctx.lineTo(tipX + earTilt * 10, tipY + 4); ctx.lineTo(ex + 5, ey + 1.5); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#fff2d9'; ctx.beginPath(); ctx.ellipse(12, -21.5, 4.6, 3.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff6b9d'; ctx.beginPath(); ctx.arc(16.4, -22.4, 1.9, 0, Math.PI * 2); ctx.fill();
  // eye (blinks) + cheek
  if (game.time % 3.4 < 0.12) { ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(10.5, -24.5); ctx.lineTo(14, -24.5); ctx.stroke(); }
  else { circle(12.4, -24.5, 2.2, INK); circle(13.1, -25.2, 0.8, '#ffffff'); }
  ctx.fillStyle = 'rgba(255,107,157,.45)'; ctx.beginPath(); ctx.arc(9.5, -21, 2.4, 0, Math.PI * 2); ctx.fill();
  // scarf streams with velocity
  const wind = clamp(-p.vx * 0.045, -9, 9) + Math.sin(game.time * 5) * 1.6;
  ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(5, -18); ctx.quadraticCurveTo(-3, -15 + wind * 0.4, -11 + wind * 0.5, -16 + wind); ctx.stroke();
  ctx.strokeStyle = '#2ec4b6'; ctx.lineWidth = 3.6; ctx.beginPath(); ctx.moveTo(5, -18); ctx.quadraticCurveTo(-3, -15 + wind * 0.4, -11 + wind * 0.5, -16 + wind); ctx.stroke();
  // wisp companion: Pip's light, orbiting her head
  const wa = game.time * 3.1, wx = 9 + Math.cos(wa) * 15, wy = -30 + Math.sin(wa) * 7;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const wg = ctx.createRadialGradient(wx, wy, 1, wx, wy, 13); wg.addColorStop(0, 'rgba(255,209,102,.85)'); wg.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = wg; ctx.beginPath(); ctx.arc(wx, wy, 13, 0, Math.PI * 2); ctx.fill();
  circle(wx, wy, 3.4, '#fff6c9');
  ctx.restore();
  ctx.restore();
  ctx.globalAlpha = 1;
}
function drawEnemy(e) {
  const sx = e.x - game.camX + e.w / 2, sy = e.y - game.camY + e.h;
  if (e.type !== 'flyer') groundShadow(e.x + e.w / 2, e.y + e.h, 22);
  ctx.save(); ctx.translate(sx, sy); ctx.scale(e.dir, 1);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (e.type === 'flyer') {
    // Dusk Moth: violet body, teal-dusted flapping wings, glowing antennae
    const flap = Math.sin(e.t * 14) * 9;
    ctx.fillStyle = '#c99bff';
    ctx.beginPath(); ctx.moveTo(-6, -13); ctx.quadraticCurveTo(-22, -25 + flap, -28, -8 + flap); ctx.quadraticCurveTo(-15, -8, -6, -8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, -13); ctx.quadraticCurveTo(22, -25 - flap, 28, -8 - flap); ctx.quadraticCurveTo(15, -8, 6, -8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(36,21,54,.5)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#2ec4b6'; circle(-18, -14 + flap * 0.6, 2.2, '#2ec4b6'); circle(18, -14 - flap * 0.6, 2.2, '#2ec4b6');
    ctx.fillStyle = '#8e5bd6'; ctx.beginPath(); ctx.ellipse(0, -11, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#6b3fb8'; ctx.beginPath(); ctx.ellipse(-2, -7.5, 7, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(4, -17); ctx.quadraticCurveTo(8, -23, 11, -24); ctx.moveTo(8, -17); ctx.quadraticCurveTo(12, -22, 15, -22); ctx.stroke();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; circle(11, -24, 2, '#ffd166'); circle(15, -22, 2, '#ffd166'); ctx.restore();
    circle(6, -13, 2.3, INK); circle(6.8, -13.8, 0.8, '#ffffff');
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.moveTo(11, -11); ctx.lineTo(17.5, -10); ctx.lineTo(11, -8.6); ctx.closePath(); ctx.fill();
  } else if (e.type === 'spiky') {
    // Bramble Urchin: dark plum thorn-ball — never stomp me
    const pulse = 1 + Math.sin(e.t * 6) * 0.04;
    ctx.fillStyle = '#3d2b52';
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + e.t * 0.8; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 11 * pulse, -12 + Math.sin(a) * 11 * pulse); ctx.lineTo(Math.cos(a) * 19 * pulse, -12 + Math.sin(a) * 19 * pulse); ctx.lineTo(Math.cos(a + 0.35) * 11 * pulse, -12 + Math.sin(a + 0.35) * 11 * pulse); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = '#5b3f7a'; ctx.beginPath(); ctx.arc(0, -12, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.arc(-4, -17, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(5, -14, 3.6, 0, Math.PI * 2); ctx.fill();
    circle(6, -14, 1.9, '#ff5d6c'); circle(6.7, -14.7, 0.7, '#ffffff');
    ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(2, -19.5); ctx.lineTo(9, -18.5); ctx.stroke();
  } else {
    // Moss Grub: slug body, leaf shell, stalk eyes
    const wob = Math.sin(e.t * 10) * 2, squash = 1 + Math.sin(e.t * 10) * 0.05;
    ctx.strokeStyle = INK; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-6, -3); ctx.lineTo(-6 + wob, 0); ctx.moveTo(6, -3); ctx.lineTo(6 - wob, 0); ctx.stroke();
    ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-6, -3); ctx.lineTo(-6 + wob, 0); ctx.moveTo(6, -3); ctx.lineTo(6 - wob, 0); ctx.stroke();
    ctx.fillStyle = '#a06a3a'; ctx.beginPath(); ctx.ellipse(0, -11, 12, 10 * squash, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#c98d4f'; ctx.beginPath(); ctx.ellipse(3, -8.5, 7.5, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    // leaf shell
    ctx.fillStyle = '#5da24e'; ctx.beginPath(); ctx.moveTo(-10, -20); ctx.quadraticCurveTo(-2, -30, 8, -22); ctx.quadraticCurveTo(2, -19, -10, -20); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
    // stalk eyes
    ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-4, -19); ctx.lineTo(-4 + Math.sin(e.t * 6) * 1.5, -25); ctx.moveTo(4, -19); ctx.lineTo(4 - Math.sin(e.t * 6) * 1.5, -25); ctx.stroke();
    circle(-4 + Math.sin(e.t * 6) * 1.5, -26, 3.1, '#ffd166'); circle(4 - Math.sin(e.t * 6) * 1.5, -26, 3.1, '#ffd166');
    circle(-3.4 + Math.sin(e.t * 6) * 1.5, -26, 1.5, INK); circle(4.6 - Math.sin(e.t * 6) * 1.5, -26, 1.5, INK);
    circle(6, -12, 4, '#fff'); circle(7, -12, 2, INK);
    circle(12, -10, 2.2, '#ff6b9d');
  }
  ctx.restore();
}
function drawCollectibles() {
  for (const m of game.motes) if (!m.taken) {
    const sx = m.x - game.camX, sy = m.y - game.camY + Math.sin(game.time * 3 + m.phase) * 3, r = 7 + Math.sin(game.time * 4 + m.phase) * 1.5;
    ctx.save(); ctx.translate(sx, sy); ctx.globalCompositeOperation = 'lighter';
    const hg = ctx.createRadialGradient(0, 0, 1, 0, 0, 20); hg.addColorStop(0, 'rgba(255,209,102,.55)'); hg.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(game.time * 1.6 + m.phase);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.65, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.65, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#fff6c9'; ctx.beginPath(); ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // orbiting spark
    const oa = game.time * 4 + m.phase;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; circle(sx + Math.cos(oa) * 13, sy + Math.sin(oa) * 13, 2, '#fff6c9'); ctx.restore();
  }
  for (const h of game.heartsP) if (!h.taken) {
    const sx = h.x - game.camX, sy = h.y - game.camY + Math.sin(game.time * 2.6 + h.phase) * 3, s = 9 * (1 + Math.sin(game.time * 3.4 + h.phase) * 0.08);
    ctx.save(); ctx.translate(sx, sy); ctx.globalCompositeOperation = 'lighter';
    const hg = ctx.createRadialGradient(0, 0, 1, 0, 0, 19); hg.addColorStop(0, 'rgba(255,107,157,.5)'); hg.addColorStop(1, 'rgba(255,107,157,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(sx, sy); ctx.fillStyle = '#ff6b9d';
    ctx.beginPath(); ctx.moveTo(0, s); ctx.bezierCurveTo(-s * 1.3, -s * 0.2, -s * 0.6, -s, 0, -s * 0.35); ctx.bezierCurveTo(s * 0.6, -s, s * 1.3, -s * 0.2, 0, s); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(-s * 0.38, -s * 0.45, s * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  for (const c of game.checkpoints) {
    const sx = c.x - game.camX, sy = c.y - game.camY;
    // lantern post: grey and dim until lit, then teal and pulsing
    ctx.fillStyle = '#5d4a68'; ctx.fillRect(sx - 6, sy - 3, 12, 4);
    ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 50); ctx.stroke();
    ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 50); ctx.stroke();
    if (c.on) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const hg = ctx.createRadialGradient(sx, sy - 56, 2, sx, sy - 56, 30 + Math.sin(game.time * 3) * 4); hg.addColorStop(0, 'rgba(46,196,182,.55)'); hg.addColorStop(1, 'rgba(46,196,182,0)');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(sx, sy - 56, 34, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = c.on ? '#2ec4b6' : '#9aa3b8'; ctx.beginPath(); ctx.roundRect(sx - 7, sy - 62, 14, 13, 3); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = c.on ? '#eafffb' : '#c8cdd9'; ctx.beginPath(); ctx.roundRect(sx - 4, sy - 59, 8, 7, 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx - 8, sy - 62); ctx.lineTo(sx + 8, sy - 62); ctx.stroke();
  }
  // goal: great lantern arch with a rising light pillar
  const gx = game.goal.x - game.camX, gy = game.goal.y - game.camY;
  ctx.save(); ctx.translate(gx, gy);
  const pulse = 1 + Math.sin(game.time * 3) * 0.06;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const pillar = ctx.createLinearGradient(0, -110, 0, 0); pillar.addColorStop(0, 'rgba(110,231,255,0)'); pillar.addColorStop(1, 'rgba(110,231,255,' + (0.28 + Math.sin(game.time * 3) * 0.08) + ')');
  ctx.fillStyle = pillar; ctx.fillRect(-13, -110, 26, 110);
  ctx.restore();
  for (const px of [-20, 20]) {
    ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, -56); ctx.stroke();
    ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, -56); ctx.stroke();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(px, -60, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-20, -56); ctx.quadraticCurveTo(0, -78, 20, -56); ctx.stroke();
  ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(-20, -56); ctx.quadraticCurveTo(0, -78, 20, -56); ctx.stroke();
  ctx.fillStyle = 'rgba(110,231,255,.22)'; ctx.beginPath(); ctx.ellipse(0, -32, 15 * pulse, 28, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6ee7ff'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.ellipse(0, -32, 17 * pulse, 30, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.8;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(0, -32, 8 + i * 4, 14 + i * 5, 0, game.time * (1 + i * 0.3), game.time * (1 + i * 0.3) + 3.6); ctx.stroke(); }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const eg = ctx.createRadialGradient(0, -68, 1, 0, -68, 14); eg.addColorStop(0, 'rgba(255,209,102,.9)'); eg.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(0, -68, 14, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  circle(0, -68, 4.5 + Math.sin(game.time * 4) * 1.2, '#fff6c9');
  ctx.restore();
}
function drawPlatforms() {
  const L = LEVELS[game.levelIndex];
  for (const p of game.platforms) {
    // visual bob only — the hitbox stays at p.px / p.py
    const sx = p.px - game.camX, sy = p.py - game.camY + Math.sin(game.time * 2 + p.px * 0.01) * 2;
    ctx.fillStyle = L.tileTop; ctx.beginPath(); ctx.roundRect(sx, sy, p.w * TILE, 14, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(36,21,54,.6)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(sx + 5, sy + 3, p.w * TILE - 10, 3);
    // floating islet underside + crystal root glow
    ctx.fillStyle = L.tileBody; ctx.beginPath(); ctx.moveTo(sx + 4, sy + 14); ctx.lineTo(sx + p.w * TILE - 4, sy + 14); ctx.lineTo(sx + p.w * TILE / 2, sy + 26); ctx.closePath(); ctx.fill();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba(L.accent, 0.35); ctx.beginPath(); ctx.moveTo(sx + p.w * TILE / 2 - 4, sy + 18); ctx.lineTo(sx + p.w * TILE / 2 + 4, sy + 18); ctx.lineTo(sx + p.w * TILE / 2, sy + 27); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(sx + p.w * TILE / 2, sy + 7, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
  }
}
function drawParticles() {
  for (const pt of game.particles) {
    const a = clamp(pt.life / pt.max, 0, 1);
    const sx = pt.x - game.camX, sy = pt.y - game.camY;
    if (pt.shape === 'ring') {
      ctx.globalAlpha = a * 0.8; ctx.strokeStyle = pt.color; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(sx, sy, pt.size + (1 - a) * 26, 0, Math.PI * 2); ctx.stroke();
    } else if (pt.shape === 'spark') {
      ctx.globalAlpha = pt.ambient ? 0.55 * a : a; ctx.fillStyle = pt.color;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(pt.life * 5); ctx.fillRect(-pt.size, -1.5, pt.size * 2, 3); ctx.restore();
    } else {
      ctx.globalAlpha = pt.ambient ? 0.6 * a : a;
      if (pt.ambient) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(sx, sy, pt.size * a + 0.5, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
      else { ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(sx, sy, pt.size * a + 0.5, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  ctx.globalAlpha = 1;
  ctx.font = '700 16px Georgia, "Segoe UI", serif'; ctx.textAlign = 'center';
  for (const f of game.floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1); ctx.fillStyle = f.color;
    ctx.strokeStyle = 'rgba(20,14,40,.75)'; ctx.lineWidth = 4;
    const sx = f.x - game.camX, sy = f.y - game.camY;
    ctx.strokeText(f.text, sx, sy); ctx.fillText(f.text, sx, sy);
  }
  ctx.globalAlpha = 1;
}
function drawDashTrail() {
  for (const g of game.dashTrail) {
    const a = clamp(g.life / g.max, 0, 1) * 0.5;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(g.x - game.camX + 13, g.y - game.camY + 30); ctx.scale(g.face, 1);
    ctx.fillStyle = '#2ec4b6'; ctx.beginPath(); ctx.ellipse(0, -14, 11, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(9, -24, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, -14, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
function drawForeground(L) {
  // fast parallax blades / shards at the bottom edge — pure silhouette
  ctx.fillStyle = 'rgba(36,21,54,.85)';
  const step = 84;
  for (let wx = Math.floor((game.camX * 1.15) / step) * step; wx < game.camX * 1.15 + VIEW_W + step; wx += step) {
    const sx = wx - game.camX * 1.15, h = 26 + hash(wx, 5) * 24, sway = Math.sin(game.time * 1.6 + wx * 0.05) * 3;
    if (L.theme === 'crystal') {
      ctx.beginPath(); ctx.moveTo(sx, VIEW_H); ctx.lineTo(sx + 7, VIEW_H - h); ctx.lineTo(sx + 14, VIEW_H); ctx.closePath(); ctx.fill();
    } else {
      for (let b = -1; b <= 1; b++) { ctx.beginPath(); ctx.moveTo(sx + b * 9 - 3, VIEW_H); ctx.quadraticCurveTo(sx + b * 9 + sway, VIEW_H - h * 0.6, sx + b * 9 + sway * 1.6, VIEW_H - h); ctx.lineTo(sx + b * 9 + 3, VIEW_H); ctx.closePath(); ctx.fill(); }
    }
  }
}
function drawLighting() {
  const p = game.player;
  if (p) {
    const sx = p.x - game.camX + p.w / 2, sy = p.y - game.camY + p.h / 2;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const lg = ctx.createRadialGradient(sx, sy, 10, sx, sy, 230);
    lg.addColorStop(0, 'rgba(255,209,102,.22)'); lg.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(sx, sy, 230, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.78);
  vg.addColorStop(0, 'rgba(20,10,35,0)'); vg.addColorStop(1, 'rgba(20,10,35,.38)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (game.flash > 0) { ctx.fillStyle = rgba(game.flashColor, clamp(game.flash / 0.35, 0, 1) * 0.32); ctx.fillRect(0, 0, VIEW_W, VIEW_H); }
}
function drawIntroBanner() {
  if (game.state !== 'playing' || game.intro <= 0) return;
  const a = clamp(Math.min((2.4 - game.intro) / 0.4, game.intro / 0.8), 0, 1);
  const L = LEVELS[game.levelIndex];
  ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center';
  ctx.font = '800 36px Georgia, "Segoe UI", serif';
  ctx.strokeStyle = 'rgba(20,10,35,.85)'; ctx.lineWidth = 6;
  ctx.strokeText((game.levelIndex + 1) + ' · ' + L.name, VIEW_W / 2, 118);
  ctx.fillStyle = '#fff6e3'; ctx.fillText((game.levelIndex + 1) + ' · ' + L.name, VIEW_W / 2, 118);
  ctx.font = 'italic 17px Georgia, "Segoe UI", serif'; ctx.lineWidth = 4;
  ctx.strokeText(L.subtitle, VIEW_W / 2, 146); ctx.fillStyle = '#ffd166'; ctx.fillText(L.subtitle, VIEW_W / 2, 146);
  ctx.strokeStyle = 'rgba(255,209,102,.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(VIEW_W / 2 - 120, 160); ctx.lineTo(VIEW_W / 2 + 120, 160); ctx.stroke();
  ctx.restore();
}
function render() {
  const L = LEVELS[game.levelIndex];
  ctx.save();
  if (game.shake > 0) ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  drawBackground(L);
  for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < game.width; tx++) { const ch = game.grid[ty][tx]; if (ch !== '.') drawTile(tx, ty, ch, L); }
  drawPlatforms(); drawCollectibles();
  for (const e of game.enemies) if (e.alive) drawEnemy(e);
  drawDashTrail(); drawPlayer(); drawParticles();
  drawForeground(L); drawLighting(); drawIntroBanner();
  ctx.restore();
}

// ---------- Flow ----------
function startGame() { AudioSys.init(); AudioSys.click(); game.score = 0; game.totalMotes = 0; game.totalTime = 0; loadLevel(0, false); setState('playing'); AudioSys.startMusic(); }
function nextLevel() { AudioSys.init(); AudioSys.click(); loadLevel(game.levelIndex + 1); setState('playing'); }
function restartLevel() { AudioSys.init(); AudioSys.click(); game.score = game.scoreAtLevelStart; loadLevel(game.levelIndex); setState('playing'); }
function goMenu() { AudioSys.click(); loadLevel(0, false); game.score = 0; setState('menu'); }
function togglePause() {
  if (game.state === 'playing') { setState('paused'); $('pauseHint').textContent = LEVELS[game.levelIndex].name + ' · ' + fmtTime(game.levelTime) + ' · Score ' + game.score; }
  else if (game.state === 'paused') setState('playing');
}
$('startBtn').onclick = startGame; $('nextBtn').onclick = nextLevel; $('againBtn').onclick = startGame;
$('retryBtn').onclick = restartLevel; $('resumeBtn').onclick = togglePause;
$('pauseBtn').onclick = () => { AudioSys.init(); togglePause(); };
$('restartBtn').onclick = () => { if (game.state === 'playing' || game.state === 'paused') restartLevel(); };
$('muteBtn').onclick = () => { AudioSys.init(); AudioSys.toggleMute(); };
$('pauseRestartBtn').onclick = restartLevel; $('pauseMenuBtn').onclick = goMenu;
$('doneMenuBtn').onclick = goMenu; $('overMenuBtn').onclick = goMenu; $('winMenuBtn').onclick = goMenu;

// ---------- Main loop ----------
loadLevel(0, false); setState('menu');
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 1 / 30); last = now;
  if (game.state === 'playing') update(dt);
  else if (game.state === 'menu') { game.time += dt; game.particles = game.particles.filter(pt => { pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; return pt.life > 0; }); }
  render();
}
requestAnimationFrame(frame);
// Machine-readable visual contract: the renderer and probes read the same data.
function visualContract() {
  return {
    ink: INK,
    roles: { player: '#ff8a3d', light: '#ffd166', safe: '#2ec4b6', danger: '#ff5d6c', reward: '#ff6b9d' },
    levels: LEVELS.map(l => ({ name: l.name, theme: l.theme, ambient: l.ambient, silhouette: l.silhouette, accent: l.accent }))
  };
}
if (typeof window !== 'undefined') window.GlimmerDebug = { game, LEVELS, loadLevel, setState, startGame, visualContract };


