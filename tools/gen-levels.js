// Dev-only level row generator. Emits exact-width row strings from specs.
// Usage: node tools/gen-levels.js  (paste output into levels.js)
const fs = require('fs');
const out = [];
const log = console.log;
console.log = (...a) => out.push(a.join(' '));
const W = { L1: 112, L2: 120, L3: 48 };

function blank(w, h) { return Array.from({ length: h }, () => new Array(w).fill('.')); }

function put(g, x, y, c) {
  if (y < 0 || y >= g.length || x < 0 || x >= g[0].length) throw new Error(`out of bounds ${c} at ${x},${y}`);
  if (g[y][x] !== '.' && !'. '.includes(g[y][x])) throw new Error(`overlap '${g[y][x]}' <- '${c}' at ${x},${y}`);
  g[y][x] = c;
}
function rect(g, x1, y1, x2, y2, c) { for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) put(g, x, y, c); }
function span(g, x1, x2, y, c) { rect(g, x1, y, x2, y, c); }

// ---------------- Level 1: Mossway (112 x 20) ----------------
function genL1() {
  const h = 20, g = blank(W.L1, h);
  // ground: solid rows 16..19
  for (const [a, b] of [[0, 20], [24, 35], [39, 56], [63, 111]]) rect(g, a, 16, b, 19, '#');
  // staircase 51..56 (tops r15, r14, r13)
  rect(g, 51, 15, 52, 15, '#');
  rect(g, 53, 14, 54, 15, '#');
  rect(g, 55, 13, 56, 15, '#');
  // one-way shelves
  span(g, 37, 37, 14, '='); span(g, 58, 58, 12, '='); span(g, 61, 61, 11, '=');
  span(g, 64, 67, 10, '='); span(g, 76, 76, 14, '='); span(g, 79, 79, 12, '='); span(g, 82, 82, 10, '=');
  // spikes on ground
  span(g, 70, 72, 15, '^');
  // entities
  put(g, 3, 15, 'P');
  [[10, 15], [32, 14], [51, 14], [53, 13], [55, 12], [64, 9], [66, 9], [76, 13], [79, 11], [82, 9], [92, 15], [102, 14]]
    .forEach(([x, y]) => put(g, x, y, 'o'));
  put(g, 65, 9, '+');
  [[28, 15], [46, 15], [49, 15], [80, 15], [100, 15], [104, 15]].forEach(([x, y]) => put(g, x, y, 'E'));
  put(g, 89, 13, 'F');
  put(g, 65, 15, 'B');
  put(g, 42, 15, 'C'); put(g, 86, 15, 'C');
  put(g, 108, 15, 'G');
  return g;
}

// ---------------- Level 2: Glimmerdeep (120 x 22) ----------------
function genL2() {
  const h = 22, g = blank(W.L2, h);
  // ceiling
  span(g, 0, 119, 0, '#');
  // floor: solid rows 18..21
  for (const [a, b] of [[0, 8], [21, 48], [63, 119]]) rect(g, a, 18, b, 21, '#');
  // acid lakes (rows 19..21)
  rect(g, 9, 19, 20, 21, '~');
  rect(g, 49, 19, 62, 21, '~');
  // pillars in lake 1 (top r16, down to acid surface)
  for (const x of [11, 14, 17]) rect(g, x, 16, x, 18, '#');
  // high ledge (mover target): solid r10, cols 39..45
  span(g, 39, 45, 10, '#');
  // one-way climb
  span(g, 75, 75, 16, '='); span(g, 78, 78, 14, '='); span(g, 81, 81, 12, '='); span(g, 84, 84, 10, '=');
  span(g, 86, 90, 10, '=');
  span(g, 93, 93, 12, '='); span(g, 96, 96, 14, '=');
  // spikes on floor (final corridor only — mover docks near col 34-36)
  span(g, 104, 105, 17, '^');
  // entities
  put(g, 3, 17, 'P');
  [[11, 15], [14, 15], [17, 15], [40, 9], [42, 9], [44, 9], [53, 14], [58, 14], [73, 16], [76, 15], [79, 13], [82, 11], [84, 9], [90, 9], [107, 16]]
    .forEach(([x, y]) => put(g, x, y, 'o'));
  put(g, 65, 17, '+'); put(g, 112, 17, '+');
  [[26, 17], [31, 17]].forEach(([x, y]) => put(g, x, y, 'E'));
  [[38, 14], [71, 14], [87, 11], [103, 14], [114, 13]].forEach(([x, y]) => put(g, x, y, 'F'));
  [[44, 17], [68, 17], [101, 17], [110, 17]].forEach(([x, y]) => put(g, x, y, 'U'));
  put(g, 23, 17, 'C'); put(g, 46, 17, 'C'); put(g, 88, 9, 'C');
  put(g, 116, 17, 'G');
  return g;
}

// ---------------- Level 3: Ember Ascent (48 x 34) ----------------
function genL3() {
  const h = 34, g = blank(W.L3, h);
  // lava floor rows 32..33
  rect(g, 0, 32, 47, 33, '~');
  // start ledge cols 1..8, top r30
  rect(g, 1, 30, 8, 31, '#');
  // ledges
  rect(g, 11, 28, 15, 29, '#');   // B top r28
  rect(g, 18, 26, 22, 27, '#');   // C top r26
  rect(g, 31, 22, 36, 23, '#');   // D top r22
  rect(g, 39, 20, 44, 21, '#');   // E top r20
  rect(g, 20, 12, 26, 13, '#');   // F top r12
  rect(g, 33, 7, 40, 8, '#');     // G top r7
  rect(g, 12, 2, 24, 3, '#');     // summit top r2
  // one-ways: mid climb + chimney
  span(g, 36, 36, 18, '='); span(g, 32, 32, 16, '='); span(g, 28, 28, 14, '=');
  span(g, 31, 31, 5, '='); span(g, 27, 27, 4, '=');
  // flame vents
  put(g, 13, 27, 'T'); put(g, 41, 19, 'T'); put(g, 23, 11, 'T'); put(g, 16, 1, 'T'); put(g, 20, 1, 'T');
  // entities
  put(g, 3, 29, 'P');
  [[11, 27], [19, 25], [26, 22], [35, 21], [43, 19], [36, 17], [28, 13], [21, 11], [30, 9], [38, 6], [40, 6], [14, 1], [22, 1]]
    .forEach(([x, y]) => put(g, x, y, 'o'));
  put(g, 12, 1, '+');
  put(g, 39, 6, 'E');                                   // walker on ledge G
  [[38, 17], [30, 12], [29, 3]].forEach(([x, y]) => put(g, x, y, 'F'));
  put(g, 21, 25, 'U');                                   // urchin on ledge C
  put(g, 33, 21, 'C'); put(g, 34, 6, 'C');               // checkpoints
  put(g, 18, 1, 'G');                                    // portal on summit
  return g;
}

function emit(name, obj) {
  console.log('  {');
  console.log(`    name: '${obj.name}', sub: '${obj.sub}', theme: '${obj.theme}', music: '${obj.music}',`);
  console.log('    hints: [');
  for (const h of obj.hints) console.log(`      { tx: ${h.tx}, ty: ${h.ty}, text: '${h.text}' },`);
  console.log('    ],');
  console.log('    rows: [');
  for (const r of obj.rows) console.log(`      '${r.join('')}',`);
  console.log('    ],');
  console.log('    movers: [');
  for (const m of obj.movers) console.log(`      { tx: ${m.tx}, ty: ${m.ty}, axis: '${m.axis}', amp: ${m.amp}, speed: ${m.speed}, phase: ${m.phase} },`);
  console.log('    ],');
  console.log('  },');
}

emit('L1', {
  name: 'Mossway', sub: 'the green awakening', theme: 'meadow', music: 'l1',
  hints: [
    { tx: 1, ty: 13, text: 'ARROWS / WASD — move' },
    { tx: 7, ty: 11, text: 'SPACE to jump — tap again mid-air to double-jump' },
    { tx: 25, ty: 13, text: 'bounce on enemies from above' },
    { tx: 35, ty: 11, text: 'wooden shelves: jump up through them' },
    { tx: 62, ty: 7, text: 'mushrooms launch you sky-high' },
    { tx: 99, ty: 12, text: 'gather every shard to wake the portal' },
  ],
  rows: genL1(),
  movers: [],
});
emit('L2', {
  name: 'Glimmerdeep', sub: 'the singing dark', theme: 'cave', music: 'l2',
  hints: [
    { tx: 1, ty: 15, text: 'the acid is hungry — use the pillars' },
    { tx: 33, ty: 16, text: 'ride the lift upward' },
    { tx: 49, ty: 13, text: 'time your leap between the drifting stones' },
    { tx: 74, ty: 14, text: 'shelves again — and mind the bats' },
  ],
  rows: genL2(),
  movers: [
    { tx: 34, ty: 14, axis: 'y', amp: 4, speed: 1.1, phase: 0 },
    { tx: 50, ty: 16, axis: 'x', amp: 3, speed: 1.0, phase: 0 },
    { tx: 57, ty: 15, axis: 'x', amp: 3, speed: 1.0, phase: Math.PI },
  ],
});
emit('L3', {
  name: 'Ember Ascent', sub: 'the last light', theme: 'ember', music: 'l3',
  hints: [
    { tx: 1, ty: 28, text: 'climb. the lava does not forgive.' },
    { tx: 12, ty: 26, text: 'geysers sleep… then they do not' },
    { tx: 24, ty: 22, text: 'ride the stone across' },
    { tx: 33, ty: 4, text: 'almost there — chimney up!' },
  ],
  rows: genL3(),
  movers: [
    { tx: 25, ty: 24, axis: 'x', amp: 3, speed: 1.2, phase: 0 },
    { tx: 29, ty: 10, axis: 'y', amp: 3, speed: 1.0, phase: 1.5 },
  ],
});

fs.writeFileSync(__dirname + '/generated-levels.txt', out.join('\n') + '\n', 'utf8');
console.log = log;
for (const [name, g] of [['L1 Mossway', genL1()], ['L2 Glimmerdeep', genL2()], ['L3 Ember Ascent', genL3()]]) {
  log(`\n=== ${name}: ${g[0].length} x ${g.length} ===`);
  const w = g[0].length;
  log('    ' + Array.from({ length: w }, (_, x) => x % 10).join(''));
  log('    ' + Array.from({ length: w }, (_, x) => x % 5 === 0 ? '|' : ' ').join(''));
  g.forEach((r, y) => log(String(y).padStart(2) + ' ' + r.join('')));
}