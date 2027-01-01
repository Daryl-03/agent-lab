// Headless smoke test: stub browser APIs, concatenate game scripts, drive states.
// Usage: node tools/smoke.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

// --- canvas 2d context stub ---
const gradient = { addColorStop() {} };
const ctxStub = new Proxy({}, {
  get(t, prop) {
    if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
    if (prop === 'measureText') return () => ({ width: 42 });
    if (prop === 'canvas') return canvasStub;
    if (typeof prop === 'string') return t[prop] !== undefined ? t[prop] : (() => {});
    return undefined;
  },
  set(t, prop, v) { t[prop] = v; return true; },
});
const canvasStub = {
  getContext: () => ctxStub,
  style: {},
  width: 960, height: 540,
  addEventListener() {},
};
const sndStub = { textContent: '', addEventListener() {} };

global.window = {
  addEventListener() {},
  innerWidth: 1280, innerHeight: 720,
  devicePixelRatio: 1,
};
global.document = {
  getElementById: id => (id === 'game' ? canvasStub : sndStub),
};
global.performance = { now: () => Date.now() };
global.requestAnimationFrame = () => {};
global.localStorage = { getItem: () => null, setItem() {} };

// --- load scripts into this scope ---
const src = ['audio.js', 'levels.js', 'game.js']
  .map(f => fs.readFileSync(path.join(root, f), 'utf8'))
  .join('\n;\n');

const driver = `
;(function test() {
  const log = (...a) => console.log('[smoke]', ...a);
  const step = 1 / 60;
  const run = (n, fn) => { for (let i = 0; i < n; i++) { if (fn) fn(i); update(step); render(); } };

  // menu
  run(120);
  log('menu ok, state =', state);

  // start -> intro -> play
  onPress('Enter');
  if (state !== ST.INTRO) throw new Error('expected INTRO, got ' + state);
  run(30);
  onPress('Space'); // skip intro
  if (state !== ST.PLAY) throw new Error('expected PLAY, got ' + state);
  log('level 1 loaded:', def.name, 'gems', gemsTotal, 'enemies', enemies.length);

  // run right, jumping periodically, for 25 simulated seconds
  keys.add('ArrowRight');
  run(1500, i => {
    if (i % 80 === 0) { jumpBufT = 0.14; jumpHeld = true; }
    if (i % 80 === 40) jumpHeld = false;
  });
  log('after 25s: x =', Math.round(P.x), 'y =', Math.round(P.y), 'hp =', hp, 'gems =', gemsGot, 'score =', score, 'state =', state);
  keys.delete('ArrowLeft'); keys.delete('ArrowRight');

  // pause / resume (only meaningful if still alive)
  if (state === ST.PLAY) {
    onPress('KeyP');
    if (state !== ST.PAUSE) throw new Error('pause failed');
    run(30);
    render();
    onPress('KeyP');
    if (state !== ST.PLAY) throw new Error('resume failed, state=' + state);
    log('pause/resume ok');
  } else {
    log('skipping pause test (state =', state + ')');
  }

  // force damage: drop player into the first spike/liquid column by teleporting below map
  if (state === ST.PLAY) {
    const hpBefore = hp;
    P.y = gh * TILE + 200; // void
    run(10);
    log('void fall: hp', hpBefore, '->', hp, 'state', state);
  }

  // normalize: if the blind run ended in game over, retry first
  if (state === ST.OVER) { onPress('Enter'); run(200); log('normalized from OVER ->', state); }

  // --- air dash regression tests ---
  if (state !== ST.PLAY) { onPress('Space'); run(5); }
  // 1) trigger consumes a charge, suspends gravity, moves fast, spawns trail
  P.iframes = 3; // shield from enemies/hazards while checking movement
  P.x = startPt.x; P.y = startPt.y - 160; P.vx = 0; P.vy = 0; P.face = 1;
  P.grounded = false; P.dashCharges = 1; P.dashT = 0;
  dashBufT = 0.12;
  run(1);
  if (P.dashT <= 0) throw new Error('dash did not trigger');
  if (P.dashCharges !== 0) throw new Error('dash charge not consumed');
  if (dashTrail.length === 0) throw new Error('no dash trail spawned');
  const dx0 = P.x;
  let vySlept = true;
  for (let i = 0; i < 7; i++) { update(1 / 60); if (P.vy !== 0) vySlept = false; }
  if (!vySlept) throw new Error('gravity not suspended during dash');
  const ddx = P.x - dx0;
  if (ddx < 50) throw new Error('dash distance too small: ' + ddx);
  // 2) only one dash per airborne sequence
  run(2); // let the first dash fully expire
  if (P.dashT > 0) throw new Error('first dash never ended');
  dashBufT = 0.12;
  run(1);
  if (P.dashT > 0) throw new Error('second air dash fired');
  if (Math.abs(P.vx) > RUN + 1) throw new Error('post-dash speed exceeded run speed: ' + P.vx);
  // 3) landing restores the charge
  P.x = startPt.x; P.y = startPt.y - 120; P.vx = 0; P.vy = 0; P.dashCharges = 0; P.dashT = 0;
  run(50);
  if (!P.grounded) throw new Error('expected to land, y=' + P.y);
  if (P.dashCharges !== 1) throw new Error('charge not restored on landing');
  // 4) dash respects walls: fire into a wall face and confirm we stop at it
  let wall = null;
  for (let ty = 2; ty < gh - 2 && !wall; ty++)
    for (let tx = 4; tx < gw - 4; tx++)
      if (isSolid(tx, ty) && !isSolid(tx - 1, ty) && !isSolid(tx - 2, ty) && !isSolid(tx - 3, ty))
        { wall = { tx, ty }; break; }
  if (!wall) throw new Error('no wall found for collision test');
  P.iframes = 3;
  P.x = (wall.tx - 3) * TILE; P.y = wall.ty * TILE + 2; P.vx = 0; P.vy = 0; P.face = 1;
  P.grounded = false; P.dashCharges = 1; P.dashT = 0;
  dashBufT = 0.12;
  run(9); // exactly the dash window, gravity suspended, no fall-through
  if (P.x + P.w > wall.tx * TILE + 0.5) throw new Error('dash passed through wall: x=' + P.x);
  log('dash wall collision ok (stopped at col ' + wall.tx + ')');
  // 5) hazards still hurt mid-dash (spike or liquid)
  let haz = null;
  for (let ty = 1; ty < gh - 1 && !haz; ty++)
    for (let tx = 1; tx < gw - 1; tx++)
      { const c = tileCh(tx, ty); if (c === '^' || c === '~') { haz = { tx, ty, c }; break; } }
  if (!haz && lvlIdx === 0) { loadLevel(1); onPress('Space'); run(3); } // try realm 2
  if (!haz) {
    for (let ty = 1; ty < gh - 1 && !haz; ty++)
      for (let tx = 1; tx < gw - 1; tx++)
        { const c = tileCh(tx, ty); if (c === '^' || c === '~') { haz = { tx, ty, c }; break; } }
  }
  if (haz) {
    hp = 3; P.iframes = 0; P.dead = false;
    P.x = haz.tx * TILE + 4;
    P.y = haz.c === '^' ? haz.ty * TILE + 8 : haz.ty * TILE - 10;
    P.vx = 0; P.vy = 0; P.grounded = false; P.dashCharges = 1; P.dashT = 0;
    dashBufT = 0.12;
    run(3);
    if (hp !== 2) throw new Error('dash ignored hazard: hp=' + hp);
    log('dash hazard respect ok (' + haz.c + ' hurt mid-dash)');
  } else log('WARN: no spike/liquid tile found, hazard check skipped');
  log('dash tests ok');

  // force death: drain hp and hurt
  if (state === ST.PLAY || state === ST.DYING) {
    hp = 1; P.iframes = 0;
    hurtPlayer(P.x - 50, false);
    run(120); // DYING -> OVER
    log('after death: state =', state, '(5 = OVER)');
    render();
    onPress('Enter'); // retry
    run(200);
    log('retry: state =', state, 'hp =', hp);
  }

  // force level clear: give all gems, touch portal
  if (state === ST.PLAY || state === ST.INTRO) {
    if (state === ST.INTRO) { onPress('Space'); }
    gems.forEach(g => { if (!g.got) { g.got = true; gemsGot++; } });
    P.x = portal.x - 10; P.y = portal.y - 40; P.vy = 0; P.iframes = 2;
    run(30);
    log('portal touch: state =', state, '(6 = CLEAR)');
    run(150); // CLEAR -> next level INTRO
    log('after clear: state =', state, 'level =', def && def.name);
    render();
  }

  // jump straight to win screen: load last level, clear it
  loadLevel(LEVELS.length - 1);
  onPress('Space');
  gems.forEach(g => { if (!g.got) { g.got = true; gemsGot++; } });
  P.x = portal.x - 10; P.y = portal.y - 40; P.vy = 0; P.iframes = 2;
  run(30);
  run(150);
  log('win check: state =', state, '(7 = WIN)');
  render();
  run(120); // win sparkles
  render();

  // back to menu
  onPress('Enter');
  if (state !== ST.MENU) throw new Error('win->menu failed');
  run(60);
  render();
  log('ALL SMOKE TESTS PASSED');
})();
`;

// run concatenated scripts + driver as one program
const vm = require('vm');
const context = vm.createContext(Object.assign(Object.create(globalThis), {
  window: global.window, document: global.document, performance: global.performance,
  requestAnimationFrame: global.requestAnimationFrame, localStorage: global.localStorage,
  console,
}));
try {
  vm.runInContext(src + driver, context, { filename: 'lumen-bundle.js' });
} catch (e) {
  console.error('[smoke] FAIL:', e && e.stack || e);
  process.exit(1);
}
