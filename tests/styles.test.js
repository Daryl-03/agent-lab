import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../styles.css', import.meta.url)), 'utf8');

test('global [hidden] rule forces display:none with !important', () => {
  // Regression guard for F1: class rules such as .badge { display: inline-block }
  // must not be able to override the hidden attribute. !important is required
  // because author display rules beat the UA [hidden] rule regardless of order.
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important\s*;/);
});

test('--char-dim meets WCAG AA (4.5:1) against its stage surface in both themes', () => {
  // Independent WCAG luminance computation; expected values computed by hand
  // from the hex values below, not by reusing any app code.
  const luminance = (hex) => {
    const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16) / 255);
    const linear = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const ratio = (fg, bg) => {
    const hi = Math.max(luminance(fg), luminance(bg));
    const lo = Math.min(luminance(fg), luminance(bg));
    return (hi + 0.05) / (lo + 0.05);
  };
  const varValue = (block, name) => {
    const m = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
    assert.ok(m, `${name} not found`);
    return m[1];
  };
  const lightBlock = css.match(/:root\s*\{([^}]*)\}/)[1];
  const darkBlock = css.match(/\[data-theme="dark"\]\s*\{([^}]*)\}/)[1];
  const lightDim = varValue(lightBlock, '--char-dim');
  const darkDim = varValue(darkBlock, '--char-dim');
  const lightSurface = varValue(lightBlock, '--surface');
  const darkSurface = varValue(darkBlock, '--surface');
  // AA normal text: >= 4.5, and dimmer than ink (lower contrast than ink).
  assert.ok(ratio(lightDim, lightSurface) >= 4.5, `light --char-dim ${lightDim} ratio ${ratio(lightDim, lightSurface)}`);
  assert.ok(ratio(darkDim, darkSurface) >= 4.5, `dark --char-dim ${darkDim} ratio ${ratio(darkDim, darkSurface)}`);
  assert.ok(ratio(lightDim, lightSurface) < ratio(varValue(lightBlock, '--ink'), lightSurface));
  assert.ok(ratio(darkDim, darkSurface) < ratio(varValue(darkBlock, '--ink'), darkSurface));
});
