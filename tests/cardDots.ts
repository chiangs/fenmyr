// The splash on a Splash card says its colour, and the dot beside a section's name does so on the board, so it must show there: every
// theme's holds the non-text target against its board (3:1, 4.5:1 for the themes that promise AAA), for every colour but Snow. The
// page reads each as --dot-<colour>. Snow's section has a ring in the soft ink instead, so cardVars writes no dot for it, and its card's
// splash, a doc's too, is --splash-white, which stands 0.09 or more from the panel in OKLab in every raised theme.
import assert from 'node:assert';
import { NON_TEXT, SPLASH_APART } from '../src/web/settings/derive.ts';
import { cardVars, THEMES } from '../src/web/settings/themes.ts';
import { apart, contrast } from '../src/web/ui/color.ts';

for (const t of THEMES) {
  const { bg, panel } = t.tokens;
  for (const [key, card] of Object.entries(t.tokens.cards)) {
    const names = cardVars(key, card).map(([name]) => name);
    if (key === 'white') {
      assert.ok(!names.includes('--dot-white'), `${t.id}: Snow has no dot, its ring is the soft ink`);
      assert.ok(cardVars(key, card).some(([name, value]) => name === '--splash-white' && value === card.dot));
      const far = apart(card.dot, panel, 'typical');
      assert.ok(
        t.surface !== 'raised' || far >= SPLASH_APART,
        `${t.id}: Snow's splash is ${far.toFixed(3)} from the panel, under ${SPLASH_APART}`,
      );
      continue;
    }
    const got = contrast(card.dot, bg);
    assert.ok(
      got >= NON_TEXT[t.target],
      `${t.id}: the ${key} dot is ${got.toFixed(2)}:1 on the board, under ${NON_TEXT[t.target]}`,
    );
    assert.deepStrictEqual(
      cardVars(key, card).filter(([name]) => name === `--dot-${key}`),
      [[`--dot-${key}`, card.dot]],
      `${t.id}: the ${key} dot reaches the page as --dot-${key}`,
    );
  }
}
console.log('cardDots ok');
