// Dev-only map validator (not part of the game). Run: node tools/validate-levels.js
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../levels.js', 'utf8');
eval(src + '\n;global.__L = { LEVELS, THEMES };');
const { LEVELS } = global.__L;

const SOLID = new Set(['#']);
let bad = 0;

LEVELS.forEach((lv, li) => {
  const w = Math.max(...lv.rows.map(r => r.length));
  console.log(`\n=== Level ${li + 1}: ${lv.name} — ${lv.rows.length} rows x ${w} cols ===`);
  lv.rows.forEach((r, i) => {
    if (r.length !== w) { console.log(`  row ${i}: length ${r.length} (expected ${w})`); bad++; }
  });
  // entity-in-solid check
  const ents = 'Po+EFUBCG';
  lv.rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      const c = r[x];
      if (ents.includes(c)) {
        // check tile below is supported for ground entities
        if ('PEUBCG'.includes(c)) {
          const below = y + 1 < lv.rows.length ? lv.rows[y + 1][x] : '.';
          if (!SOLID.has(below) && below !== '=') console.log(`  (${x},${y}) '${c}' has no ground below (below='${below}')`);
        }
      }
      if (c === 'o' || c === '+') {
        if (SOLID.has(c)) console.log(`  (${x},${y}) '${c}' embedded in solid`);
      }
      if (c === '=' ) {
        if (y > 0 && SOLID.has(lv.rows[y - 1][x])) console.log(`  (${x},${y}) one-way under solid`);
      }
    }
  });
  // P and G presence
  const flat = lv.rows.join('');
  if (!flat.includes('P')) { console.log('  MISSING player start'); bad++; }
  if (!flat.includes('G')) { console.log('  MISSING portal'); bad++; }
  const gems = (flat.match(/o/g) || []).length;
  console.log(`  gems: ${gems}, hearts: ${(flat.match(/\+/g) || []).length}, enemies: ${(flat.match(/[EFU]/g) || []).length}`);
  // print grid with ruler
  const ruler1 = '    ' + Array.from({ length: w }, (_, x) => x % 10).join('');
  const ruler2 = '    ' + Array.from({ length: w }, (_, x) => x % 5 === 0 ? '|' : ' ').join('');
  console.log(ruler1); console.log(ruler2);
  lv.rows.forEach((r, y) => console.log(String(y).padStart(2, ' ') + ' ' + r.padEnd(w, '.')));
});
process.exit(bad ? 1 : 0);