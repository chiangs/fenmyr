// The picture of a theme (settings/lookPreview.ts): its own board, panel and accent, the same three cards by name in every
// theme, an outline only where the theme has one, and nothing for a screen reader to read out.
import assert from 'node:assert';
import { lookPreview } from '../src/web/settings/lookPreview.ts';
import { THEMES } from '../src/web/settings/themes.ts';

for (const t of THEMES) {
  const html = lookPreview(t),
    value = (name: string) => [...html.matchAll(new RegExp(`--lp-${name}:([^;"]+)`, 'g'))].map(m => m[1]);
  assert.deepStrictEqual(value('board'), [t.tokens.bg], `${t.id}: its board`);
  assert.deepStrictEqual(value('panel'), [t.tokens.panel], `${t.id}: its panel`);
  assert.deepStrictEqual(value('accent'), [t.tokens.accent], `${t.id}: its accent`);
  assert.deepStrictEqual(
    value('fill'),
    ['butter', 'mint', 'lilac'].map(name => t.tokens.cards[name]?.fill),
    `${t.id}: its Cloudberry, Moss and Heather cards`,
  );
  assert.match(html, new RegExp(`class="lp ${t.mode}\\b`), `${t.id}: its mode, which sets how strong its shades are`);
  assert.match(html, /^<span [^>]*aria-hidden="true"/, `${t.id}: hidden from screen readers`);
}
assert.deepStrictEqual(
  THEMES.filter(t => /class="[^"]*\boutlined\b/.test(lookPreview(t))).map(t => t.name),
  ['Clear', 'Lantern'],
  'only the two accessible themes outline their cards and panels',
);
console.log('LOOK PREVIEW OK');
