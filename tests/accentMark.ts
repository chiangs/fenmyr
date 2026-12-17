// The accent's far end (--accent-mark): a raised look fills a switch, a slider and a chosen tab from the accent to this shade,
// so what shows a state holds 3:1 (4.5:1 at AAA) on the panel where it ends and is never told by raised against pressed alone
// (#1041). Every theme has one, it is the accent itself where that already holds, and web/themes.css carries it with the kind of
// surface each theme draws, which the controls' own rules ask. Plain Node: it reads the table and the file.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { NON_TEXT } from '../src/web/settings/derive.ts';
import { THEMES } from '../src/web/settings/themes.ts';
import { contrast, oklchOf } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';

const css = fs.readFileSync(path.resolve(import.meta.dirname, '../web/themes.css'), 'utf8');
const count = (text: string) => css.split(text).length - 1;
const c = checks();

await c.check('every theme holds 3:1 (4.5:1 at AAA) from the accent mark to its panel', () => {
  for (const t of THEMES) {
    const got = contrast(t.tokens.accentMark, t.tokens.panel);
    assert.ok(got >= NON_TEXT[t.target], `${t.id}: ${t.tokens.accentMark} on ${t.tokens.panel} is ${got.toFixed(2)}:1`);
  }
});

await c.check(
  'the mark is the accent where that holds, and the accent made darker, in its own hue, where it falls short',
  () => {
    for (const t of THEMES) {
      const { accent, accentMark, panel } = t.tokens;
      if (contrast(accent, panel) >= NON_TEXT[t.target]) {
        assert.strictEqual(accentMark, accent, `${t.id}: the accent already holds, so it is the mark`);
        continue;
      }
      const [accentL, , accentH] = oklchOf(accent),
        [markL, , markH] = oklchOf(accentMark);
      assert.ok(markL < accentL, `${t.id}: a light panel's mark is darker than the accent`);
      assert.ok(
        Math.abs(markH - accentH) < 0.1,
        `${t.id}: and the same hue (${accentH.toFixed(2)} to ${markH.toFixed(2)})`,
      );
    }
    const lights = THEMES.filter(t => contrast(t.tokens.accent, t.tokens.panel) < NON_TEXT[t.target]).map(t => t.id);
    assert.deepStrictEqual(
      lights,
      ['default-light', 'fog-light'],
      'the amber accent is what falls short, on a light panel',
    );
  },
);

await c.check(
  'themes.css writes the mark for every theme and the fill and the kind of surface for the right ones',
  () => {
    const raised = THEMES.filter(t => t.surface === 'raised').length,
      solid = THEMES.filter(t => t.surface === 'solid').length;
    assert.strictEqual(count('--accent-mark: '), THEMES.length, 'a mark in every theme');
    assert.strictEqual(count('--surface-kind: raised;'), raised, 'raised themes say raised');
    assert.strictEqual(count('--surface-kind: solid;'), solid, 'solid themes say solid');
    assert.strictEqual(
      count('--surface-kind: glass;'),
      raised + solid,
      'and each of them says glass again where Settings has chosen Glass',
    );
    const fill = '--accent-fill: linear-gradient(135deg, var(--pink-deep), var(--accent-mark));';
    assert.strictEqual(count(fill), raised, 'the fill is written once for each raised theme, Default light on <body>');
    assert.strictEqual(
      count('--accent-fill: initial;'),
      solid + raised,
      'and put away by every theme that is not raised and by Glass',
    );
  },
);

c.done();
