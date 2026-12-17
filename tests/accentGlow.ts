// The two ends of a main action's gradient (--accent-glow) and how far it darkens under the pointer (--accent-dim): in a raised look
// a main action is filled from the accent mixed toward white to the accent itself, so its label has to read at the theme's text
// target on every colour in between, and on the darker one under the pointer (#1041). The glow is the largest share up to 30%
// that keeps it, so a dark label takes all 30%, a light one takes what its margin leaves, the dimming is up to 10% of black, and
// an accent someone chose is given its own of both. Plain Node: it reads the table and the written file.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { accentOver, TEXT } from '../src/web/settings/derive.ts';
import { THEMES } from '../src/web/settings/themes.ts';
import { contrast, luminance, mixOklab } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';

const css = fs.readFileSync(path.resolve(import.meta.dirname, '../web/themes.css'), 'utf8');
const count = (text: string) => css.split(text).length - 1;
const c = checks();

await c.check('every theme keeps its label at the text target on the glow, which is no darker than the accent', () => {
  for (const t of THEMES) {
    const { accent, accentGlow, onAccent } = t.tokens,
      got = contrast(onAccent, accentGlow);
    assert.ok(
      got >= TEXT[t.target],
      `${t.id}: ${onAccent} on ${accentGlow} is ${got.toFixed(2)}:1, needs ${TEXT[t.target]}`,
    );
    assert.ok(luminance(accentGlow) >= luminance(accent) - 1e-9, `${t.id}: the glow is the accent or lighter`);
  }
});

await c.check('a dark label takes the whole 30% toward white, and a light one the most its contrast leaves', () => {
  for (const t of THEMES) {
    const { accent, accentGlow, onAccent } = t.tokens;
    if (luminance(onAccent) < luminance(accent)) {
      assert.strictEqual(accentGlow, mixOklab(accent, '#ffffff', 0.3), `${t.id}: a dark label gains from white`);
      continue;
    }
    // each share a point above the glow's would take the label under the target, so this is the largest
    const share = [...Array(31).keys()].map(n => n / 100).filter(n => mixOklab(accent, '#ffffff', n) === accentGlow);
    const next = Math.min(0.3, (share[0] ?? 0) + 0.01);
    if (accentGlow !== accent && next > (share[0] ?? 0))
      assert.ok(
        contrast(onAccent, mixOklab(accent, '#ffffff', next)) < TEXT[t.target],
        `${t.id}: a point more white would lose the label`,
      );
  }
});

await c.check('Midsummer, whose label is white, gets little of it', () => {
  const t = THEMES.find(o => o.id === 'midsummer-light');
  assert.ok(t);
  assert.ok(contrast(t.tokens.accent, t.tokens.accentGlow) < 1.1, 'the glow is within a hair of the accent');
});

await c.check('an accent someone chose gets a glow its own label reads on', () => {
  for (const t of THEMES)
    for (const accent of ['#ffd400', '#0a3d91', '#ff4f6d', '#2f9e6e', '#ffffff', '#101010']) {
      const over = accentOver(t.tokens, t.target, accent);
      if (over.reads)
        assert.ok(
          contrast(over.onAccent, over.accentGlow) >= TEXT[t.target],
          `${t.id} with ${accent}: ${over.onAccent} on ${over.accentGlow}`,
        );
      else assert.strictEqual(over.accentGlow, accent, `${t.id} with ${accent}: no label reads, so no glow`);
    }
});

await c.check('under the pointer a main action darkens enough to see and its label still reads', () => {
  for (const t of THEMES) {
    const { accent, onAccent, accentDim } = t.tokens,
      share = Number.parseFloat(accentDim),
      dimmed = mixOklab(accent, '#000000', share / 100);
    assert.match(accentDim, /^\d+%$/, `${t.id}: a whole percentage, for color-mix`);
    assert.ok(share <= 10, `${t.id}: ${accentDim} is no more than 10%`);
    assert.ok(contrast(onAccent, dimmed) >= TEXT[t.target], `${t.id}: ${onAccent} on ${dimmed} at ${accentDim}`);
    if (t.surface === 'raised')
      assert.ok(contrast(accent, dimmed) >= 1.15, `${t.id}: the hovered fill is told from the resting one by 1.15:1`);
  }
  for (const t of THEMES)
    for (const accent of ['#ffd400', '#0a3d91', '#ff4f6d', '#2f9e6e', '#101010']) {
      const over = accentOver(t.tokens, t.target, accent),
        dimmed = mixOklab(accent, '#000000', Number.parseFloat(over.accentDim) / 100);
      if (over.reads) assert.ok(contrast(over.onAccent, dimmed) >= TEXT[t.target], `${t.id} with ${accent} dimmed`);
    }
});

await c.check('themes.css writes the glow for every theme and the gradient only for the raised ones', () => {
  const raised = THEMES.filter(t => t.surface === 'raised').length,
    notRaised = THEMES.filter(t => t.surface !== 'raised').length;
  assert.strictEqual(count('--accent-glow: #'), THEMES.length, 'a glow in every theme');
  assert.strictEqual(count('--accent-dim: '), THEMES.length, 'and its dimming');
  const fill = '--action-fill: linear-gradient(135deg, var(--accent-glow), var(--pink-deep)) var(--pink-deep);';
  assert.strictEqual(count(fill), raised, 'the fill is written once for each raised theme');
  assert.strictEqual(
    count('--action-fill: initial;'),
    notRaised + raised,
    'and put away by every theme that is not raised and by Glass',
  );
  assert.match(
    css,
    /--accent-shadow: rgb\(from var\(--pink-deep\) r g b \/ \.35\);/,
    'the lift is the accent at 35% in light',
  );
  assert.match(css, /--accent-shadow: rgb\(from var\(--shade\) r g b \/ \.5\);/, 'and black at 50% in dark');
});

c.done();
