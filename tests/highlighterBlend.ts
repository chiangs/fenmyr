// The highlighter blends with what is under it as a real one does, and the test reads it in the pixels people see. In a light
// mode it multiplies, so a dark marker stroke stays dark under it. In a dark mode it is laid over at .38 as it always was,
// because multiply over a dark board turns it nearly black. Over bare paper it looks as it did before in both. The blend sits
// on the card, which is its own stacking context, so a blend on the path alone would have nothing to multiply with. The
// pixels are read from a screenshot. tests/drawingPicture.ts reads a sketch's picture, where all the strokes are one SVG.
import assert from 'node:assert';
import { INKS } from '../src/web/tools/ink.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

// A dark marker across the board and a butter highlighter down it. The marker's ink is a colour, not the pen's own, so it is
// the same dark in both modes. Both are slow along a straight line, so they are as wide as their size makes them.
const stroke = (id: string, x: number, y: number, w: number, h: number, pts: number[][], more: object) => ({
  id,
  type: 'drawing',
  x,
  y,
  w,
  h,
  ow: w,
  oh: h,
  pts,
  size: 'l',
  ...more,
});
const across = Array.from({ length: 40 }, (_, i) => [10 + i * 7, 30, i * 80]);
const down = Array.from({ length: 40 }, (_, i) => [30, 10 + i * 5, i * 80]);
const MARKER = INKS.ink ?? '';
const board = {
  id: 'b',
  name: 'B',
  cards: [
    stroke('marker', 0, 0, 300, 60, across, { pen: 'marker', ink: MARKER }),
    stroke('hi', 100, -80, 60, 220, down, { pen: 'hi', ink: 'butter' }),
  ],
  links: [],
  tray: [],
  view: { x: 300, y: 300, z: 1 },
};

type Pixel = number[];
const channels = (hex: string): Pixel => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
const BUTTER = channels(INKS.butter ?? '');
const ALPHA = 0.38;
// What a highlighter of that ink at .38 makes of what is under it: plain lays the ink over it, multiply lays the ink times
// what is under it over it.
const plain = (under: Pixel) => under.map((u, i) => u * (1 - ALPHA) + (BUTTER[i] ?? 0) * ALPHA);
const multiplied = (under: Pixel) => under.map((u, i) => u * (1 - ALPHA) + ((u * (BUTTER[i] ?? 0)) / 255) * ALPHA);
const apart = (a: Pixel, b: Pixel) => a.reduce((sum, v, i) => sum + Math.abs(v - (b[i] ?? 0)), 0);
const within = (a: Pixel, b: Pixel, by: number) => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) <= by);

const l = await launch({ boards: [board], open: 'b', settings: { theme: 'light', gridShape: 'none' } });
try {
  const { page } = l;

  // Four places on the screen: bare paper, the marker alone, the highlighter alone over paper, and where they cross. They
  // are worked out from the cards' boxes, since the board is fitted to the window and their size on it is not the board's.
  const places = () =>
    page.evaluate(() => {
      const box = (id: string) => {
        const el = document.querySelector(`.card[data-id="${id}"]`);
        if (!el) throw new Error(`${id} is not on the board`);
        return el.getBoundingClientRect();
      };
      const at = (x: number, y: number): [number, number] => [x, y],
        marker = box('marker'),
        hi = box('hi'),
        scale = marker.width / 300,
        down = hi.left + 30 * scale,
        along = marker.top + 30 * scale;
      return {
        paper: at(marker.left - 40, along),
        marker: at(marker.left + 40 * scale, along),
        highlighter: at(down, hi.top + 40 * scale),
        both: at(down, along),
      };
    });
  // A pixel of a screenshot, as red, green and blue, read through a canvas the page draws it into.
  const read = (png: Buffer, at: [number, number][]) =>
    page.evaluate(
      async ([url, points]) => {
        const img = new Image();
        img.src = url;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const g = canvas.getContext('2d');
        if (!g) throw new Error('no canvas');
        g.drawImage(img, 0, 0);
        return points.map(([x, y]) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3));
      },
      [`data:image/png;base64,${png.toString('base64')}`, at] as const,
    );
  const seen = async () => {
    const at = await places(),
      [paper, marker, highlighter, both] = await read(await page.screenshot(), [
        at.paper,
        at.marker,
        at.highlighter,
        at.both,
      ]);
    assert.ok(paper && marker && highlighter && both, 'four pixels were read');
    return { paper, marker, highlighter, both };
  };

  // the one style attribute: a second is dropped by the HTML parser, which is how the blend once never applied
  const styles = await page.evaluate(
    () =>
      document
        .querySelector('.card[data-id="hi"] svg path')
        ?.getAttributeNames()
        .filter(n => n === 'style').length,
  );
  assert.strictEqual(styles, 1, 'the highlighter’s path has one style attribute');

  const light = await seen();
  assert.ok(
    within(light.marker, channels(MARKER), 2),
    `the marker is ${channels(MARKER)} on the screen, not ${light.marker}`,
  );
  assert.ok(
    light.paper.every(v => v > 200),
    `the board is light: ${light.paper}`,
  );
  // over paper a highlighter looks as it did before, which is the ink laid over it
  assert.ok(
    within(light.highlighter, plain(light.paper), 3),
    `over bare paper it is ${plain(light.paper).map(Math.round)}, not ${light.highlighter}`,
  );
  assert.ok(
    (light.highlighter[0] ?? 0) - (light.highlighter[2] ?? 0) > 40,
    `and butter-coloured: ${light.highlighter}`,
  );
  // over the marker it is multiplied, so the marker stays dark, and not laid over it, which would lighten it a great deal
  const darkened = multiplied(light.marker),
    lightened = plain(light.marker);
  assert.ok(within(light.both, darkened, 3), `over the marker it is ${darkened.map(Math.round)}, not ${light.both}`);
  assert.ok(
    apart(light.both, darkened) * 3 < apart(light.both, lightened),
    `nearer multiplied than laid over (${lightened.map(Math.round)}): ${light.both}`,
  );

  // a dark board, chosen in Settings, which sets the board's colour too. The panel is put away so it hides nothing.
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  await page.click('#settings [data-seg="theme"] [data-v="dark"]');
  await page.click('#setClose');
  await still(page);
  const dark = await seen();
  assert.ok(
    dark.paper.every((v, i) => v < (light.paper[i] ?? 0) / 2),
    `the board is dark: ${dark.paper}`,
  );
  assert.ok(within(dark.marker, channels(MARKER), 2), `the marker is as dark in the dark: ${dark.marker}`);
  assert.ok(
    within(dark.highlighter, plain(dark.paper), 3),
    `over bare paper it is ${plain(dark.paper).map(Math.round)}, not ${dark.highlighter}`,
  );
  // over the marker it is laid over, as it always was in the dark
  const laid = plain(dark.marker),
    nearlyBlack = multiplied(dark.marker);
  assert.ok(within(dark.both, laid, 3), `over the marker it is ${laid.map(Math.round)}, not ${dark.both}`);
  assert.ok(
    apart(dark.both, laid) * 3 < apart(dark.both, nearlyBlack),
    `nearer laid over than multiplied (${nearlyBlack.map(Math.round)}): ${dark.both}`,
  );
  console.log('HIGHLIGHTER BLEND OK', 'light', JSON.stringify(light), 'dark', JSON.stringify(dark));
} finally {
  await l.close();
}
