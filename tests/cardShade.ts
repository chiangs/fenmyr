// Card style set to Raised or Splash gives every other card with a paper (a colour, a voice memo, a video, a link, a canvas, a screen,
// an image, a Spotify card, a font and a vault note) the shade the notes, lists and docs have, with no light at the top left, and
// changes nothing else about them. Flat and a picture of the board leave them as they were, a card on a section with a colour is
// shaded from that section, and Clear and Lantern have no shade at all. A video's strip is its paper's colour, so its words read in dark.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { typesWith } from '../src/shared/cardTypes.ts';
import { contrast } from '../src/web/ui/color.ts';
import { hex, parts } from './support/cardLook.ts';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more = {}) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  r: 0,
  ...more,
});
const board: Board = {
  id: 'b',
  name: 'B',
  cards: [
    at('ground', 'section', 0, 420, 420, 260, { name: 'Ground', color: 'butter' }),
    at('note', 'note', 0, 0, 200, 120, { color: 'mint', body: 'A note' }),
    at('colour', 'colour', 240, 0, 120, 150, { hex: '#F6B45E', name: 'Bubblegum' }),
    at('voiceMemo', 'voiceMemo', 400, 0, 290, 150),
    at('video', 'video', 720, 0, 360, 246),
    at('link', 'link', 240, 180, 260, 60, { url: 'https://example.com', title: 'A link' }),
    at('canvas', 'canvas', 460, 280, 260, 180, { name: 'A canvas' }),
    at('screen', 'screen', 760, 280, 200, 300, { name: 'A screen' }),
    at('clear', 'screen', 1000, 280, 200, 300, { name: 'No fill', fill: 'none' }),
    at('image', 'image', 1120, 0, 160, 110, { src: 'stamps/myra-happy.png' }),
    at('spotify', 'spotify', 1120, 130, 300, 110, { url: 'https://open.spotify.com/', title: 'A song' }),
    at('font', 'font', 460, 480, 260, 180, { font: 'Figtree', sample: 'Aa' }),
    at('vaultNote', 'vaultNote', 760, 600, 240, 150, { title: 'A vault note', path: 'a.md' }),
    at('onGround', 'link', 60, 500, 260, 60, { url: 'https://example.com', title: 'On it' }),
  ],
  links: [],
  tray: [],
  view: { x: 120, y: 120, z: 0.8 },
};
const SHADED = ['colour', 'voiceMemo', 'video', 'link', 'canvas', 'screen', 'image', 'spotify', 'font', 'vaultNote'];
const SHADE = ['1px 1px 6px 0px', '8px 8px 21px 0px'];
const LOOKS = [
  ['light', { theme: 'light', lightTheme: 'fog' }],
  ['dark', { theme: 'dark', darkTheme: 'pool' }],
] as const;

// each card's paper as it is drawn: its shadows without the ones that draw nothing, and its fill
const papers = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>('#cards > .card')].map(el => {
        const css = getComputedStyle(el.querySelector('.screen-paper') ?? el.querySelector('.card-paper') ?? el);
        return [el.dataset.id ?? '', { shadow: css.boxShadow, fill: css.backgroundColor, radius: css.borderRadius }];
      }),
    ),
  );
type Papers = Awaited<ReturnType<typeof papers>>;
const paper = (all: Papers, id: string) => {
  const got = all[id];
  if (!got) throw new Error(`no card ${id}`);
  return got;
};
const isShaded = (shadow: string) => SHADE.every(s => shadow.includes(s));
const read = async (settings: Record<string, unknown>, then?: (page: Page) => Promise<unknown>) => {
  const l = await launch({ boards: [board], open: 'b', settings });
  try {
    await still(l.page);
    await then?.(l.page);
    await still(l.page);
    return await papers(l.page);
  } finally {
    await l.close();
  }
};

const c = checks();

await c.check('the table says which cards take the shade', () => {
  assert.deepStrictEqual([...typesWith('shaded')].sort(), [...SHADED].sort());
});

for (const [mode, settings] of LOOKS) {
  const [flat, ...drawn] = await Promise.all(
    ['flat', 'raised', 'splash'].map(cardStyle => read({ ...settings, cardStyle })),
  );
  if (!flat) throw new Error('Flat was not read');
  await c.check(`${mode}: Flat gives no card the shade`, () => {
    for (const id of SHADED) assert.ok(!isShaded(paper(flat, id).shadow), `${id}: ${paper(flat, id).shadow}`);
  });
  for (const [i, style] of ['Raised', 'Splash'].entries()) {
    const all = drawn[i];
    if (!all) throw new Error(`${style} was not read`);
    await c.check(`${mode}: ${style} gives each the shade of a note, with no light, and keeps its fill`, () => {
      const note = paper(all, 'note').shadow;
      assert.ok(isShaded(note), `the note is shaded: ${note}`);
      for (const id of SHADED) {
        const got = paper(all, id);
        if (id === 'screen') {
          assert.ok(isShaded(got.shadow), `screen: ${got.shadow}`);
          assert.ok(got.shadow.includes('0px 0px 0px 1px'), `the screen keeps its hairline: ${got.shadow}`);
        } else assert.strictEqual(got.shadow, note, `${id} has the note's shadow`);
        assert.ok(!/-\d+px/.test(got.shadow), `${id} has no light at its top left: ${got.shadow}`);
        assert.deepStrictEqual(
          [got.fill, got.radius],
          [paper(flat, id).fill, paper(flat, id).radius],
          `${id}: its fill`,
        );
      }
    });
    await c.check(`${mode}: ${style} leaves a screen with no fill bare, and shades a card from its section`, () => {
      assert.strictEqual(paper(all, 'clear').shadow, 'none');
      assert.ok(isShaded(paper(all, 'onGround').shadow));
      assert.notStrictEqual(paper(all, 'onGround').shadow, paper(all, 'link').shadow, 'the section colours the shade');
    });
  }
}

const [exported, ...outlined] = await Promise.all([
  read({ theme: 'light', lightTheme: 'fog', cardStyle: 'raised' }, page =>
    page.evaluate(() => document.body.classList.add('exporting')),
  ),
  read({ theme: 'light', lightTheme: 'clear', cardStyle: 'raised' }),
  read({ theme: 'dark', darkTheme: 'lantern', cardStyle: 'raised' }),
]);
await c.check('a picture of the board, Clear and Lantern draw no shade', () => {
  for (const all of [exported, ...outlined])
    for (const id of ['note', ...SHADED])
      assert.ok(!isShaded(paper(all, id).shadow), `${id}: ${paper(all, id).shadow}`);
});

for (const [mode, settings] of LOOKS) {
  const l = await launch({ boards: [board], open: 'b', settings });
  try {
    await installPaint(l.page);
    await still(l.page);
    await c.check(`${mode}: the words on the strip of a video saved with no colour read at 4.5:1`, async () => {
      const words = await parts(l.page, 'video', { file: '.vd-file' });
      const [strip, under] = await l.page.evaluate(() =>
        ['.vd-bar', ':scope > .card-paper'].map(sel => {
          const el = document.querySelector('#cards [data-id="video"]')?.querySelector(sel);
          if (!el) throw new Error(`no ${sel}`);
          return window.__paint(getComputedStyle(el).backgroundColor);
        }),
      );
      assert.deepStrictEqual(strip, under, "the strip is the paper's colour");
      for (const { fg, bg } of words) {
        const got = contrast(hex(fg), hex(bg));
        assert.ok(got >= 4.5, `${hex(fg)} on ${hex(bg)} is ${got.toFixed(2)}:1`);
      }
    });
  } finally {
    await l.close();
  }
}

c.done();
console.log('CARD SHADE OK');
