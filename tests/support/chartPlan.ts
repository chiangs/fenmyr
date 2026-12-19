// What the tests of Myra's charts share (#464): a board's lists, the plan of a reply on a copy of them as the app plans it,
// and the checks on where cards ended up. Plain Node, no page.
import assert from 'node:assert';
import { listsOf } from '../../src/shared/changes.ts';
import type { Card, Wire } from '../../src/shared/model.ts';
import { type MyraReply, parseReply } from '../../src/shared/myraReply.ts';
import { planBoard } from '../../src/web/myra/plan.ts';

export type Lists = { cards: Card[]; tray: Card[]; wires: Wire[] };
export const note = (id: string, x = 0, y = 0): Card => ({ id, type: 'note', x, y, w: 220, h: 140, title: id });
export const lane = (id: string, x: number, y: number, w: number, h: number): Card => ({
  id,
  type: 'section',
  x,
  y,
  w,
  h,
  name: id,
});
export const wire = (id: string, a: string, b: string, more: Partial<Wire> = {}): Wire => ({ id, a, b, ...more });
const sees = { sel: [], pictures: false, vaults: [], web: false, added: [] };
// the page measures a wire's words on a canvas, in its font; Node has no page, so a character is nine pixels
export const viewOf = (more: { process?: boolean; editing?: string | null } = {}) => ({
  center: { x: 0, y: 0 },
  open: { x: 0, y: 0 },
  editing: null,
  process: false,
  centreShowing: () => ({ x: 0, y: 0 }),
  measure: (words: string) => words.length * 9,
  ...more,
});
const planOn = (b: Lists, json: unknown, more: Parameters<typeof viewOf>[0] = {}) => {
  const reply: MyraReply = parseReply(json);
  planBoard(
    b,
    { reply, q: '', ctx: { asked: false, used: [], sees }, pictures: [], template: null, notes: [] },
    viewOf(more),
  );
  return reply;
};
// the board as it was, and the plan on a copy of it, which is how the app plans a reply
export const planned = (board: Lists, json: unknown, more: Parameters<typeof viewOf>[0] = {}) => {
  const copy = listsOf(board);
  const reply = planOn(copy, json, more);
  return { b: { cards: copy.cards, tray: copy.tray, wires: copy.wires }, reply };
};
const titleOf = (c: Card | undefined) => (c?.type === 'note' ? c.title : undefined);
export const byTitle = (b: Lists, title: string) => {
  const c = b.cards.find(x => titleOf(x) === title);
  assert.ok(c, `${title} is on the board`);
  return c;
};
export const sections = (b: Lists) => b.cards.filter((c): c is Card & { type: 'section' } => c.type === 'section');
export const apart = (p: Card, q: Card) => p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
export const noOverlaps = (cs: readonly Card[]) => {
  for (const [i, p] of cs.entries())
    for (const q of cs.slice(i + 1)) assert.ok(apart(p, q), `${titleOf(p)} and ${titleOf(q)} do not overlap`);
};
export const topLeft = (cs: readonly Card[]) => ({
  x: Math.min(...cs.map(c => c.x)),
  y: Math.min(...cs.map(c => c.y)),
});
export const steps = [
  { type: 'note', title: 'Request', key: 'req' },
  { type: 'note', title: 'Check', key: 'check' },
  { type: 'note', title: 'Approve', key: 'ok' },
  { type: 'note', title: 'Reject', key: 'no' },
  { type: 'note', title: 'Done', key: 'done' },
];
export const keys = steps.map(s => s.key);
export const leave = {
  add: steps,
  connect: [
    { a: 'req', b: 'check', kind: 'flow' },
    { a: 'check', b: 'ok', kind: 'flow', label: 'under 5 days' },
    { a: 'check', b: 'no', kind: 'flow', label: 'over 5 days', dash: true },
    { a: 'ok', b: 'done', kind: 'flow' },
  ],
  charts: [{ shape: 'flow', name: 'Leave request', cards: keys }],
};
