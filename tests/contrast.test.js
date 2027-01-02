import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// How people with each kind of color blindness see a color, at its strongest: Machado, Oliveira and
// Fernandes (2009), applied to linear RGB. Red-green kinds are protan and deutan; tritan is blue-yellow.
const VISION = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const linear = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
const luminance = (hex, vision) => VISION[vision].map(row => Math.min(1, Math.max(0, row.reduce((sum, k, i) => sum + k * linear(hex)[i], 0))))
  .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
function contrast(a, b, vision) {
  const [dark, light] = [luminance(a, vision), luminance(b, vision)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** The colors of a theme: the first block for its selector, over those of :root. */
function colors(file, selector) {
  const css = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const block = name => Object.fromEntries([...css.slice(css.indexOf(`${name} {`)).split('}')[0].matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(m => [m[1], m[2]]));
  return { ...block(':root'), ...(selector ? block(selector) : {}), white: '#ffffff', black: '#000000' };
}
function check(name, theme, pairs, least) {
  for (const [front, back] of pairs) {
    assert.ok(theme[front] && theme[back], `${name}: ${front} or ${back} is missing`);
    for (const vision of Object.keys(VISION)) {
      const found = contrast(theme[front], theme[back], vision);
      assert.ok(found >= least, `${name}: ${front} on ${back} is ${found.toFixed(1)} with ${vision} vision, below ${least}`);
    }
  }
}

test('the TV screen can be read with every kind of color vision', () => {
  for (const [name, selector] of [['light', null], ['dark', '[data-theme="dark"]'], ['high', '[data-contrast="high"]']]) {
    const theme = colors('tv.css', selector);
    const text = [['text', 'panel'], ['text', 'back'], ['soft', 'panel'], ['soft', 'back'], ['gold', 'panel'], ['gold', 'back'], ['accent-text', 'accent'], ['warning-text', 'warning']];
    check(`TV, ${name}`, theme, text, name === 'high' ? 7 : 4.5);
    check(`TV, ${name}`, theme, [['gold', 'panel']], 3); // outline of the next prayer
  }
  check('TV, high', colors('tv.css', '[data-contrast="high"]'), [['black', 'gold']], 7);
});

test('the timetable can be read with every kind of color vision', () => {
  for (const [name, selector] of [['light', null], ['dark', '[data-theme="dark"]']]) {
    check(`timetable, ${name}`, colors('style.css', selector), [
      ['text', 'surface'], ['text', 'surface-alt'], ['muted', 'surface'], ['muted', 'surface-alt'], ['muted', 'friday'], ['muted', 'first-day'], ['white', 'head'],
      ['iqamah-text', 'iqamah'], ['sunrise-text', 'sunrise'], ['today-text', 'today'],
      ['text', 'friday'], ['text', 'first-day'], ['text', 'info'], ['text', 'warning'], ['text', 'error'], ['different-text', 'different'],
    ], 4.5);
  }
});
