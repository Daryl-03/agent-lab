// Pure text generation. No DOM access. Injectable RNG.

export function wordCountForDuration(duration) {
  return duration * 3 + 50;
}

function pickIndex(words, rng, previousWord) {
  // Try up to words.length times to avoid repeating previousWord.
  let lastIdx = 0;
  for (let attempt = 0; attempt < words.length; attempt += 1) {
    lastIdx = Math.max(0, Math.min(words.length - 1, Math.floor(rng() * words.length)));
    if (words[lastIdx] !== previousWord) return lastIdx;
  }
  // Degenerate RNG kept returning the previous word: move to the next word.
  if (words.length > 1) return (lastIdx + 1) % words.length;
  return lastIdx;
}

export function generateText(words, count, rng = Math.random, previousWord = null) {
  if (!words || words.length === 0 || !Number.isFinite(count) || count <= 0) return '';
  const picked = [];
  let previous = previousWord;
  for (let i = 0; i < count; i += 1) {
    const word = words[pickIndex(words, rng, previous)];
    picked.push(word);
    previous = word;
  }
  return picked.join(' ');
}

export function generateForDuration(words, duration, rng = Math.random) {
  return generateText(words, wordCountForDuration(duration), rng);
}
