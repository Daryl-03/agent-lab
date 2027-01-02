import test from 'node:test';
import assert from 'node:assert/strict';
import { WORDS as EN } from '../src/words/en.js';
import { WORDS as FR } from '../src/words/fr.js';
import { generateWords, LANGUAGES } from '../src/words.js';

function checkList(name, words, letterPattern) {
  test(`${name}: at least 300 unique lowercase letter-only words, length 2-10`, () => {
    assert.ok(words.length >= 300, `${name} has ${words.length}`);
    assert.equal(new Set(words).size, words.length, `${name} has duplicates`);
    assert.ok(Object.isFrozen(words), `${name} must be frozen`);
    for (const w of words) {
      assert.match(w, letterPattern, `${name} word ${w}`);
      assert.equal(w, w.toLowerCase(), `${name} word ${w} not lowercase`);
      assert.ok([...w].length >= 2 && [...w].length <= 10, `${name} word ${w} length`);
    }
  });
}

checkList('en', EN, /^[a-z]{2,10}$/);
checkList('fr', FR, /^\p{L}{2,10}$/u);

test('french list contains a meaningful share of accented words', () => {
  const accented = FR.filter((w) => /[éèàçîôù]/i.test(w));
  assert.ok(accented.length >= 30, `only ${accented.length} accented words`);
  assert.ok(accented.includes('café'));
  assert.ok(accented.includes('été'));
});

test('LANGUAGES lists en and fr', () => {
  assert.deepEqual([...LANGUAGES], ['en', 'fr']);
});

test('generateWords returns the requested count from the right list', () => {
  const en = generateWords('en', 25, () => 0.42);
  assert.equal(en.length, 25);
  assert.ok(en.every((w) => EN.includes(w)));
  const fr = generateWords('fr', 25, () => 0.42);
  assert.equal(fr.length, 25);
  assert.ok(fr.every((w) => FR.includes(w)));
});

test('generateWords never repeats the previous word (with re-roll)', () => {
  // Constant rng would always pick the same word without the re-roll;
  // use a cycling rng that returns the same index twice then differs,
  // and also assert the invariant across many deterministic runs.
  const words = generateWords('en', 200, (() => { let i = 0; return () => (i++ % 2 === 0 ? 0.1 : 0.9); })());
  for (let i = 1; i < words.length; i += 1) {
    assert.notEqual(words[i], words[i - 1], `repeat at ${i}`);
  }
});

test('generateWords honours the previousWord boundary', () => {
  // rng always picks index 0; previousWord is that word, so the first
  // pick must be re-rolled (still index 0 here) — use a rng that
  // returns the first pick then a different one on re-roll.
  let calls = 0;
  const first = EN[Math.floor(0.1 * EN.length)];
  const second = EN[Math.floor(0.9 * EN.length)];
  const rng = () => { calls += 1; return calls === 1 ? 0.1 : 0.9; };
  const words = generateWords('en', 1, rng, first);
  assert.deepEqual(words, [second]);
});

test('generateWords returns [] for non-positive count and throws for unknown language', () => {
  assert.deepEqual(generateWords('en', 0), []);
  assert.throws(() => generateWords('de', 5), /Unknown language/);
});
