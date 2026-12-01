// Text and icons on frosted glass stay readable in every look (#589). A glass surface has no colour of its own: what is
// behind its ink is the board, blurred, saturated and dimmed, with the surface's fill laid over it at the tint and a white
// highlight over that (tests/support/glassGround.ts works it out as Chrome paints it). So this reads each look's own tokens
// in the page, opens each glass surface, finds the text and icons that paint straight on the glass, and holds them to 4.5:1
// (text) and 3:1 (icons) over the bare board, a Snow, Cloudberry, Lingonberry and Fjord card and a board in the look's own
// ink, with the highlight at its strongest and at none. Lower a theme's tint, raise its highlight or change its dim past
// that and this fails with the look, the surface, the element and the numbers. An ink on an opaque pill of its own (a lit
// tool) paints on that pill, so the glass does not matter to it and it is left out; a see-through pill is laid over the
// glass. The ground is worked out, not painted, so each look first holds it to a real pixel: the toolbar's bare padding
// over the board and over a pink card.
import assert from 'node:assert';
import { contrast, hexOf, type Rgb } from '../src/web/ui/color.ts';
import { wireframeBoard } from './fixtures/boards.ts';
import { type Glass, over, sheenAt, through } from './support/glassGround.ts';
import { backdrops, type Ink, inksOn, pixelAt } from './support/glassInks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const TEXT = 4.5;
const ICON = 3;
// how far a worked-out ground may be from the painted pixel, in 0 to 255 steps: the compositor rounds after each layer
const PIXEL_OFF = 3;

type Look = { name: string; settings: Record<string, unknown> };
// Clear and Lantern show their glass solid until Solid panels is turned off, which is the glass this test is about
const LOOKS: Look[] = [
  { name: 'Default light', settings: { theme: 'light', lightTheme: 'default' } },
  { name: 'Default dark', settings: { theme: 'dark', darkTheme: 'default' } },
  { name: 'Midsummer', settings: { theme: 'light', lightTheme: 'midsummer' } },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' } },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear', solidPanels: false } },
  { name: 'Lantern', settings: { theme: 'dark', darkTheme: 'lantern', solidPanels: false } },
];

const card = (id: string, type: string, x: number, y: number, w: number, h: number, more: object) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  r: 0,
  color: 'white',
  ...more,
});
// the wireframe board, with a note, a shape and a picture for the selection bar to be on, and a pink card far to the right
// of everything, which only the check of the ground pans under the toolbar
const board = (() => {
  const wire = wireframeBoard();
  return {
    ...wire,
    cards: [
      ...wire.cards,
      card('note', 'note', -900, 0, 220, 140, { name: '', text: 'A note', color: 'butter' }),
      card('shape', 'shape', -900, 300, 100, 100, { shape: 'rect' }),
      card('pic', 'image', -900, 600, 200, 150, { src: 'stamps/myra-happy.png' }),
      card('wash', 'note', 6000, -1500, 2000, 4000, { name: '', text: '', color: 'pink' }),
    ],
  };
})();

type Surface = { name: string; host: string; open?: () => Promise<void>; close?: () => Promise<void> };
type Row = { text: number; icon: number; inks: number; skipped: number };
type Worst = { ratio: number; ink: Ink; backdrop: string; ground: Rgb; sheen: number };

// the least contrast an ink has over the glass, over every backdrop and at every strength of the highlight
function worst(g: Glass, ink: Ink, backs: [string, Rgb][]): Worst {
  let found: Worst | null = null;
  for (const [backdrop, rgb] of backs)
    for (const sheen of [0, ...g.sheen]) {
      let ground = through(g, rgb, sheen);
      for (const plate of ink.plates) ground = over(plate.rgb, plate.alpha, ground);
      const ratio = contrast(hexOf(over(ink.rgb, ink.alpha, ground)), hexOf(ground));
      if (!found || ratio < found.ratio) found = { ratio, ink, backdrop, ground, sheen };
    }
  if (!found) throw new Error('no backdrops to read the glass over');
  return found;
}

const failed: string[] = [];
const table: string[] = [];
const fixed = (n: number) => n.toFixed(2);
const cell = (n: number) => (Number.isFinite(n) ? fixed(n) : '-').padStart(5);

for (const look of LOOKS) {
  const l = await launch({ boards: [board], open: 'wire', settings: look.settings });
  const { page } = l;
  try {
    await installPaint(page);
    const backs = await backdrops(page);
    const back = (label: string): Rgb => backs.find(b => b[0] === label)?.[1] ?? [0, 0, 0];
    const rows = new Map<string, Row>();

    const shown = async (selector: string) => {
      await page.waitForFunction(
        s => document.querySelector(s)?.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
        selector,
      );
      await still(page);
    };
    const pan = async (y: number, x = 300) => {
      await page.evaluate(
        ([to, at]) => {
          const v = window.__fenmyr.view;
          v.x = at ?? 0;
          v.y = to ?? 0;
          v.z = 0.3;
          window.__fenmyr.applyView(0);
        },
        [y, x],
      );
      await still(page);
    };
    const key = (k: string) => () => page.keyboard.press(k);
    const tool = (kind: string) => () => page.click(`#tools [data-add="${kind}"]`);
    const putAway = key('Escape');
    const select = (id: string) => () => page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
    const nothing = () => page.evaluate(() => window.__fenmyr.selectOnly([]));
    const bar = (what: string, id: string): Surface => ({
      name: `the selection bar on ${what}`,
      host: '#selbar',
      open: select(id),
      close: nothing,
    });
    const surfaces: Surface[] = [
      { name: 'the toolbar', host: '#tools' },
      { name: 'Zoom', host: '.box[data-box="zoom"]' },
      { name: 'Boards', host: '.box[data-box="boards"]' },
      { name: 'Layers', host: '.box[data-box="layers"]' },
      { name: 'Board colours', host: '.box[data-box="colors"]' },
      { name: 'Unsorted', host: '#tray' },
      { name: 'her button', host: '#mPill' },
      {
        name: 'the board heading',
        host: '.top',
        open: async () => {
          await pan(30);
          await page.waitForSelector('.top.covered');
        },
        close: async () => {
          await pan(110);
          await page.waitForSelector('.top:not(.covered)');
        },
      },
      bar('a note', 'note'),
      bar('a shape', 'shape'),
      bar('a picture', 'pic'),
      bar('a screen', 'signin'),
      { name: 'the drawing bar', host: '#drawbar', open: key('p'), close: putAway },
      { name: 'the Wireframe bar', host: '#screenbar', open: key('w'), close: putAway },
      { name: 'the shape picker', host: '#shapePick', open: tool('shape'), close: putAway },
      { name: 'Templates', host: '#tplPick', open: tool('tpl'), close: putAway },
      { name: 'the stamp wheel', host: '#stampWheel', open: tool('stamp'), close: putAway },
      {
        name: 'the stamp picker',
        host: '#stampPick',
        open: async () => {
          await tool('stamp')();
          await shown('#stampWheel');
          await page.click('#wsMid');
        },
        close: putAway,
      },
      { name: 'the Pieces panel', host: '#piecePick', open: select('signin'), close: nothing },
      { name: 'her chat', host: '#mChat', open: () => page.click('#mPill'), close: () => page.click('#mcClose') },
    ];

    // the toolbar's glass over a flat backdrop, as worked out and as painted at the middle of its top padding
    const model = async (label: string, backdrop: Rgb) => {
      const { glass } = await inksOn(page, '#tools');
      const box = await page.evaluate(() => {
        const r = document.getElementById('tools')?.getBoundingClientRect();
        return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
      });
      assert.ok(box, 'the toolbar is on the page');
      const x = Math.round(box.x + box.width / 2),
        y = Math.round(box.y + 3);
      const along = (x - box.x + (y - box.y)) / (box.width + box.height);
      const expected = through(glass, backdrop, sheenAt(glass.sheen, along));
      const painted = await pixelAt(page, x, y);
      if (painted.some((c, i) => Math.abs(c - (expected[i] ?? 0)) > PIXEL_OFF))
        failed.push(
          `${look.name}: over ${label} the toolbar's glass paints ${hexOf(painted)} but the ground worked out is ${hexOf(expected)}, so this test's model of the glass is wrong`,
        );
    };
    await pan(110);
    await model('the bare board', back('the bare board'));
    await pan(110, -700);
    const wash = await page.evaluate(() => {
      const paper = document.querySelector('.card[data-id="wash"] .card-paper');
      if (!paper) throw new Error('the pink card is not on the screen');
      const [r = 0, g = 0, b = 0] = window.__paint(getComputedStyle(paper).backgroundColor);
      return [r, g, b] satisfies Rgb;
    });
    const pink = back('a Lingonberry card');
    if (wash.some((c, i) => Math.abs(c - (pink[i] ?? 0)) > 1))
      failed.push(`${look.name}: a pink card is drawn ${hexOf(wash)}, not the ${hexOf(pink)} of --card-pink`);
    await model('a pink card', wash);
    await pan(110);

    for (const s of surfaces) {
      const what = `${look.name}, ${s.name}`;
      await s.open?.();
      await shown(s.host);
      const seen = await inksOn(page, s.host);
      await s.close?.();
      await still(page);

      if (!seen.glass.seeBefore.includes('blur') || seen.glass.tint >= 1 || !seen.drawn) {
        failed.push(`${what}: it is not drawn as glass, so there is nothing here to test (${JSON.stringify(seen)})`);
        continue;
      }
      if (seen.inks.length === 0) {
        failed.push(`${what}: no text or icon of it paints on the glass (${seen.opaque} are on opaque pills)`);
        continue;
      }
      // the same ink on many controls is one finding
      const found = new Map<string, Worst & { count: number }>();
      for (const ink of seen.inks) {
        const w = worst(seen.glass, ink, backs);
        const id = `${ink.kind} ${hexOf(ink.rgb)} ${ink.alpha} ${JSON.stringify(ink.plates)}`;
        const was = found.get(id);
        found.set(id, { ...(was && was.ratio <= w.ratio ? was : w), count: (was?.count ?? 0) + 1 });
      }
      const row = rows.get(s.name) ?? { text: Infinity, icon: Infinity, inks: 0, skipped: 0 };
      row.inks += seen.inks.length;
      row.skipped += seen.opaque + seen.unread;
      for (const w of found.values()) {
        const need = w.ink.kind === 'text' ? TEXT : ICON;
        row[w.ink.kind] = Math.min(row[w.ink.kind], w.ratio);
        if (w.ratio >= need) continue;
        const like = w.count > 1 ? ` (and ${w.count - 1} like it)` : '';
        const fade = w.ink.alpha < 1 ? ` at ${fixed(w.ink.alpha)}` : '';
        failed.push(
          `${what}: ${w.ink.kind} ${w.ink.name}${like} is ${hexOf(w.ink.rgb)}${fade} over ${w.backdrop} (${hexOf(back(w.backdrop))}), ` +
            `ground ${hexOf(w.ground)} with the highlight at ${Math.round(w.sheen * 100)}%: ${fixed(w.ratio)}:1, needs ${need}:1`,
        );
      }
      rows.set(s.name, row);
    }
    for (const [name, r] of rows)
      table.push(
        `${look.name.padEnd(14)} ${name.padEnd(34)} ${cell(r.text)} ${cell(r.icon)}   ${r.inks} inks, ${r.skipped} on pills of their own`,
      );
    assert.deepStrictEqual(l.errors, [], `${look.name}: no page errors`);
  } finally {
    await l.close();
  }
}
console.log(
  `${'look'.padEnd(14)} ${'surface'.padEnd(34)}  text  icon   (the lowest ratio on any backdrop)\n${table.join('\n')}`,
);
assert.deepStrictEqual(failed, [], `${failed.length} checks failed:\n${failed.join('\n')}`);
console.log('GLASS CONTRAST OK');
