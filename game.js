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
    invuln: 0, landTimer: 0, wasGround: false, standingPlat: null,
    dashAvailable: true, dashTimer: 0, dashDir: 1
  });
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
  game.hearts--; AudioSys.hurt(); game.shake = 8;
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
  } else if (game.jumpBuffered > 0 && L.doubleJump && p.jumps === 1) {
    p.vy = -660; game.jumpBuffered = 0; p.jumps = 2; p.dashTimer = 0; AudioSys.double();
    burst(p.x + p.w / 2, p.y + p.h, 10, ['#2ec4b6', '#ffffff', '#ffd166'], 150, 3, 200, 0.4);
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
    game.hearts--; AudioSys.hurt(); updateHUD();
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
  game.score += bonus; AudioSys.goal();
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
  updatePlatforms(dt); updatePlayer(dt); updateEnemies(dt);
  // ambient fireflies
  if (Math.random() < dt * 6 && game.particles.length < 90) {
    const L = LEVELS[game.levelIndex];
    game.particles.push({ x: game.camX + Math.random() * VIEW_W, y: 120 + Math.random() * 340, vx: (Math.random() - 0.5) * 24, vy: (Math.random() - 0.5) * 18, life: 2.2, max: 2.2, size: 2, color: L.tileTop, grav: 0, shape: 'dot', ambient: true });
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
function drawBackground(L) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, L.sky[0]); g.addColorStop(0.6, L.sky[1]); g.addColorStop(1, L.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // celestial body
  const cx = 790 - (game.camX * 0.02) % 200, cy = 92;
  ctx.save(); ctx.globalAlpha = 0.9;
  ctx.fillStyle = game.levelIndex === 2 ? '#f4f1de' : '#fff3b0';
  ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  // stars (night / ember)
  if (game.levelIndex > 0) {
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 46; i++) { const sx = (hash(i, 7) * (VIEW_W + 200) - game.camX * 0.08) % (VIEW_W + 40) - 20; const sy = hash(i, 3) * 220 + 8; const tw = 0.4 + 0.6 * Math.abs(Math.sin(game.time * 2 + i)); ctx.globalAlpha = tw; ctx.fillRect(sx, sy, 2.5, 2.5); }
    ctx.globalAlpha = 1;
  }
  // parallax hills
  for (const [factor, color, base, amp] of [[0.25, L.far, 430, 46], [0.5, L.mid, 480, 34]]) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, VIEW_H);
    for (let x = 0; x <= VIEW_W; x += 24) { const wx = x + game.camX * factor; ctx.lineTo(x, base + Math.sin(wx * 0.011) * amp + Math.sin(wx * 0.027) * amp * 0.4); }
    ctx.lineTo(VIEW_W, VIEW_H); ctx.closePath(); ctx.fill();
  }
  // silhouettes: trees / crystals
  const step = game.levelIndex === 2 ? 170 : 130;
  for (let wx = Math.floor((game.camX * 0.7) / step) * step; wx < game.camX * 0.7 + VIEW_W; wx += step) {
    const sx = wx - game.camX * 0.7, h = 46 + hash(wx, 1) * 42, sy = 470;
    ctx.fillStyle = L.mid;
    if (game.levelIndex === 2) { ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 11, sy - h); ctx.lineTo(sx + 22, sy); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(110,231,255,.55)'; ctx.beginPath(); ctx.moveTo(sx + 11, sy - h); ctx.lineTo(sx + 15, sy - h + 14); ctx.lineTo(sx + 7, sy - h + 14); ctx.closePath(); ctx.fill(); }
    else { ctx.fillRect(sx + 8, sy - h * 0.45, 7, h * 0.45); ctx.beginPath(); ctx.arc(sx + 11, sy - h * 0.6, 17 + hash(wx, 2) * 8, 0, Math.PI * 2); ctx.fill(); }
  }
}
function drawTile(x, y, ch, L) {
  const sx = x * TILE - game.camX, sy = y * TILE - game.camY;
  if (sx < -TILE || sx > VIEW_W || sy < -TILE || sy > VIEW_H) return;
  if (ch === '#') {
    ctx.fillStyle = L.tileBody; ctx.fillRect(sx, sy, TILE, TILE);
    ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(sx, sy + TILE - 6, TILE, 6);
    ctx.fillStyle = L.tileTop; ctx.fillRect(sx, sy, TILE, 10);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(sx, sy, TILE, 3);
    const r = hash(x, y);
    ctx.fillStyle = L.tileDark; ctx.fillRect(sx + 5 + r * 14, sy + 18 + r * 8, 4, 3); ctx.fillRect(sx + 18 - r * 8, sy + 24, 3, 3);
    if (r > 0.72 && game.levelIndex !== 1) { ctx.fillStyle = L.tileTop; ctx.beginPath(); ctx.arc(sx + 8 + r * 12, sy + 3, 3, 0, Math.PI * 2); ctx.fill(); }
  } else if (ch === '=') {
    ctx.fillStyle = L.tileTop; ctx.beginPath(); ctx.roundRect(sx, sy + 4, TILE, 10, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(sx + 3, sy + 5, TILE - 6, 3);
  } else if (ch === '^') {
    ctx.fillStyle = '#e8ecf4';
    for (let i = 0; i < 4; i++) { const bx = sx + i * 8; ctx.beginPath(); ctx.moveTo(bx, sy + TILE); ctx.lineTo(bx + 4, sy + 12); ctx.lineTo(bx + 8, sy + TILE); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = '#b8c2d4'; for (let i = 0; i < 4; i++) ctx.fillRect(sx + i * 8 + 4, sy + 12, 4, TILE - 12);
  }
}
function drawPlayer() {
  const p = game.player; if (!p) return;
  const sx = p.x - game.camX + p.w / 2, sy = p.y - game.camY + p.h;
  if (p.invuln > 0 && Math.floor(game.time * 14) % 2 === 0) ctx.globalAlpha = 0.35;
  const stretch = p.onGround ? (p.landTimer > 0 ? 0.82 : 1) : clamp(1 + p.vy * 0.00022, 0.92, 1.12);
  const run = Math.abs(p.vx) > 20 && p.onGround ? Math.sin(p.runPhase) * 5 : 0;
  void stretch;
  ctx.save(); ctx.translate(sx, sy); ctx.scale(p.face, 1);
  // tail
  const wag = Math.sin(game.time * 6 + p.runPhase) * 0.25;
  ctx.strokeStyle = '#ff8a3d'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-11, -14); ctx.quadraticCurveTo(-20, -20 + run * 0.4, -23, -28 + wag * 6); ctx.stroke();
  // legs
  ctx.strokeStyle = '#e86a2a'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-5, -8); ctx.lineTo(-5 + run, 0); ctx.moveTo(5, -8); ctx.lineTo(5 - run, 0); ctx.stroke();
  // body
  ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.ellipse(0, -14, 11, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff2d9'; ctx.beginPath(); ctx.ellipse(2, -11, 6.5, 5, 0, 0, Math.PI * 2); ctx.fill();
  // head
  ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.arc(9, -24, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(3, -30); ctx.lineTo(2, -41); ctx.lineTo(9, -33); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(12, -31); ctx.lineTo(15, -41); ctx.lineTo(18, -29); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(4, -33, 2.4, 0, Math.PI * 2); ctx.arc(15, -33, 2.4, 0, Math.PI * 2); ctx.fill();
  // eye + nose
  ctx.fillStyle = '#1d1530'; ctx.beginPath(); ctx.arc(12.5, -24.5, 2.1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff6b9d'; ctx.beginPath(); ctx.arc(17.5, -22, 2, 0, Math.PI * 2); ctx.fill();
  // scarf glow
  ctx.strokeStyle = '#2ec4b6'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(5, -18); ctx.quadraticCurveTo(-4, -15 + Math.sin(game.time * 5) * 1.5, -10, -16); ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;
}
function drawEnemy(e) {
  const sx = e.x - game.camX + e.w / 2, sy = e.y - game.camY + e.h;
  ctx.save(); ctx.translate(sx, sy); ctx.scale(e.dir, 1);
  if (e.type === 'flyer') {
    const flap = Math.sin(e.t * 14) * 9;
    ctx.fillStyle = '#8e5bd6'; ctx.beginPath(); ctx.ellipse(0, -11, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c99bff';
    ctx.beginPath(); ctx.moveTo(-6, -13); ctx.quadraticCurveTo(-22, -24 + flap, -27, -8 + flap); ctx.quadraticCurveTo(-15, -9, -6, -9); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, -13); ctx.quadraticCurveTo(22, -24 - flap, 27, -8 - flap); ctx.quadraticCurveTo(15, -9, 6, -9); ctx.fill();
    ctx.fillStyle = '#1d1530'; ctx.beginPath(); ctx.arc(6, -13, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.moveTo(11, -11); ctx.lineTo(17, -10); ctx.lineTo(11, -9); ctx.fill();
  } else if (e.type === 'spiky') {
    ctx.fillStyle = '#4a7c59'; ctx.beginPath(); ctx.arc(0, -12, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2f543d';
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + e.t; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 11, -12 + Math.sin(a) * 11); ctx.lineTo(Math.cos(a) * 19, -12 + Math.sin(a) * 19); ctx.lineTo(Math.cos(a + 0.35) * 11, -12 + Math.sin(a + 0.35) * 11); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(5, -14, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1d1530'; ctx.beginPath(); ctx.arc(6, -14, 1.8, 0, Math.PI * 2); ctx.fill();
  } else {
    const wob = Math.sin(e.t * 10) * 2;
    ctx.fillStyle = '#7a5a3a'; ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-6, -3); ctx.lineTo(-6 + wob, 0); ctx.moveTo(6, -3); ctx.lineTo(6 - wob, 0); ctx.stroke();
    ctx.fillStyle = '#a06a3a'; ctx.beginPath(); ctx.ellipse(0, -11, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(-4, -19, 3, 0, Math.PI * 2); ctx.arc(4, -19, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(6, -12, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1d1530'; ctx.beginPath(); ctx.arc(7, -12, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff6b9d'; ctx.beginPath(); ctx.arc(12, -10, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function drawCollectibles() {
  for (const m of game.motes) if (!m.taken) {
    const sx = m.x - game.camX, sy = m.y - game.camY + Math.sin(game.time * 3 + m.phase) * 3, r = 7 + Math.sin(game.time * 4 + m.phase) * 1.5;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(game.time * 1.6 + m.phase);
    ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 14; ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.65, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.65, 0); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#fff6c9'; ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  for (const h of game.heartsP) if (!h.taken) {
    const sx = h.x - game.camX, sy = h.y - game.camY + Math.sin(game.time * 2.6 + h.phase) * 3, s = 9;
    ctx.save(); ctx.translate(sx, sy); ctx.shadowColor = '#ff6b9d'; ctx.shadowBlur = 12; ctx.fillStyle = '#ff6b9d';
    ctx.beginPath(); ctx.moveTo(0, s); ctx.bezierCurveTo(-s * 1.3, -s * 0.2, -s * 0.6, -s, 0, -s * 0.35); ctx.bezierCurveTo(s * 0.6, -s, s * 1.3, -s * 0.2, 0, s); ctx.fill(); ctx.restore();
  }
  for (const c of game.checkpoints) {
    const sx = c.x - game.camX, sy = c.y - game.camY;
    ctx.strokeStyle = '#8a7a5a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 48); ctx.stroke();
    ctx.fillStyle = c.on ? '#2ec4b6' : 'rgba(255,255,255,.75)';
    ctx.beginPath(); ctx.moveTo(sx, sy - 48); ctx.lineTo(sx + 24, sy - 41 + Math.sin(game.time * 4) * 1.5); ctx.lineTo(sx, sy - 34); ctx.closePath(); ctx.fill();
    if (c.on) { ctx.fillStyle = 'rgba(46,196,182,.25)'; ctx.beginPath(); ctx.arc(sx, sy - 24, 14 + Math.sin(game.time * 3) * 3, 0, Math.PI * 2); ctx.fill(); }
  }
  // goal portal
  const gx = game.goal.x - game.camX, gy = game.goal.y - game.camY;
  ctx.save(); ctx.translate(gx, gy);
  const pulse = 1 + Math.sin(game.time * 3) * 0.06;
  ctx.shadowColor = '#6ee7ff'; ctx.shadowBlur = 22; ctx.strokeStyle = '#6ee7ff'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(0, -32, 18 * pulse, 32, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(110,231,255,.22)'; ctx.beginPath(); ctx.ellipse(0, -32, 14 * pulse, 27, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(0, -32, 8 + i * 4, 15 + i * 5, 0, game.time * (1 + i * 0.3), game.time * (1 + i * 0.3) + 3.6); ctx.stroke(); }
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, -64, 5 + Math.sin(game.time * 4) * 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawPlatforms() {
  for (const p of game.platforms) {
    const sx = p.px - game.camX, sy = p.py - game.camY;
    ctx.fillStyle = '#2ec4b6'; ctx.beginPath(); ctx.roundRect(sx, sy, p.w * TILE, 16, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(sx + 5, sy + 3, p.w * TILE - 10, 4);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(sx + p.w * TILE / 2, sy + 8, 3.5, 0, Math.PI * 2); ctx.fill();
  }
}
function drawParticles() {
  for (const pt of game.particles) {
    const a = clamp(pt.life / pt.max, 0, 1);
    ctx.globalAlpha = pt.ambient ? 0.55 * a : a; ctx.fillStyle = pt.color;
    const sx = pt.x - game.camX, sy = pt.y - game.camY;
    if (pt.shape === 'spark') { ctx.save(); ctx.translate(sx, sy); ctx.rotate(pt.life * 5); ctx.fillRect(-pt.size, -1.5, pt.size * 2, 3); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(sx, sy, pt.size * a + 0.5, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  ctx.font = '700 15px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
  for (const f of game.floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1); ctx.fillStyle = f.color;
    ctx.strokeStyle = 'rgba(20,14,40,.7)'; ctx.lineWidth = 3;
    const sx = f.x - game.camX, sy = f.y - game.camY;
    ctx.strokeText(f.text, sx, sy); ctx.fillText(f.text, sx, sy);
  }
  ctx.globalAlpha = 1;
}
function drawDashTrail() {
  for (const g of game.dashTrail) {
    const a = clamp(g.life / g.max, 0, 1) * 0.55;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(g.x - game.camX + 13, g.y - game.camY + 30); ctx.scale(g.face, 1);
    ctx.fillStyle = '#2ec4b6'; ctx.beginPath(); ctx.ellipse(0, -14, 11, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(9, -24, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, -14, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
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
if (typeof window !== 'undefined') window.GlimmerDebug = { game, LEVELS, loadLevel, setState, startGame };


