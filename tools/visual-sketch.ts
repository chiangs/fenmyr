import type { Board } from '../tests/support/launch.ts';
import type { Group, Step } from './visual-myra.ts';

// A hand-drawn Sign up button, a wobbly rounded box and a scribble for its words, in a sketch's section named for it: at
// rest, selected (its outline follows the section's 14 px corners) and, with only its strokes selected, the bar that offers
// Name sketch; and at rest in dark. A checkout from before sketch sections draws the same board with a glass section and
// offers Create section, so these states differ from it on purpose.
type Point = [number, number];
const PAD = 13;
const SECTION_PAD = 14;

const stroke = (id: string, pts: Point[], size: string) => {
  const xs = pts.map(p => p[0]),
    ys = pts.map(p => p[1]),
    x = Math.min(...xs) - PAD,
    y = Math.min(...ys) - PAD,
    w = Math.max(...xs) - x + PAD,
    h = Math.max(...ys) - y + PAD,
    drawn = pts.map(([px, py], i) => [Math.round((px - x) * 10) / 10, Math.round((py - y) * 10) / 10, i * 40]);
  return { id, type: 'drawing', x, y, w, h, ow: w, oh: h, r: 0, pts: drawn, pen: 'pen', size, ink: 'ink' };
};

// the box runs round its four sides with a little wobble, the words are a wave across the middle
function button(): ReturnType<typeof stroke>[] {
  const [w, h, r] = [190, 54, 16],
    box: Point[] = [],
    wobble = (i: number) => Math.sin(i * 0.7) * 1.6;
  let i = 0;
  const corner = (cx: number, cy: number, from: number) => {
    for (let a = from; a <= from + Math.PI / 2 + 0.1; a += 0.3) box.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  };
  for (let x = r; x <= w - r; x += 8) box.push([x, wobble(i++)]);
  corner(w - r, r, -Math.PI / 2);
  for (let y = r; y <= h - r; y += 8) box.push([w + wobble(i++), y]);
  corner(w - r, h - r, 0);
  for (let x = w - r; x >= r; x -= 8) box.push([x, h + wobble(i++)]);
  corner(r, h - r, Math.PI / 2);
  for (let y = h - r; y >= r; y -= 8) box.push([wobble(i++), y]);
  corner(r, r, Math.PI);
  const words: Point[] = [];
  for (let x = 48; x <= 142; x += 3) words.push([x, 28 + Math.sin(x / 4) * 5]);
  const at = ([x, y]: Point): Point => [x + 200, y + 200];
  return [stroke('box', box.map(at), 'm'), stroke('words', words.map(at), 's')];
}

const sketch = (): Board => {
  const strokes = button(),
    x0 = Math.min(...strokes.map(s => s.x)) - SECTION_PAD,
    y0 = Math.min(...strokes.map(s => s.y)) - SECTION_PAD,
    x1 = Math.max(...strokes.map(s => s.x + s.w)) + SECTION_PAD,
    y1 = Math.max(...strokes.map(s => s.y + s.h)) + SECTION_PAD;
  return {
    id: 'sketch',
    name: 'Sketch',
    color: 'sky',
    cards: [
      { id: 'sec', type: 'section', x: x0, y: y0, w: x1 - x0, h: y1 - y0, r: 0, name: 'Sign up', look: 'sketch' },
      ...strokes,
    ],
    links: [],
    tray: [],
    view: { x: 200, y: 150, z: 1 },
  };
};

const select =
  (ids: string[]): Step =>
  async page => {
    await page.evaluate(x => window.__fenmyr.selectOnly(x), ids);
    await page.mouse.move(5, 450);
  };

// The section goes and the Pen draws a full stop after the words, a one-point stroke so the ink is the same every run, then
// is put away: the strokes are a loose sketch just drawn, and the offer to name it shows. A checkout without the offer
// draws the same strokes with nothing round them.
const nudge: Step = async page => {
  await page.evaluate(() => {
    window.__fenmyr.board.cards = window.__fenmyr.board.cards.filter(c => c.id !== 'sec');
    window.__fenmyr.renderAll();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press('p');
  const dot = await page.evaluate(() => {
    const r = document.getElementById('stage')?.getBoundingClientRect(),
      v = window.__fenmyr.view;
    return { x: (r?.left ?? 0) + v.x + 356 * v.z, y: (r?.top ?? 0) + v.y + 232 * v.z };
  });
  await page.mouse.click(dot.x, dot.y);
  await page.keyboard.press('Escape');
  await page.mouse.move(5, 450);
};

export const SKETCH_GROUPS: Record<string, Group> = {
  sketch: {
    board: sketch,
    states: [
      ['section', async () => {}],
      ['selected', select(['sec'])],
      ['bar', select(['box', 'words'])],
      ['nudge', nudge],
    ],
  },
  'sketch-dark': { board: sketch, settings: { theme: 'dark' }, states: [['section', async () => {}]] },
};
