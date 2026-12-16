import type { Board } from '../tests/support/launch.ts';
import type { Group, Step } from './visual-myra.ts';

// A board that keeps what the other computer changed on it too (#518): the bar over it, and the review open on a clash
// of words, and a board the other computer took out of the project. A checkout from before the review shows the board
// alone, and its steps leave the screen as it is.
const at = new Date(2026, 11, 16, 13, 2).getTime();
const note = (id: string, x: number, ord: string, title: string, body: string) => ({
  id,
  type: 'note',
  x,
  y: 140,
  w: 220,
  h: 140,
  ord,
  title,
  body,
  color: 'snow',
  rot: 0,
});
const clashed = (): Board => ({
  id: 'clashed',
  name: 'Clashed',
  cards: [note('n1', 120, 'a1', 'Plan', 'Meet on Tuesday'), note('n2', 420, 'a2', 'Later', 'Book the room')],
  wires: [],
  tray: [],
  clashes: [
    {
      kind: 'field',
      at: ['card', 'n1', 'body'],
      take: [{ path: ['card', 'n1', 'body'], was: 'Meet on Tuesday', now: 'Meet on Thursday, after lunch' }],
      when: at,
    },
    { kind: 'field', at: ['card', 'n2', 'x'], take: [{ path: ['card', 'n2', 'x'], was: 420, now: 700 }], when: at },
  ],
});

const review: Step = async page => {
  if (await page.locator('#cbReview').isVisible()) await page.click('#cbReview');
};

const states: [string, Step][] = [
  ['bar', async () => {}],
  ['review', review],
];

// a board the other computer took out of the project: the question, then Remove asking once more
const gone = (): Board => ({
  id: 'gone',
  name: 'Old plans',
  cards: [note('n1', 120, 'a1', 'Old', 'Kept here for now')],
  wires: [],
  tray: [],
  clashes: [{ kind: 'removedThere', at: [], take: [], when: at }],
});
const askAgain: Step = async page => {
  if (await page.locator('#crTake').isVisible()) await page.click('#crTake');
};
const goneStates: [string, Step][] = [
  ['review', review],
  ['remove', askAgain],
];

// The board list with a closed folder holding a board that keeps clashes, and an open one holding a board the other
// computer took out: the folder's mark and the board's, each with its tooltip, and Home's project card counting them.
// A base without the marks shows the list as it is.
const plain = (id: string, name: string, folder: string, clashes: Board['clashes']): Board => ({
  id,
  name,
  folder,
  cards: [],
  wires: [],
  tray: [],
  clashes,
});
const field = {
  kind: 'field',
  at: ['card', 'x', 'body'],
  take: [{ path: ['card', 'x', 'body'], was: 'here', now: 'there' }],
  when: at,
} as const;
const markedBoards = [
  plain('vc', 'Clashed', 'vi', [field, field]),
  plain('vq', 'Calm', 'vi', []),
  plain('vg', 'Gone', 'vl', [{ kind: 'removedThere', at: [], take: [], when: at }]),
];
const marked: Step = async page => {
  await page.evaluate(async boards => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'vp', name: 'Acme', open: true }],
      folders: [
        { id: 'vi', name: 'Ideas', project: 'vp', open: false },
        { id: 'vl', name: 'Later', project: 'vp', open: true },
      ],
      order: { vi: ['vc', 'vq'], vl: ['vg'] },
    });
    for (const b of boards) await window.Fenmyr.save(b);
    await window.__fenmyr.refreshBoards();
  }, markedBoards);
};
const pointAt =
  (selector: string): Step =>
  async page => {
    if (!(await page.locator(selector).count())) return;
    await page.hover(selector);
    await page.waitForFunction(
      selector => getComputedStyle(document.querySelector(selector) ?? document.body, '::after').opacity === '1',
      selector,
    );
  };
const markStates: [string, Step][] = [
  [
    'folder',
    async page => {
      await marked(page);
      await pointAt('#boards .node.folder .clash-mark[data-boards~="vc"]')(page);
    },
  ],
  ['board', pointAt('#boards .board-row .clash-mark[data-boards="vg"]')],
  [
    'home',
    async page => {
      await page.mouse.move(1, 1);
      await page.evaluate(() => window.__fenmyr.openHome('all'));
    },
  ],
];

export const CLASH_GROUPS: Record<string, Group> = {
  clash: { board: clashed, states },
  'clash-dark': { board: clashed, settings: { theme: 'dark' }, states },
  'clash-gone': { board: gone, states: goneStates },
  'clash-gone-dark': { board: gone, settings: { theme: 'dark' }, states: goneStates },
  'clash-marks': { width: 1440, states: markStates },
  'clash-marks-dark': { width: 1440, settings: { theme: 'dark' }, states: markStates },
};
