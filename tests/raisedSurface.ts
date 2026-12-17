// A raised theme (Default, Midsummer, Polar Night and Fog) draws its surfaces opaque, in the panel colour, lit from the top left
// by two shadows worked out from the board's own colour, so a board with a background of its own moves them. Every other
// theme draws them as it did before, which Clear and Lantern pin to the values the toolbar had without the raised look. Where
// transparency is reduced or more contrast is asked for, a raised surface also gets a 1 px edge on its fill layer, which
// fades with it.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { THEMES } from '../src/web/settings/themes.ts';
import { rgbOf } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

type Pixel = [number, number, number, number];

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  plain: Board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } },
  tinted: Board = { ...plain, bg: '#c9d6e8' };

// a theme's own colours, from the theme table, as the pixel a fill of each paints
const pixelOf = (id: string, token: 'panel' | 'bg' | 'border'): Pixel => {
  const theme = THEMES.find(t => t.id === id);
  if (!theme) throw new Error(`no theme ${id}`);
  const [r, g, b] = rgbOf(theme.tokens[token]);
  return [r, g, b, 1];
};
const BOARD_OWN: Pixel = [201, 214, 232, 1];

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
  assert.deepStrictEqual(
    shadows.map(s => s.size),
    ['-10px -10px 16px 0px', '-1px -1px 3px 0px', '1px 1px 6px 0px', '8px 8px 21px 0px', '1px 1px 1px 0px inset'],
    `${why}: the light falls from the top left, the shade to the bottom right, and a faint bevel lines the edge`,
  );
  const [hi, , lo, soft, rim] = shadows;
  assert.ok(hi && lo && soft && rim, `${why}: all of them are there`);
  assert.ok(
    (soft.colour[3] ?? 1) < 1 && (rim.colour[3] ?? 1) < 1,
    `${why}: the wide shade and the bevel let the panel through`,
  );
  assert.notDeepStrictEqual(hi.colour, board, `${why}: the light is not the board's colour`);
  assert.notDeepStrictEqual(lo.colour, board, `${why}: nor is the shade`);
  assert.ok(lightness(hi.colour) > lightness(board), `${why}: the light is lighter than the board`);
  assert.ok(lightness(lo.colour) < lightness(board), `${why}: the shade is darker than the board`);
};

const c = checks();
let lastLight: Pixel[] = [];

// every theme that is raised, the settings that choose it, and its id in the table
const RAISED: [name: string, settings: Record<string, unknown>, id: string][] = [
  ['Default light', { theme: 'light' }, 'default-light'],
  ['Default dark', { theme: 'dark' }, 'default-dark'],
  ['Midsummer', { theme: 'light', lightTheme: 'midsummer' }, 'midsummer-light'],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }, 'polar-night-dark'],
  ['Fog light', { theme: 'light', lightTheme: 'fog' }, 'fog-light'],
  ['Fog dark', { theme: 'dark', darkTheme: 'fog' }, 'fog-dark'],
];
for (const [name, settings, id] of RAISED) {
  const l = await open(settings);
  try {
    await c.check(`${name} raises the toolbar in its panel colour`, async () => {
      const t = await toolbar(l.page);
      litFrom(t.shadows, pixelOf(id, 'bg'), name);
      assert.deepStrictEqual(t.fill, pixelOf(id, 'panel'), 'its fill layer is the panel colour, opaque');
      if (id === 'fog-light') lastLight = t.shadows.map(s => s.colour);
    });
    await c.check(
      `${name}, with more contrast asked for, draws an edge, and only a closed picker's layer hides it`,
      async () => {
        await l.page.emulateMedia({ contrast: 'more' });
        const t = await toolbar(l.page);
        assert.deepStrictEqual(
          [t.edge.style, t.edge.width, t.edge.colour],
          ['solid', '1px', pixelOf(id, 'border')],
          'more contrast puts a 1 px edge in the border colour on the toolbar',
        );
        assert.strictEqual(await shut(l.page), '0', 'the shape picker, closed, shows none of its layers');
        await l.page.emulateMedia({ contrast: 'no-preference' });
        assert.strictEqual((await toolbar(l.page)).edge.style, 'none', 'and it is gone when the system stops asking');
      },
    );
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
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

const ownDefault = await open({ theme: 'light' }, tinted);
try {
  await c.check("Default's light and shade follow a board's own background too", async () => {
    litFrom(
      (await toolbar(ownDefault.page)).shadows,
      BOARD_OWN,
      'Default light on a board with a background of its own',
    );
  });
  assert.deepStrictEqual(ownDefault.errors, [], 'no page errors');
} finally {
  await ownDefault.close();
}

// the toolbar's look in Clear and in Lantern, as origin/feat/soft-ui computes it: the themes made for people who find
// see-through or soft panels hard to read, which the raised look leaves alone
const CLEAR = {
  boxShadow: 'rgba(150, 95, 35, 0.14) 0px 8px 26px 0px',
  own: 'rgba(0, 0, 0, 0)',
  fillCss: 'oklab(0.999994 0.0000455678 0.0000200868)',
};
const LANTERN = {
  boxShadow: 'rgba(0, 0, 0, 0.31) 0px 8px 26px 0px',
  own: 'rgba(0, 0, 0, 0)',
  fillCss: 'oklab(0.246337 -0.00218179 -0.00853075)',
};
const plainLook = async (page: Page) => {
  const { boxShadow, own, fillCss } = await toolbar(page);
  return { boxShadow, own, fillCss };
};
for (const [name, settings, was] of [
  ['Clear', { theme: 'light', lightTheme: 'clear' }, CLEAR],
  ['Lantern', { theme: 'dark', darkTheme: 'lantern' }, LANTERN],
] as const) {
  const l = await open(settings);
  try {
    await c.check(`${name} draws the toolbar as it did`, async () => {
      assert.deepStrictEqual(await plainLook(l.page), was);
    });
    await c.check(`${name}, with more contrast asked for, has no edge`, async () => {
      await l.page.emulateMedia({ contrast: 'more' });
      assert.strictEqual((await toolbar(l.page)).edge.style, 'none', 'only a raised theme draws one');
      await l.page.emulateMedia({ contrast: 'no-preference' });
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

c.done();
console.log('raisedSurface ok');
