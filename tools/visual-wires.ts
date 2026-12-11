import type { Page } from 'playwright';
import type { Board } from '../tests/support/launch.ts';
import type { Group, Step } from './visual-myra.ts';

// Three columns of two cards, one above the other, each pair joined by a wire: arrowheads at both ends, at the end and
// none. An upright wire has its bar beside its middle, so the heads stay in view, and the other pairs sit lower, out of
// the bar's way. The first wire is selected, then its arrow picker is opened. A checkout from before wires pointed both ways draws that wire with one head and has no
// picker, so its second step leaves the bar as it was.
const note = (id: string, x: number, y: number) => ({
  id,
  type: 'note',
  x,
  y,
  w: 200,
  h: 100,
  r: 0,
  text: id,
  color: 'butter',
});
const wires = (): Board => ({
  id: 'wires',
  name: 'Wires',
  color: 'sky',
  cards: [
    note('A', 0, 0),
    note('C', 0, 240),
    note('B', 340, 300),
    note('D', 340, 540),
    note('E', 680, 300),
    note('F', 680, 540),
  ],
  links: [
    { id: 'wb', a: 'A', b: 'C', arrow: 'both' },
    { id: 'we', a: 'B', b: 'D', arrow: true },
    { id: 'wn', a: 'E', b: 'F' },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
});

const selectBoth: Step = async page => {
  await page.evaluate(() => window.__fenmyr.selectWire('wb'));
  await page.mouse.move(5, 450);
};
const openPicker: Step = async page => {
  await page.evaluate(() => document.querySelector<HTMLElement>('#selbar [data-pop="warr"]')?.click());
  await page.mouse.move(5, 450);
};

const states: [string, Step][] = [
  ['board', async () => {}],
  ['both', selectBoth],
  ['picker', openPicker],
];

// Words on wires. A level wire with an arrow, a bent one in a colour, an upright one too short for its words (which end in
// …, and show whole under the pointer), and a wire of both with words. One is selected, with its bend handle over its words,
// and one has its words typed in place. A checkout from before wires had words draws the wires bare and has no box to type
// in, so those states leave the page as it was.
const spoken = (): Board => ({
  id: 'spoken',
  name: 'Spoken',
  color: 'sky',
  cards: [
    note('A', 0, 0),
    note('B', 340, 0),
    note('C', 0, 240),
    note('D', 340, 240),
    note('E', 680, 0),
    note('F', 680, 240),
    note('G', 1020, 0),
    note('H', 1020, 240),
  ],
  links: [
    { id: 'wl', a: 'A', b: 'B', bend: 0, arrow: true, label: 'approves' },
    { id: 'wb', a: 'C', b: 'D', bend: 80, color: '#dc4b3e', w: 4, label: 'over £1,000' },
    { id: 'wc', a: 'E', b: 'F', bend: 0, label: 'waits for a reply from the other team' },
    { id: 'wd', a: 'G', b: 'H', bend: 0, arrow: 'both', label: 'talks to' },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
});
// where a wire's words are, or null where they are not drawn
const wordsAt = (page: Page, id: string) =>
  page.evaluate(id => {
    const r = document.querySelector(`.wire-label[data-wire="${id}"]`)?.getBoundingClientRect();
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
  }, id);
const wholeCut: Step = async page => {
  const at = await wordsAt(page, 'wc');
  if (at) await page.mouse.move(at.x + at.w / 2, at.y + at.h / 2);
};
const selectBent: Step = async page => {
  await page.evaluate(() => window.__fenmyr.selectWire('wb'));
  await page.mouse.move(5, 450);
};
const typeWords: Step = async page => {
  // a little in from the words' edge, as a selected wire's handle is over their middle
  const at = await wordsAt(page, 'wl');
  if (!at) return;
  await page.mouse.dblclick(at.x + 8, at.y + 8);
  await page.keyboard.press('End');
  await page.mouse.move(1000, 700);
};
const wordStates: [string, Step][] = [
  ['board', async () => {}],
  ['whole', wholeCut],
  ['selected', selectBent],
  ['edit', typeWords],
];

// An org chart: a note above three, joined by angled wires of kind hierarchy with a head at each child. One wire is
// selected, so its bar shows the three shapes, and then its Kind dropdown is opened. A checkout from before angled wires
// draws the same wires as curves, and its bar has no Angled. One from before wire kinds has no Kind dropdown, so the
// last state leaves the bar as it was.
const chart = (): Board => ({
  id: 'chart',
  name: 'Chart',
  color: 'sky',
  cards: [note('Lead', 340, 0), note('A', 0, 260), note('B', 340, 260), note('C', 680, 260)],
  links: [
    { id: 'wa', a: 'Lead', b: 'A', angled: true, arrow: true, kind: 'hierarchy' },
    { id: 'wb', a: 'Lead', b: 'B', angled: true, arrow: true, kind: 'hierarchy' },
    { id: 'wc', a: 'Lead', b: 'C', angled: true, arrow: true, kind: 'hierarchy' },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
});
const selectChild: Step = async page => {
  await page.evaluate(() => window.__fenmyr.selectWire('wa'));
  await page.mouse.move(5, 450);
};
const openKind: Step = async page => {
  await selectChild(page);
  await page.evaluate(() => document.querySelector<HTMLElement>('#selbar [data-pop="wkind"]')?.click());
  await page.mouse.move(5, 450);
};
const chartStates: [string, Step][] = [
  ['board', async () => {}],
  ['selected', selectChild],
  ['kind', openKind],
];

export const WIRE_GROUPS: Record<string, Group> = {
  wires: { board: wires, states },
  'wires-dark': { board: wires, settings: { theme: 'dark' }, states },
  'wire-words': { board: spoken, states: wordStates },
  'wire-words-dark': { board: spoken, settings: { theme: 'dark' }, states: wordStates },
  'wire-angled': { board: chart, states: chartStates },
  'wire-angled-dark': { board: chart, settings: { theme: 'dark' }, states: chartStates },
};
