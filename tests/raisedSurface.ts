// A raised theme (Fog) draws its surfaces opaque, in the panel colour, lit from the top left by two shadows worked out from
// the board's own colour, so a board with a background of its own moves them. Every other theme draws them as it did
// before, which Default pins to the values the toolbar had without the raised look. Where transparency is reduced or more
// contrast is asked for, a raised surface also gets a 1 px edge on its fill layer, which fades with it.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

type Pixel = [number, number, number, number];

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  plain: Board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } },
  tinted: Board = { ...plain, bg: '#c9d6e8' };

// Fog's own board colours, from the theme table, as the pixel a fill of each paints
const FOG_LIGHT: Pixel = [232, 234, 236, 1];
const FOG_DARK: Pixel = [43, 46, 51, 1];
const BOARD_OWN: Pixel = [201, 214, 232, 1];
const BORDER_LIGHT: Pixel = [195, 200, 206, 1];

// what the toolbar draws: its shadow as the page computes it and each shadow of it (the colour as a pixel, then its offsets and
// blur), its own fill, the fill layer that glass and raised surfaces paint it with, as the page computes it and as a pixel, and
// the edge that layer has when one is asked for
const toolbar = async (page: Page) => {
  await still(page);
  return page.evaluate(() => {
    const tools = document.querySelector('#tools');
    if (!tools) throw new Error('no toolbar');
    const top = (list: string) => {
      const parts: string[] = [];
      let depth = 0,
        from = 0;
      [...list].forEach((ch, i) => {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && depth === 0) {
          parts.push(list.slice(from, i).trim());
          from = i + 1;
        }
      });
      parts.push(list.slice(from).trim());
      return parts.filter(p => p !== 'none');
    };
    const shadows = top(getComputedStyle(tools).boxShadow).map(s => {
      const colour = /^\w+\([^)]*\)/.exec(s)?.[0] ?? s;
      return { colour: window.__paint(colour), size: s.slice(colour.length).trim() };
    });
    const layer = getComputedStyle(tools, '::after');
    return {
      boxShadow: getComputedStyle(tools).boxShadow,
      shadows,
      own: getComputedStyle(tools).backgroundColor,
      fillCss: layer.backgroundColor,
      fill: window.__paint(layer.backgroundColor),
      edge: { style: layer.outlineStyle, width: layer.outlineWidth, colour: window.__paint(layer.outlineColor) },
    };
  });
};
const shut = (page: Page) =>
  page.evaluate(() => {
    const shape = document.querySelector('#shapePick');
    if (!shape) throw new Error('no shape picker');
    return getComputedStyle(shape, '::after').opacity;
  });

const lightness = ([r, g, b]: Pixel) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const open = async (settings: Record<string, unknown>, board: Board = plain) => {
  const l = await launch({ boards: [board], open: board.id, settings });
  await installPaint(l.page);
  return l;
};
// the light and then the shade, one each side of the board's colour
const litFrom = (shadows: Awaited<ReturnType<typeof toolbar>>['shadows'], board: Pixel, why: string) => {
  assert.strictEqual(shadows.length, 2, `${why}: two shadows`);
  const [hi, lo] = shadows;
  assert.ok(hi && lo, `${why}: both are there`);
  assert.deepStrictEqual(hi.size, '-8px -8px 18px 0px', `${why}: the light falls from the top left`);
  assert.deepStrictEqual(lo.size, '9px 10px 22px 0px', `${why}: the shade falls to the bottom right`);
  assert.notDeepStrictEqual(hi.colour, board, `${why}: the light is not the board's colour`);
  assert.notDeepStrictEqual(lo.colour, board, `${why}: nor is the shade`);
  assert.ok(lightness(hi.colour) > lightness(board), `${why}: the light is lighter than the board`);
  assert.ok(lightness(lo.colour) < lightness(board), `${why}: the shade is darker than the board`);
};

const c = checks();
let lastLight: Pixel[] = [];

const fog = await open({ theme: 'light', lightTheme: 'fog' });
try {
  await c.check('Fog light raises the toolbar in the board colour', async () => {
    const t = await toolbar(fog.page);
    litFrom(t.shadows, FOG_LIGHT, 'Fog light');
    assert.deepStrictEqual(t.fill, FOG_LIGHT, 'its fill layer is the board colour, opaque');
    lastLight = t.shadows.map(s => s.colour);
  });
  await c.check('a closed picker draws its edge on a layer that is not shown', async () => {
    await fog.page.emulateMedia({ contrast: 'more' });
    const t = await toolbar(fog.page);
    assert.deepStrictEqual(
      [t.edge.style, t.edge.width, t.edge.colour],
      ['solid', '1px', BORDER_LIGHT],
      'more contrast puts a 1 px edge in the border colour on the toolbar',
    );
    assert.strictEqual(await shut(fog.page), '0', 'the shape picker, closed, shows none of its layers');
    await fog.page.emulateMedia({ contrast: 'no-preference' });
    assert.strictEqual((await toolbar(fog.page)).edge.style, 'none', 'and it is gone when the system stops asking');
  });
  assert.deepStrictEqual(fog.errors, [], 'no page errors');
} finally {
  await fog.close();
}

const own = await open({ theme: 'light', lightTheme: 'fog' }, tinted);
try {
  await c.check("a board's own background moves the light and the shade", async () => {
    const t = await toolbar(own.page);
    litFrom(t.shadows, BOARD_OWN, 'Fog light on a board with a background of its own');
    assert.notDeepStrictEqual(
      t.shadows.map(s => s.colour),
      lastLight,
      'the shadows are not the ones the plain board has',
    );
  });
  assert.deepStrictEqual(own.errors, [], 'no page errors');
} finally {
  await own.close();
}

const dark = await open({ theme: 'dark', darkTheme: 'fog' });
try {
  await c.check('Fog dark raises the toolbar in its own board colour', async () => {
    const t = await toolbar(dark.page);
    litFrom(t.shadows, FOG_DARK, 'Fog dark');
    assert.deepStrictEqual(t.fill, FOG_DARK, 'its fill layer is the board colour, opaque');
  });
  assert.deepStrictEqual(dark.errors, [], 'no page errors');
} finally {
  await dark.close();
}

// the toolbar's look in Default, as origin/feat/soft-ui computes it
const DEFAULT_LIGHT = {
  boxShadow: 'rgba(150, 95, 35, 0.14) 0px 8px 26px 0px',
  own: 'rgba(0, 0, 0, 0)',
  fillCss: 'oklab(0.999994 0.0000455678 0.0000200868 / 0.62)',
};
const DEFAULT_DARK = {
  boxShadow: 'rgba(0, 0, 0, 0.31) 0px 8px 26px 0px',
  own: 'rgba(0, 0, 0, 0)',
  fillCss: 'oklab(0.245599 0.00206974 0.0139936 / 0.6)',
};
const plainLook = async (page: Page) => {
  const { boxShadow, own, fillCss } = await toolbar(page);
  return { boxShadow, own, fillCss };
};
const base = await open({ theme: 'light' });
try {
  await c.check('Default light draws the toolbar as it did', async () => {
    assert.deepStrictEqual(await plainLook(base.page), DEFAULT_LIGHT);
  });
  await c.check('Default light, with more contrast asked for, has no edge', async () => {
    await base.page.emulateMedia({ contrast: 'more' });
    assert.strictEqual((await toolbar(base.page)).edge.style, 'none', 'only a raised theme draws one');
    await base.page.emulateMedia({ contrast: 'no-preference' });
  });
  await c.check('Default dark draws the toolbar as it did', async () => {
    await base.page.click('#gearBtn');
    await base.page.click('#setTabs [data-tab="appearance"]');
    await base.page.click('#settings [data-seg="theme"] [data-v="dark"]');
    assert.deepStrictEqual(await plainLook(base.page), DEFAULT_DARK);
  });
  assert.deepStrictEqual(base.errors, [], 'no page errors');
} finally {
  await base.close();
}

c.done();
console.log('raisedSurface ok');
