// DOM-level regression check for the "New personal best" badge (review F1).
// Run manually (not part of `npm test` — the project has no Playwright
// dependency; this uses the globally installed playwright-cli instead):
//   python -m http.server 8000
//   playwright-cli.cmd open http://localhost:8000/
//   playwright-cli.cmd run-code --filename=scripts/verify-badge.js
// Expects the page to already be open at http://localhost:8000/.
// Throws on the first failed assertion; returns a summary object on success.
async page => {
  const assert = (cond, msg) => { if (!cond) throw new Error(`verify-badge: ${msg}`); };
  const badgeState = () => page.evaluate(() => {
    const b = document.getElementById('new-best-badge');
    return { hidden: b.hidden, display: getComputedStyle(b).display, offsetParent: b.offsetParent };
  });
  const targetText = () => page.evaluate(() =>
    document.getElementById('text').textContent.replace(/\u00A0/g, ' '));
  const focusInput = () => page.evaluate(() =>
    document.getElementById('typing-input').focus());
  const waitResults = () => page.waitForFunction(() => {
    const r = document.getElementById('results');
    return !r.hidden && document.getElementById('typing-view').hidden;
  }, null, { timeout: 20000, polling: 100 });
  const select = async (attr, value) => {
    await page.locator(`[data-${attr}="${value}"]`).click();
    await page.waitForTimeout(200);
  };

  await page.goto('http://localhost:8000/', { waitUntil: 'load' });
  await page.waitForTimeout(300);

  // 0. CSS-level DOM check: toggling `hidden` must change computed display,
  // even though .badge sets display: inline-block.
  const toggle = await page.evaluate(() => {
    const badge = document.getElementById('new-best-badge');
    const results = document.getElementById('results');
    results.hidden = false; // unhide parent so offsetParent is meaningful
    badge.hidden = true;
    const hiddenDisplay = getComputedStyle(badge).display;
    const hiddenOffset = badge.offsetParent;
    badge.hidden = false;
    const shownDisplay = getComputedStyle(badge).display;
    const shownOffset = badge.offsetParent;
    results.hidden = true;
    badge.hidden = true;
    return { hiddenDisplay, hiddenOffset, shownDisplay, shownOffset };
  });
  assert(toggle.hiddenDisplay === 'none', `hidden badge display was ${toggle.hiddenDisplay}`);
  assert(toggle.hiddenOffset === null, 'hidden badge offsetParent was not null');
  assert(toggle.shownDisplay === 'inline-block', `shown badge display was ${toggle.shownDisplay}`);
  assert(toggle.shownOffset !== null, 'shown badge offsetParent was null');

  // Icon must load locally and no longer be the magenta "AL" scaffold.
  const icon = await page.evaluate(async () => {
    const res = await fetch('assets/icon.svg');
    return { status: res.status, body: await res.text() };
  });
  assert(icon.status === 200, `icon status ${icon.status}`);
  assert(icon.body.includes('#FBBF24'), 'icon does not contain Cadence amber');
  assert(!icon.body.includes('c026d3') && !icon.body.includes('>AL<'), 'icon still scaffold AL');

  // 1. First result (better): type 8 correct chars, wait for expiry.
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(300);
  await select('duration', '15');
  await select('language', 'en');
  await focusInput();
  await page.keyboard.type((await targetText()).slice(0, 8));
  await waitResults();
  const first = await badgeState();
  assert(first.hidden === false && first.display === 'inline-block' && first.offsetParent !== null,
    `first/better result badge state: ${JSON.stringify(first)}`);

  // 2. Worse result: restart, type one wrong char, wait for expiry.
  await page.locator('#restart-button').click();
  await page.waitForTimeout(200);
  const target2 = await targetText();
  const wrong = ['x', 'q', 'z', 'j'].find((c) => c !== target2[0]);
  await focusInput();
  await page.keyboard.type(wrong);
  await waitResults();
  const worse = await badgeState();
  assert(worse.hidden === true && worse.display === 'none' && worse.offsetParent === null,
    `worse result badge state: ${JSON.stringify(worse)}`);

  // 3. Equal result (seeded 0 WPM / 0.0% best): one wrong char => 0 / 0.0%.
  await page.locator('#restart-button').click();
  await page.waitForTimeout(200);
  await page.evaluate(() => localStorage.setItem(
    'typing-test:bests:v1', JSON.stringify({ '15:en': { wpm: 0, accuracy: 0 } })));
  const target3 = await targetText();
  const wrong3 = ['x', 'q', 'z', 'j'].find((c) => c !== target3[0]);
  await focusInput();
  await page.keyboard.type(wrong3);
  await waitResults();
  const equal = await badgeState();
  assert(equal.hidden === true && equal.display === 'none' && equal.offsetParent === null,
    `equal result badge state: ${JSON.stringify(equal)}`);

  return { toggle, first, worse, equal, iconStatus: icon.status };
}
