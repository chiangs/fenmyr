import type { MyraReply } from '../src/shared/myraReply.ts';
import type { Board } from '../tests/support/launch.ts';
import type { Group, Step } from './visual-myra.ts';

// Her reply with two charts, from a stubbed reply: a flow with a split, and a tree with a dotted-line manager. She gives
// the cards no place, so the app lays them out and frames each in a section with its name. A checkout from before charts
// draws her notes in a row with their wires across, and the state is listed as meant.
const CHARTS: MyraReply = {
  say: 'I’ve drawn the leave request and the team ✦',
  add: [
    { type: 'note', title: 'Request', body: 'They ask for time off', key: 'req', color: 'butter' },
    { type: 'note', title: 'Manager checks', body: 'Cover and dates', key: 'check', color: 'sky' },
    { type: 'note', title: 'Approved', key: 'ok', color: 'mint' },
    { type: 'note', title: 'Declined', key: 'no', color: 'pink' },
    { type: 'note', title: 'Calendar updated', key: 'cal', color: 'mint' },
    { type: 'note', title: 'Head of product', key: 'hop', color: 'lilac' },
    { type: 'note', title: 'Design lead', key: 'dl', color: 'butter' },
    { type: 'note', title: 'Engineering lead', key: 'el', color: 'butter' },
    { type: 'note', title: 'Designer', key: 'd1', color: 'mint' },
    { type: 'note', title: 'Engineer', key: 'e1', color: 'mint' },
    { type: 'note', title: 'Contractor', key: 'c1', color: 'peach' },
  ],
  connect: [
    { a: 'req', b: 'check', kind: 'flow' },
    { a: 'check', b: 'ok', kind: 'flow', label: 'cover is fine' },
    { a: 'check', b: 'no', kind: 'flow', label: 'no cover' },
    { a: 'ok', b: 'cal', kind: 'flow' },
    { a: 'hop', b: 'dl', kind: 'hierarchy' },
    { a: 'hop', b: 'el', kind: 'hierarchy' },
    { a: 'dl', b: 'd1', kind: 'hierarchy' },
    { a: 'el', b: 'e1', kind: 'hierarchy' },
    { a: 'dl', b: 'c1', kind: 'hierarchy', dash: true },
  ],
  charts: [
    { shape: 'flow', name: 'Leave request', cards: ['req', 'check', 'ok', 'no', 'cal'] },
    { shape: 'tree', name: 'Product team', cards: ['hop', 'dl', 'el', 'd1', 'e1', 'c1'] },
  ],
};

// Her reply drafting a process as swim lanes: "draft the leave request: the employee asks, their manager approves, HR records it,
// over 10 days needs the director". A lane for each person in the order the work first reaches them, a section named for each, the
// steps in columns across them with a handoff from one lane into the next, words where the way splits, and the name as a
// Big title above. A checkout from before lanes throws on her chart and leaves the board as it was, and the state is listed
// as meant.
const LANES: MyraReply = {
  say: 'I’ve drafted the leave request in four lanes ✦',
  add: [
    { type: 'note', title: 'Start', key: 'start', color: 'mint' },
    { type: 'note', title: 'Ask for leave', body: 'Says which days and why', key: 'ask' },
    { type: 'note', title: 'Approve the request', body: 'Checks the cover', key: 'approve' },
    { type: 'note', title: 'Approve long leave', body: 'Over 10 days', key: 'long', color: 'lilac' },
    { type: 'note', title: 'Record the leave', body: 'In the calendar and payroll', key: 'record' },
    { type: 'note', title: 'End', key: 'end', color: 'mint' },
  ],
  connect: [
    { a: 'start', b: 'ask', kind: 'flow' },
    { a: 'ask', b: 'approve', kind: 'flow' },
    { a: 'approve', b: 'record', kind: 'flow', label: '10 days or under' },
    { a: 'approve', b: 'long', kind: 'flow', label: 'over 10 days' },
    { a: 'long', b: 'record', kind: 'flow' },
    { a: 'record', b: 'end', kind: 'flow' },
  ],
  charts: [
    {
      shape: 'lanes',
      name: 'Leave request',
      lanes: [
        { name: 'Employee', cards: ['start', 'ask'] },
        { name: 'Manager', cards: ['approve'] },
        { name: 'HR', cards: ['record', 'end'] },
        { name: 'Director', cards: ['long'] },
      ],
    },
  ],
};

const board = (): Board => ({
  id: 'charts',
  name: 'Charts',
  color: 'sky',
  cards: [{ id: 'old', type: 'note', x: -140, y: -90, w: 220, h: 140, r: 0, title: 'Already here', color: 'white' }],
  links: [],
  tray: [],
});

const drawn: Step = async page => {
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), CHARTS);
};

// A base from before lanes throws on a chart of a shape it does not know, reading the `cards` that a chart of lanes has not,
// and its picture is then the board as it was. Any other throw is this branch failing, and must not draw the old board.
const BASE_GAP = /reading 'flatMap'/;
export function onlyBaseGap(e: unknown) {
  if (!(e instanceof Error) || !BASE_GAP.test(e.message)) throw e;
}

const drawnLanes: Step = async page => {
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), LANES).catch(onlyBaseGap);
};

export const CHART_GROUPS: Record<string, Group> = {
  chart: { board, states: [['drawn', drawn]] },
  'chart-dark': { board, settings: { theme: 'dark' }, states: [['drawn', drawn]] },
  'chart-lanes': { board, states: [['drawn', drawnLanes]] },
  'chart-lanes-dark': { board, settings: { theme: 'dark' }, states: [['drawn', drawnLanes]] },
};
