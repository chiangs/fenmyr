// The dot on a Splash card says its colour, so it must show on the board the card sits on: every theme's dot holds the non-text
// target against its board (3:1, 4.5:1 for the themes that promise AAA), for every colour but Snow, which has a ring in the soft
// ink instead. The page reads each as --dot-<colour>, so cardVars writes one for every colour but Snow and none for it.
import assert from 'node:assert';
import { NON_TEXT } from '../src/web/settings/derive.ts';
import { cardVars, THEMES } from '../src/web/settings/themes.ts';
import { contrast } from '../src/web/ui/color.ts';

for (const t of THEMES) {
  const { bg } = t.tokens;
  for (const [key, card] of Object.entries(t.tokens.cards)) {
    const names = cardVars(key, card).map(([name]) => name);
    if (key === 'white') {
      assert.ok(!names.includes('--dot-white'), `${t.id}: Snow has no dot, its ring is the soft ink`);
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
