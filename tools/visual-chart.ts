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

export const CHART_GROUPS: Record<string, Group> = {
  chart: { board, states: [['drawn', drawn]] },
  'chart-dark': { board, settings: { theme: 'dark' }, states: [['drawn', drawn]] },
};
