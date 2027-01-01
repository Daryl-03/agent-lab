// Dev-only: splice generated level objects into levels.js. Usage: node tools/splice.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let s = fs.readFileSync(path.join(root, 'levels.js'), 'utf8');
const gen = fs.readFileSync(path.join(__dirname, 'generated-levels.txt'), 'utf8');
const marker = 'const LEVELS = [';
const a = s.indexOf(marker);
if (a < 0) throw new Error('LEVELS marker not found');
const b = s.indexOf('];', a);
if (b < 0) throw new Error('LEVELS end not found');
s = s.slice(0, a) + marker + '\n' + gen + s.slice(b);
fs.writeFileSync(path.join(root, 'levels.js'), s, 'utf8');
console.log('spliced ok');