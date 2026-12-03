// A copy of cards pasted onto another board has ids of its own and keeps what the cards held: a kanban collection's cards
// and the column of each, the cards of one group, a wire between two of them. The pure rules are in tests/freshIds.ts;
// this is the paste, which uses them.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const from = board('src', {
  name: 'Source',
  view: { x: 0, y: 0, z: 1 },
  cards: [
    card('k1', 'note', { x: 0, y: 0, body: 'one', r: 0 }),
    card('k2', 'note', { x: 300, y: 0, body: 'two', r: 0 }),
    card('k3', 'note', { x: 0, y: 200, body: 'three', r: 0 }),
    card('col', 'collection', {
      name: 'Doing',
      kanban: true,
      kids: ['k1', 'k2', 'k3'],
      colOf: { k1: 0, k2: 1, k3: 1 },
      cols: 2,
      colNames: ['To do', 'Done'],
      x: 0,
      y: 300,
      r: 0,
    }),
    card('g1', 'note', { x: 800, y: 0, body: 'tied one', group: 'G', r: 0 }),
    card('g2', 'note', { x: 1100, y: 0, body: 'tied two', group: 'G', r: 0 }),
  ],
  wires: [{ id: 'w', a: 'g1', b: 'g2', arrow: true, label: 'then' }],
});
const to = board('dst', {
  name: 'Destination',
  view: { x: 0, y: 0, z: 1 },
  cards: [card('d1', 'note', { body: 'here' })],
});

type Pasted = {
  id: string;
  type: string;
  body?: string;
  group?: string;
  kids?: string[];
  colOf?: Record<string, number>;
};
const l = await launch({ boards: [from, to], open: 'src' });
const { page } = l;
try {
  await page.evaluate(() => {
    window.__fenmyr.selectOnly(['col', 'g1', 'g2']);
    window.__fenmyr.copyCards();
  });
  await page.evaluate(() => window.__fenmyr.openBoard('dst'));
  await still(page);
  await page.evaluate(() => window.__fenmyr.pasteCards());
  const after = await page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard())));
  const pasted: Pasted[] = after.cards.filter((c: Pasted) => c.id !== 'd1');
  const old = ['k1', 'k2', 'k3', 'col', 'g1', 'g2', 'w'];
  assert.strictEqual(pasted.length, 6, 'the collection, its three cards and the two tied ones arrive');
  assert.ok(
    pasted.every(c => !old.includes(c.id)),
    'each has an id of its own',
  );
  const byBody = (t: string) => pasted.find(c => c.body === t);
  const col = pasted.find(c => c.type === 'collection');
  assert.deepStrictEqual(
    col?.kids,
    ['one', 'two', 'three'].map(t => byBody(t)?.id),
    'the collection holds the copies of its cards, in order',
  );
  assert.deepStrictEqual(
    col?.colOf,
    Object.fromEntries([byBody('one'), byBody('two'), byBody('three')].map((c, i) => [c?.id, i === 0 ? 0 : 1])),
    'and each copy is in its column',
  );
  const [a, b] = ['tied one', 'tied two'].map(byBody);
  assert.ok(a?.group && a.group === b?.group && a.group !== 'G', 'a group stays a group, under a new name');
  assert.strictEqual(after.wires.length, 1, 'the wire between them arrives');
  assert.deepStrictEqual([after.wires[0].a, after.wires[0].b], [a?.id, b?.id], 'joining the copies');
  assert.strictEqual(after.wires[0].label, 'then', 'with its words');
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
console.log('PASTE LINKS OK');
