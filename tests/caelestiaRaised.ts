// Follow Caelestia on a raised theme (#1041): the scheme's surface is the board and its surface container the panel, and what a raised
// surface is lit and shaded with comes from that board and not from the theme's own. The tokens a raised look reads, the accent's mark
// and glow, a text field's edge and a Splash card's colour, reach the page as the scheme's, held to the theme's contrast, and a near-black
// scheme and a near-white one, where the light or the shade has little room, still keep them.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { caelestiaTokens } from '../src/web/settings/caelestia.ts';
import { DERIVED } from '../src/web/settings/derived.ts';
import { THEMES } from '../src/web/settings/themes.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-cae-raised-'));
process.env.XDG_STATE_HOME = state;
const { read } = await import('../src/host/theme.ts');

type Look = { name: string; scheme: string; theme: string; settings: Record<string, unknown> };
const LOOKS: Look[] = [
  { name: 'near-black on Default', scheme: 'black', theme: 'default-dark', settings: { theme: 'dark' } },
  {
    name: 'near-black on Polar Night',
    scheme: 'black',
    theme: 'polar-night-dark',
    settings: { theme: 'dark', darkTheme: 'polar-night' },
  },
  { name: 'near-white on Default', scheme: 'white', theme: 'default-light', settings: { theme: 'light' } },
  {
    name: 'near-white on Midsummer',
    scheme: 'white',
    theme: 'midsummer-light',
    settings: { theme: 'light', lightTheme: 'midsummer' },
  },
];

const themeNamed = (id: string) => {
  const t = THEMES.find(x => x.id === id);
  assert(t, id);
  return t;
};
// the light or the shade of a raised surface for a board colour, written the way derived.ts writes it for the theme's mode
const expression = (name: '--lift-hi' | '--lift-lo', mode: 'light' | 'dark', board: string) => {
  const e = DERIVED[name];
  assert(Array.isArray(e), `${name} has a light and a dark expression`);
  return (mode === 'dark' ? e[1] : e[0]).replace('var(--board)', board);
};

// the toolbar's shadows as the page draws them, the light first, and the tokens the page was given, each as a pixel
const read_ = async (page: Page, expect: Record<string, string>) => {
  await still(page);
  return page.evaluate(
    ([names, paints]) => {
      const tools = document.querySelector('#tools');
      if (!tools) throw new Error('no toolbar');
      const body = getComputedStyle(document.body),
        list = getComputedStyle(tools).boxShadow.match(/(?:rgba?|oklab|oklch|color)\([^)]*\)/g) ?? [];
      return {
        kind: body.getPropertyValue('--surface-kind').trim(),
        shadows: list.map(s => window.__paint(s)),
        fill: window.__paint(getComputedStyle(tools, '::after').backgroundColor),
        tokens: Object.fromEntries(names.map(n => [n, window.__paint(body.getPropertyValue(n).trim())])),
        dim: body.getPropertyValue('--accent-dim').trim(),
        expected: Object.fromEntries(Object.entries(paints).map(([k, css]) => [k, window.__paint(css)])),
      };
    },
    [
      [
        '--board',
        '--panel',
        '--accent-mark',
        '--accent-glow',
        '--field-edge',
        '--dot-butter',
        '--dot-mint',
        '--lift-hi',
      ],
      expect,
    ] as const,
  );
};

const c = checks();
for (const look of LOOKS) {
  fs.mkdirSync(path.join(state, 'caelestia'), { recursive: true });
  fs.copyFileSync(
    path.join(import.meta.dirname, 'fixtures/caelestia', `${look.scheme}.json`),
    path.join(state, 'caelestia', 'scheme.json'),
  );
  const scheme = read(),
    theme = themeNamed(look.theme);
  assert(scheme, `${look.scheme} is read as a scheme`);
  const tokens = caelestiaTokens(scheme, theme),
    mode = theme.mode,
    // smooth, whose light and shade are derived.ts's; tests/cardGround.ts and tests/ownWells.ts hold the matte finish's
    l = await launch({ settings: { ...look.settings, caelestia: true, matte: false }, env: { XDG_STATE_HOME: state } });
  try {
    await l.page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
    await installPaint(l.page);
    const got = await read_(l.page, {
      board: tokens.bg,
      panel: tokens.panel,
      mark: tokens.accentMark,
      glow: tokens.accentGlow,
      edge: tokens.fieldEdge,
      butter: tokens.cards.butter?.dot ?? '',
      mint: tokens.cards.mint?.dot ?? '',
      hi: expression('--lift-hi', mode, tokens.bg),
      lo: expression('--lift-lo', mode, tokens.bg),
      ownHi: expression('--lift-hi', mode, theme.tokens.bg),
      ownLo: expression('--lift-lo', mode, theme.tokens.bg),
    });
    await c.check(`${look.name}: the theme's surface is still raised, on the scheme's board and panel`, () => {
      assert.strictEqual(got.kind, 'raised');
      assert.deepStrictEqual(got.tokens['--board'], got.expected.board, 'the board is the scheme surface');
      assert.deepStrictEqual(got.tokens['--panel'], got.expected.panel, 'the panel is its surface container');
      assert.deepStrictEqual(got.fill, got.expected.panel, 'the toolbar is filled with the panel, opaque');
    });
    await c.check(`${look.name}: the light and the shade come from the scheme's board, not the theme's`, () => {
      // the toolbar rests in the window's well and draws the shade alone, first; the light is the one its raised controls draw
      assert.deepStrictEqual(got.shadows[0], got.expected.lo, 'the toolbar is shaded from the scheme board');
      assert.deepStrictEqual(got.tokens['--lift-hi'], got.expected.hi, 'and the light is worked out from it');
      assert.notDeepStrictEqual(got.expected.hi, got.expected.ownHi, 'which is not the light the theme draws');
      assert.notDeepStrictEqual(got.expected.lo, got.expected.ownLo, 'nor the shade');
    });
    await c.check(`${look.name}: the accent's mark and glow, the field's edge and the dots are the scheme's`, () => {
      assert.deepStrictEqual(got.tokens['--accent-mark'], got.expected.mark, 'accent mark');
      assert.deepStrictEqual(got.tokens['--accent-glow'], got.expected.glow, 'accent glow');
      assert.deepStrictEqual(got.tokens['--field-edge'], got.expected.edge, 'field edge');
      assert.deepStrictEqual(got.tokens['--dot-butter'], got.expected.butter, 'Cloudberry dot');
      assert.deepStrictEqual(got.tokens['--dot-mint'], got.expected.mint, 'Moss dot');
      assert.strictEqual(got.dim, tokens.accentDim, 'the share a main action darkens by');
      const own = caelestiaTokens({ ...scheme, colours: { ...scheme.colours, primary: '#ff00aa' } }, theme);
      assert.notStrictEqual(own.accentMark, tokens.accentMark, 'a different accent gives a different mark');
    });
    assert.deepStrictEqual(l.errors, [], `${look.name}: no page errors`);
  } finally {
    await l.close();
  }
}
fs.rmSync(state, { recursive: true, force: true });
c.done();
console.log('CAELESTIA RAISED OK');
