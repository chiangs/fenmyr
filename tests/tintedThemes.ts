// The tinted raised themes (#1347), whose board is a real colour: where they sit in the picker, how strong a ground may be, and
// that words and cards still stand out on it. Plain Node: it reads the table. tests/themes.ts holds the promises every theme
// makes.
import assert from 'node:assert';
import { type Mode, THEMES } from '../src/web/settings/themes.ts';
import { apart, contrast, mixOklab, oklchOf, type Vision } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';

const TINTED: Record<Mode, string[]> = {
  light: ['cranberry-cream-light', 'cranberry-jam-light', 'pool-light'],
  dark: ['cranberry-jam-dark', 'moss-dark', 'pool-dark'],
};
const ORDER: Record<Mode, string[]> = {
  light: ['default-light', 'fog-light', 'midsummer-light', ...TINTED.light, 'clear-light'],
  dark: ['default-dark', 'fog-dark', 'polar-night-dark', ...TINTED.dark, 'lantern-dark'],
};
const MODES = ['light', 'dark'] as const;
const VISIONS: Vision[] = ['typical', 'protan', 'deutan', 'tritan'];
// the strongest ground the raised formulas are meant for: on a much stronger one the shade clips to a harsh colour (#1344)
const MOST_CHROMA: Record<Mode, number> = { light: 0.085, dark: 0.128 };

// what words and quieter words hold on the board. Light Pool's ground is deeper than the others', so there they hold less, still
// twice and more than the 4.5:1 of AA and above it for the quiet ones
const WORDS = { most: [11, 6.5], 'pool-light': [9, 5.8] } as const;

const themeById = (id: string) => {
  const t = THEMES.find(o => o.id === id);
  assert.ok(t, `${id} is in THEMES`);
  return t;
};
const tinted = (mode: Mode) => TINTED[mode].map(themeById);
const allTinted = () => MODES.flatMap(tinted);

const c = checks();

await c.check("the six are raised, AA, and between their mode's other raised themes and its accessible one", () => {
  for (const mode of MODES) {
    for (const t of tinted(mode))
      assert.deepStrictEqual([t.mode, t.surface, t.target], [mode, 'raised', 'aa'], `${t.id}: mode, surface, target`);
    assert.deepStrictEqual(
      THEMES.filter(t => t.mode === mode).map(t => t.id),
      ORDER[mode],
      `the ${mode} themes in the picker's order`,
    );
  }
});

await c.check('no ground is stronger than the raised formulas are meant for', () => {
  for (const t of allTinted()) {
    const chroma = oklchOf(t.tokens.bg)[1],
      most = MOST_CHROMA[t.mode];
    assert.ok(chroma <= most, `${t.id}: ${t.tokens.bg} has a chroma of ${chroma.toFixed(3)}, at most ${most}`);
  }
});

await c.check('words hold 11:1 on the board and quieter ones 6.5:1, and 9:1 and 5.8:1 on light Pool', () => {
  for (const t of allTinted()) {
    const { bg, ink, inkSoft } = t.tokens,
      [need, needSoft] = t.id === 'pool-light' ? WORDS['pool-light'] : WORDS.most,
      words = contrast(ink, bg),
      soft = contrast(inkSoft, bg);
    assert.ok(words >= need, `${t.id}: ${ink} on ${bg} is ${words.toFixed(2)}:1, needs ${need}`);
    assert.ok(soft >= needSoft, `${t.id}: ${inkSoft} on ${bg} is ${soft.toFixed(2)}:1, needs ${needSoft}`);
  }
});

await c.check("no card is the ground's own colour, for any kind of colour vision", () => {
  for (const t of allTinted())
    for (const [key, { fill }] of Object.entries(t.tokens.cards))
      for (const vision of VISIONS) {
        const gap = apart(fill, t.tokens.bg, vision);
        assert.ok(gap >= 0.02, `${t.id}: ${key} ${fill} is ${gap.toFixed(4)} from the board (${vision}), needs 0.02`);
      }
});

await c.check('the near-black accent is light enough to show its hover', () => {
  for (const t of tinted('light')) {
    const { accent, accentDim } = t.tokens,
      hovered = mixOklab(accent, '#000000', Number.parseFloat(accentDim) / 100),
      got = contrast(accent, hovered);
    assert.ok(got >= 1.15, `${t.id}: ${accent} to ${hovered} is ${got.toFixed(3)}:1, needs 1.15`);
  }
});

c.done();
console.log('TINTED THEMES OK');
