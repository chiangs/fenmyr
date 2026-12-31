// What a local model's edit may change depends on the card: its kind, the group it is in, and whether the model saw all of
// its words. An edit the board would not act on is never counted as done.
import assert from 'node:assert';
import { checkEdits, type SeenCard } from '../src/shared/localEdits.ts';
import { checks } from './support/checks.ts';

// two groups, the first with a note in it, and one card of each kind an edit treats apart
const cards: SeenCard[] = [
  { id: 'n0', type: 'note' },
  { id: 'g1', type: 'collection', name: 'Food', kids: ['in1'] },
  { id: 'g2', type: 'collection', name: 'Trips', kids: [] },
  { id: 'in1', type: 'note' },
  { id: 'g3', type: 'collection', kids: [] },
  { id: 'sec', type: 'section', name: 'Later' },
  { id: 'big', type: 'bigTitle' },
  { id: 'list', type: 'checklist' },
  { id: 'doc', type: 'doc' },
  { id: 'vault', type: 'vaultNote' },
  { id: 'cutNote', type: 'note', cut: true },
  { id: 'cutBig', type: 'bigTitle', cut: true },
];
const board = { cards, box: { x: 100, y: 200, w: 1_000, h: 600 } };
const run = (answer: unknown) => checkEdits(JSON.stringify(answer), board, false);
function ok(answer: unknown) {
  const got = run(answer);
  if (got.kind !== 'ok') assert.fail(`${JSON.stringify(answer)} gave ${JSON.stringify(got)}`);
  return got;
}

const c = checks();
await c.check('two groups put in each other fail', () => {
  assert.deepStrictEqual(
    run({
      edit: [
        { id: 'g1', in: 'g2' },
        { id: 'g2', in: 'g1' },
      ],
    }),
    { kind: 'failed', why: 'mostly-invalid' },
  );
});
await c.check('of an edit, only what the card has is kept', () => {
  const edits: [object, object][] = [
    [
      { id: 'n0', title: 'New', body: '', text: '', in: '' },
      { id: 'n0', title: 'New' },
    ],
    [
      { id: 'n0', body: '' },
      { id: 'n0', body: '' },
    ],
    [
      { id: 'cutNote', title: 'New', body: 'short' },
      { id: 'cutNote', title: 'New' },
    ],
    [
      { id: 'g1', name: 'Meals', in: 'g2' },
      { id: 'g1', name: 'Meals' },
    ],
    [
      { id: 'big', text: 'Hello', body: 'x' },
      { id: 'big', text: 'Hello' },
    ],
    [
      { id: 'doc', body: 'Words' },
      { id: 'doc', body: 'Words' },
    ],
  ];
  for (const [sent, want] of edits)
    assert.deepStrictEqual(ok({ edit: [sent] }).reply.edit, [want], JSON.stringify(sent));
});
await c.check('a card goes in a group by its id, its name or the name of a new one', () => {
  const ways: [string, string][] = [
    ['g1', 'g1'],
    ['trips', 'g2'],
    ['Ideas', 'Ideas '],
  ];
  for (const [to, want] of ways)
    assert.strictEqual(
      ok({ collections: [{ name: 'Ideas ' }], edit: [{ id: 'n0', in: to }] }).reply.edit?.[0]?.in,
      want,
      to,
    );
  // the group's new name works before the change that gives it one
  const got = ok({
    edit: [
      { id: 'n0', in: 'Meals' },
      { id: 'g1', name: 'Meals' },
    ],
  });
  assert.deepStrictEqual([got.reply.edit?.[0]?.in, got.skipped], ['g1', 0]);
});
await c.check('a change of group that changes nothing is not counted as done', () => {
  for (const edit of [
    { id: 'n0', in: null },
    { id: 'in1', in: 'g1' },
    { id: 'in1', in: 'food' },
    { id: 'n0', in: 'sec' },
    { id: 'n0', in: 'Later' },
    { id: 'n0', in: ' ' },
  ])
    assert.deepStrictEqual(run({ edit: [edit] }), { kind: 'failed', why: 'mostly-invalid' }, JSON.stringify(edit));
});
await c.check('a card of a group that is removed can be moved', () => {
  const got = ok({ remove: ['g1'], move: [{ id: 'in1', x: 100, y: 200 }] });
  assert.deepStrictEqual([got.reply.move?.length, got.skipped], [1, 0]);
  // while she only asks about removing the group, its cards are still in it
  const asks = ok({ remove: ['g1', 'g2', 'g3', 'sec'], move: [{ id: 'in1', x: 100, y: 200 }] });
  assert.deepStrictEqual([asks.asks?.length, asks.reply.move, asks.skipped], [4, undefined, 1]);
});
await c.check('a new note goes in a group by the group’s id', () => {
  assert.strictEqual(ok({ add: [{ title: 'A', in: 'trips' }] }).reply.add?.[0]?.in, 'g2');
});
await c.check('a card in a group moves only when it leaves the group', () => {
  const move = [{ id: 'in1', x: 100, y: 200 }];
  assert.strictEqual(ok({ edit: [{ id: 'in1', in: null }], move }).reply.move?.length, 1);
  const got = ok({ edit: [{ id: 'n0', in: 'g1' }], move: [{ id: 'n0', x: 100, y: 200 }] });
  assert.deepStrictEqual([got.reply.move, got.skipped], [undefined, 1]);
});
await c.check('a note can be taken out of its group', () => {
  const got = ok({ edit: [{ id: 'in1', in: null }] });
  assert.strictEqual(got.reply.edit?.[0]?.in, null);
  assert.strictEqual(got.skipped, 0);
});
c.done();
console.log('LOCAL EDIT CARDS OK');
