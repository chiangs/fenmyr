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

export const CLASH_GROUPS: Record<string, Group> = {
  clash: { board: clashed, states },
  'clash-dark': { board: clashed, settings: { theme: 'dark' }, states },
  'clash-gone': { board: gone, states: goneStates },
  'clash-gone-dark': { board: gone, settings: { theme: 'dark' }, states: goneStates },
};
