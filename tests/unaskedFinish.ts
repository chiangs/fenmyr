// A build that gives a flow no case could finish its way to finish keeps it, though no card changed and the request names
// none of it: the step that became an end of the same card, whatever id the end has, and the moves that lead to it
// (src/kit/process/engine/unasked.ts). Anything else it changed on the way still goes back, and so does a step made an
// end in a flow that could finish already. A plain Node test: nothing is run.
import assert from 'node:assert';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { canFinish } from '../src/kit/process/engine/reach.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { checks } from './support/checks.ts';

const board: BoardBrief = {
  v: 1,
  cards: [
    { id: 'ask', type: 'note', title: 'Ask', wires: [{ to: 'last', arrow: 'end' }] },
    { id: 'last', type: 'note', title: 'Wrapped up', label: 'Priya' },
  ],
};
type End = { id: string; name: string; cards: string[] };
const flow = (o: { step: boolean; ends: End[]; to: string; name?: string; person?: string }) => ({
  v: 1,
  name: 'Request',
  people: [{ id: 'p', name: o.person ?? 'Priya', cards: ['ask'] }],
  steps: [
    { id: 'ask', name: o.name ?? 'Ask', by: 'p', takes: 1, cards: ['ask'] },
    ...(o.step ? [{ id: 'last', name: 'Wrapped up', by: 'p', takes: 1, cards: ['last'] }] : []),
  ],
  moves: [{ id: 'on', from: 'ask', to: o.to, cards: ['ask', 'last'] }],
  ends: o.ends,
});
const stuck = flow({ step: true, ends: [], to: 'last' });
const end = (id: string): End => ({ id, name: 'Wrapped up', cards: ['last'] });
const finishes = (x: unknown) => {
  const read = parseFlow(x);
  return read.kind === 'ok' && canFinish(read.flow);
};
const check = (was: unknown, now: unknown) => unasked({ board, flow: was }, { board, flow: now });

const c = checks();

await c.check('a step made the end of its card is kept, with the card’s id or one of its own', () => {
  assert.strictEqual(finishes(stuck), false, 'no case could finish before');
  for (const id of ['last', 'finish']) {
    const now = flow({ step: false, ends: [end(id)], to: id });
    assert.strictEqual(finishes(now), true, `${id}: one can now`);
    assert.deepStrictEqual(check(stuck, now), { parts: [], unread: false }, `${id}: nothing is unasked`);
  }
});

await c.check('what else the build changed goes back, and the flow still finishes', () => {
  const r = check(stuck, flow({ step: false, ends: [end('finish')], to: 'finish', name: 'Request it', person: 'Sam' }));
  assert.deepStrictEqual(r.parts.map(p => `${p.part} ${p.id}`).sort(), ['people p', 'steps ask']);
  assert.strictEqual(finishes(r.flow), true, 'with those put back');
});

await c.check('a flow that could finish already keeps its step', () => {
  const paid: End = { id: 'paid', name: 'Paid', cards: [] };
  const was = flow({ step: true, ends: [paid], to: 'last' });
  const on = { ...was, moves: [...was.moves, { id: 'out', from: 'last', to: 'paid', cards: ['last'] }] };
  assert.strictEqual(finishes(on), true);
  const r = check(on, flow({ step: false, ends: [paid, end('finish')], to: 'finish' }));
  assert(
    r.parts.some(p => p.part === 'steps' && p.id === 'last'),
    JSON.stringify(r.parts),
  );
});

c.done();
console.log('UNASKED FINISH OK');
