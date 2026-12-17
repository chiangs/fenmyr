// The edge of a text field (--field-edge): a raised look sinks the fields of its panels and dialogs into the panel with the soft
// inset shadow, which does not say where the field ends, so a 1 px edge does, and it has to hold 3:1 (4.5:1 at AAA) on the panel
// (WCAG 1.4.11) in every theme (#1041). Plain Node: it reads the table and the file.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { NON_TEXT } from '../src/web/settings/derive.ts';
import { THEMES } from '../src/web/settings/themes.ts';
import { CSS_VARS } from '../src/web/settings/themeVars.ts';
import { contrast, oklchOf } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';

const css = fs.readFileSync(path.resolve(import.meta.dirname, '../web/themes.css'), 'utf8');
const c = checks();

await c.check('every theme holds 3:1 (4.5:1 at AAA) from the field edge to its panel', () => {
  for (const t of THEMES) {
    const got = contrast(t.tokens.fieldEdge, t.tokens.panel);
    assert.ok(got >= NON_TEXT[t.target], `${t.id}: ${t.tokens.fieldEdge} on ${t.tokens.panel} is ${got.toFixed(2)}:1`);
  }
});

await c.check(
  "the edge is the theme's border where that already holds, and the border darkened or lightened where it falls short",
  () => {
    for (const t of THEMES) {
      const { border, fieldEdge, panel } = t.tokens;
      if (contrast(border, panel) >= NON_TEXT[t.target]) {
        assert.strictEqual(fieldEdge, border, `${t.id}: the border already holds, so it is the edge`);
        continue;
      }
      const [borderL, , borderH] = oklchOf(border),
        [edgeL, , edgeH] = oklchOf(fieldEdge);
      const [panelL] = oklchOf(panel);
      assert.ok(
        panelL > borderL ? edgeL < borderL : edgeL > borderL,
        `${t.id}: moves away from the panel, to ${edgeL.toFixed(2)} from ${borderL.toFixed(2)}`,
      );
      assert.ok(
        Math.abs(edgeH - borderH) < 0.2,
        `${t.id}: and keeps the border's hue (${borderH.toFixed(2)} to ${edgeH.toFixed(2)})`,
      );
    }
  },
);

await c.check('themes.css writes the edge once for every theme, under the name the table gives it', () => {
  assert.strictEqual(CSS_VARS.fieldEdge, '--field-edge');
  const written = css.split('--field-edge: ').length - 1;
  assert.strictEqual(written, THEMES.length, 'an edge in every theme');
  for (const t of THEMES)
    assert.ok(css.includes(`--field-edge: ${t.tokens.fieldEdge};`), `${t.id}: its own edge is written`);
});

c.done();
