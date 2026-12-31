// What a local model answers about a board is checked before it touches one: unknown cards and senseless entries are
// left out, places are held near the board, big removals are asked about, and a bad answer changes nothing.
import assert from 'node:assert';
import { COLOURS, checkEdits, LOCAL_SCHEMA, localReply, type SeenCard } from '../src/shared/localEdits.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { PASTELS } from '../src/web/settings/cardFills.ts';
import { checks } from './support/checks.ts';

const box = { x: 100, y: 200, w: 1_000, h: 600 };
const ids = Array.from({ length: 80 }, (_, i) => `n${i}`);
// the last few are not notes: two groups, the first with a note in it, and one card of each kind an edit treats apart
const special: SeenCard[] = [
  { id: 'g1', type: 'collection', name: 'Food', kids: ['in1'] },
  { id: 'g2', type: 'collection', name: 'Trips', kids: [] },
  { id: 'in1', type: 'note' },
  { id: 'big', type: 'bigTitle' },
  { id: 'list', type: 'checklist' },
  { id: 'doc', type: 'doc' },
  { id: 'vault', type: 'vaultNote' },
  { id: 'cutNote', type: 'note', cut: true },
  { id: 'cutBig', type: 'bigTitle', cut: true },
];
const board = { cards: [...ids.map(id => ({ id, type: 'note' })), ...special], box };
const run = (answer: unknown, cut = false) => checkEdits(JSON.stringify(answer), board, cut);
function ok(answer: unknown) {
  const got = run(answer);
  if (got.kind !== 'ok') assert.fail(`${JSON.stringify(answer).slice(0, 200)} gave ${JSON.stringify(got)}`);
  return got;
}
const failed = (got: unknown, why: string) => assert.deepStrictEqual(got, { kind: 'failed', why });
const note = (i: number) => ({ title: `Note ${i}` });
const notes = (n: number) => Array.from({ length: n }, (_, i) => note(i));
// the changes a reply would make, over all its lists
const count = (reply: object) =>
  Object.values(reply).reduce<number>((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const record = (v: unknown, what: string) => (isRecord(v) ? v : assert.fail(`${what} is not an object`));

const good = { add: [note(1)] };

const c = checks();
await c.check('the note colours are the card colours, in their order', () => {
  assert.deepStrictEqual([...COLOURS], Object.keys(PASTELS));
});
await c.check('a cut answer fails, even when it is whole and good', () => {
  failed(run(good, true), 'cut');
  failed(checkEdits('{"add":[{"ti', board, true), 'cut');
});
await c.check('what is not a JSON object fails', () => {
  const raws = [
    'I moved the cards.',
    '[{"add":[]}]',
    '[{"add":[{"title":"A"}]}]',
    '[]',
    '"add"',
    '',
    '   ',
    '{"add":[',
    'null',
  ];
  // all of them, so the first that is read doesn't hide the rest
  const read = raws.flatMap(raw => {
    const got = checkEdits(raw, board, false);
    return got.kind === 'failed' && got.why === 'not-json'
      ? []
      : [`${JSON.stringify(raw)} gave ${JSON.stringify(got)}`];
  });
  assert.deepStrictEqual(read, []);
});
await c.check('JSON with a fence, words or thinking round it is still read', () => {
  const json = JSON.stringify(good);
  const want = run(good);
  assert.strictEqual(want.kind, 'ok');
  for (const raw of [
    `\`\`\`json\n${json}\n\`\`\``,
    `\`\`\`\n${json}\n\`\`\``,
    `Here are the changes:\n${json}\nI hope that helps.`,
    `<think>Add one {note}.</think>\n${json}`,
    `<thinking>\nAdd one.\n</thinking>\n\`\`\`json\n${json}\n\`\`\``,
    `Add one.\n</think>\n${json}`,
  ])
    assert.deepStrictEqual(checkEdits(raw, board, false), want, JSON.stringify(raw));
});
await c.check('a change to a card the board lacks is left out and counted', () => {
  const got = ok({
    edit: [
      { id: 'n0', title: 'A' },
      { id: 'n1', body: 'B' },
      { id: 'gone', title: 'C' },
    ],
    move: [
      { id: 'n2', x: 100, y: 200 },
      { id: 'n3', x: 100, y: 200 },
      { id: 'lost', x: 100, y: 200 },
    ],
    remove: ['n4', 'never'],
  });
  assert.strictEqual(got.skipped, 3);
  assert.deepStrictEqual(
    got.reply.edit?.map(e => e.id),
    ['n0', 'n1'],
  );
  assert.deepStrictEqual(
    got.reply.move?.map(e => e.id),
    ['n2', 'n3'],
  );
  assert.deepStrictEqual(got.reply.remove, ['n4']);
});
await c.check('an entry that makes no sense is left out and counted', () => {
  const senseless: [string, unknown][] = [
    ['edit', { id: 'n0' }],
    ['add', {}],
    ['add', { title: '  ', body: '\n' }],
    ['add', { x: 100, y: 200, color: 'white' }],
    ['add', 'a note'],
    ['collections', {}],
    ['collections', { name: '  ' }],
    ['collections', 7],
    ['edit', 'n1'],
    ['move', { id: 'n1' }],
    ['move', { id: 'n1', x: 100 }],
    ['move', { id: 'n1', y: 200 }],
    ['move', null],
    ['remove', { id: 'n1' }],
    ['remove', 5],
    ['edit', { id: 'n0', title: '', body: '', text: '', in: '' }],
    ['edit', { id: 'n0', in: 'No such group' }],
    ['edit', { id: 'n0', in: 'n1' }],
    ['edit', { id: 'n0', text: 'a note has none' }],
    ['edit', { id: 'n0', name: 'a note has none' }],
    ['edit', { id: 'big', body: 'a big title has none' }],
    ['edit', { id: 'list', body: 'a checklist has none' }],
    ['edit', { id: 'g1', title: 'a group has none' }],
    ['edit', { id: 'vault', title: 'its file’s name' }],
    ['edit', { id: 'cutNote', body: 'short' }],
    ['edit', { id: 'cutBig', text: 'short' }],
    ['edit', { id: 'g1', in: 'g2' }],
    ['edit', { id: 'g1', in: 'g1' }],
    ['move', { id: 'in1', x: 100, y: 200 }],
  ];
  // enough good entries that one bad one is well under half
  const base = { add: [note(1), note(2)], collections: [{ name: 'Ideas' }], remove: ['n9'] };
  const wrong = senseless.flatMap(([list, entry]) => {
    const before: unknown[] = list === 'add' || list === 'collections' || list === 'remove' ? base[list] : [];
    const got = run({ ...base, [list]: [...before, entry] });
    return got.kind === 'ok' && got.skipped === 1 && count(got.reply) === 4
      ? []
      : [`${list} ${JSON.stringify(entry)} gave ${JSON.stringify(got)}`];
  });
  assert.deepStrictEqual(wrong, []);
});
await c.check('an id to remove given twice is removed once', () => {
  const got = ok({ remove: ['n1', 'n1', 'n2'] });
  assert.deepStrictEqual(got.reply.remove, ['n1', 'n2']);
  assert.strictEqual(got.skipped, 1);
});
await c.check('an odd colour, place or group costs a note only that', () => {
  const got = ok({ add: [{ title: 'A', color: 'yellow', x: 'left', in: 'Nowhere' }] });
  assert.deepStrictEqual([got.reply.add, got.skipped], [[{ title: 'A' }], 0]);
});
await c.check('on a board with no cards a note gets no place', () => {
  const none = { cards: [], box: { x: Infinity, y: Infinity, w: -Infinity, h: -Infinity } };
  const got = checkEdits('{"add":[{"title":"A","x":10,"y":10}]}', none, false);
  assert.ok(got.kind === 'ok');
  assert.deepStrictEqual([got.reply.add?.[0]?.title, got.reply.add?.[0]?.x], ['A', undefined]);
});
await c.check('invalid entries don’t use up the 40', () => {
  const got = ok({ add: [...Array.from({ length: 10 }, () => ({})), ...notes(40)] });
  assert.deepStrictEqual([count(got.reply), got.skipped], [40, 10]);
});
await c.check('places are held within 4,000 pixels of the board on every side', () => {
  const left = box.x - 4_000,
    right = box.x + box.w + 4_000,
    top = box.y - 4_000,
    bottom = box.y + box.h + 4_000;
  const places = [
    { x: -1e9, y: -1e9 },
    { x: 1e9, y: 1e9 },
    { x: left, y: bottom },
    { x: right, y: top },
    { x: 500, y: 300 },
  ];
  const held = [
    { x: left, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
    { x: right, y: top },
    { x: 500, y: 300 },
  ];
  const got = ok({
    add: places.map((p, i) => ({ ...note(i), ...p })),
    collections: places.map((p, i) => ({ name: `G${i}`, ...p })),
    move: places.map((p, i) => ({ id: `n${i}`, ...p })),
  });
  const at = (list: readonly { x?: number; y?: number }[] = []) => list.map(({ x, y }) => ({ x, y }));
  assert.deepStrictEqual(at(got.reply.add), held, 'add');
  assert.deepStrictEqual(at(got.reply.collections), held, 'collections');
  assert.deepStrictEqual(at(got.reply.move), held, 'move');
});
await c.check('a note with no place stays without one', () => {
  const [added] = ok(good).reply.add ?? [];
  assert.ok(added);
  assert.strictEqual(added.x, undefined);
  assert.strictEqual(added.y, undefined);
});
await c.check('at most 40 changes are made, and the rest counted', () => {
  const all = ok({ add: notes(40) });
  assert.deepStrictEqual([count(all.reply), all.skipped], [40, 0]);
  const over = ok({ add: notes(60) });
  assert.deepStrictEqual([count(over.reply), over.skipped], [40, 20]);
  const mixed = ok({
    add: notes(25),
    edit: ids.slice(0, 25).map(id => ({ id, title: 'T' })),
    move: ids.slice(25, 35).map(id => ({ id, x: 100, y: 200 })),
  });
  assert.deepStrictEqual([count(mixed.reply), mixed.skipped], [40, 20], 'over all the lists together');
});
await c.check('more than 3 cards to remove are asked about first', () => {
  const got = ok({ add: [note(1)], remove: ['n0', 'n1', 'n2', 'n3'] });
  assert.deepStrictEqual(got.asks, ['n0', 'n1', 'n2', 'n3']);
  assert.ok(!('remove' in got.reply), 'nothing removed yet');
  assert.strictEqual(got.reply.add?.length, 1);
  assert.deepStrictEqual(ok({ remove: ['n0', 'n1', 'n2', 'n3', 'n4'] }).asks, ['n0', 'n1', 'n2', 'n3', 'n4']);
});
await c.check('3 cards to remove are not asked about, and unknown ones don’t count', () => {
  for (const remove of [
    ['n0', 'n1', 'n2'],
    ['n0', 'gone', 'n1', 'lost', 'n2'],
    ['n0', 'n0', 'n1', 'n2'],
  ]) {
    const got = ok({ remove });
    assert.deepStrictEqual(got.reply.remove, ['n0', 'n1', 'n2'], remove.join());
    assert.strictEqual(got.asks, undefined, remove.join());
  }
});
await c.check('more than half unknown or senseless fails, and exactly half doesn’t', () => {
  const bad = { id: 'gone', title: 'x' };
  failed(run({ edit: [bad] }), 'mostly-invalid');
  failed(run({ add: [note(1)], edit: [bad, bad] }), 'mostly-invalid');
  failed(run({ add: [{}, {}, note(1)] }), 'mostly-invalid');
  failed(run({ remove: ['gone', 'lost', 'n0'] }), 'mostly-invalid');
  const half = ok({ add: [note(1), note(2)], edit: [bad, bad] });
  assert.deepStrictEqual([count(half.reply), half.skipped], [2, 2]);
});
await c.check('entries over the cap don’t make an answer fail', () => {
  const got = ok({ add: notes(100) });
  assert.deepStrictEqual([count(got.reply), got.skipped], [40, 60]);
});
await c.check('no change at all is empty', () => {
  for (const answer of [
    {},
    { add: [], edit: [], move: [], collections: [], remove: [] },
    { say: 'Done.', connect: [['n0', 'n1']], titles: [{ text: 'A' }] },
  ])
    assert.deepStrictEqual(run(answer), { kind: 'failed', why: 'empty' }, JSON.stringify(answer));
});
await c.check('a refusal alone is passed on', () => {
  for (const why of ['needs-claude', 'unclear'] as const) {
    assert.deepStrictEqual(run({ cannot: why }), { kind: 'cannot', why });
    // a server holding the model to the schema may have it send every list
    assert.deepStrictEqual(run({ cannot: why, add: [], remove: [] }), { kind: 'cannot', why }, 'with empty lists');
  }
});
await c.check('a refusal beside any change fails', () => {
  for (const change of [
    { add: [note(1)] },
    { collections: [{ name: 'Ideas' }] },
    { edit: [{ id: 'n0', title: 'A' }] },
    { move: [{ id: 'n0', x: 100, y: 200 }] },
    { remove: ['n0'] },
    { remove: ['n0', 'n1', 'n2', 'n3'] },
    { remove: ['gone'] },
  ])
    assert.deepStrictEqual(
      run({ cannot: 'unclear', ...change }),
      { kind: 'failed', why: 'cannot-and-changes' },
      JSON.stringify(change),
    );
});
await c.check('a field that isn’t listed never reaches the reply, nor does an empty list', () => {
  const got = ok({
    say: 'Done.',
    next: ['more'],
    connect: [['n0', 'n1']],
    add: [{ title: 'A', tags: ['x'], due: '2027-01-01', type: 'image', key: 'k' }],
    edit: [{ id: 'n0', title: 'B', tags: ['y'], size: 'big' }],
    move: [],
    remove: ['gone'],
    collections: [],
  });
  assert.deepStrictEqual(Object.keys(got.reply).sort(), ['add', 'edit']);
  const [added] = got.reply.add ?? [],
    [edited] = got.reply.edit ?? [];
  assert.ok(added && edited);
  for (const key of ['tags', 'due', 'key']) assert.ok(!(key in added), `add.${key}`);
  assert.notStrictEqual(added.type, 'image');
  for (const key of ['tags', 'size']) assert.ok(!(key in edited), `edit.${key}`);
});
await c.check('a reply with every list and field passes Myra’s own check unchanged', () => {
  const colour = COLOURS[1];
  const answer = {
    collections: [{ name: 'Ideas', x: 100, y: 200 }],
    add: [{ title: 'A', body: 'B', x: 300, y: 400, color: colour, in: 'Ideas' }],
    edit: [
      { id: 'n0', title: 'C', body: 'D', in: 'g2' },
      { id: 'big', text: 'E' },
      { id: 'g1', name: 'F' },
    ],
    move: [{ id: 'n1', x: 500, y: 600 }],
    remove: ['n2'],
  };
  const got = ok(answer);
  assert.strictEqual(got.skipped, 0);
  const data = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
  assert.deepStrictEqual(data(parseReply(got.reply)), data(got.reply));
  // and nothing was lost on the way to it
  for (const [list, entries] of Object.entries(answer)) {
    const sent: unknown = Reflect.get(got.reply, list);
    assert.ok(Array.isArray(sent) && sent.length === entries.length, list);
    entries.forEach((entry, i) => {
      // an id to remove is the whole entry
      if (typeof entry === 'string') {
        assert.strictEqual(sent[i], entry);
        return;
      }
      const out = record(sent[i], list);
      for (const [key, value] of Object.entries(entry)) assert.strictEqual(out[key], value, `${list}.${key}`);
    });
  }
});
await c.check('the schema a server holds the model to lists the fields that are read', () => {
  const props = record(record(LOCAL_SCHEMA, 'schema').properties, 'properties');
  const fields = ['add', 'cannot', 'collections', 'edit', 'move', 'remove'];
  assert.deepStrictEqual(Object.keys(props).sort(), fields);
  assert.deepStrictEqual(Object.keys(localReply.shape).sort(), fields);
  const lists = {
    collections: ['name', 'x', 'y'],
    add: ['body', 'color', 'in', 'title', 'x', 'y'],
    edit: ['body', 'id', 'in', 'name', 'text', 'title'],
    move: ['id', 'x', 'y'],
  };
  for (const [list, keys] of Object.entries(lists)) {
    const items = record(record(props[list], list).items, `${list} items`);
    assert.deepStrictEqual(Object.keys(record(items.properties, list)).sort(), keys, list);
    assert.strictEqual(items.additionalProperties, false, list);
  }
  assert.strictEqual(record(record(props.remove, 'remove').items, 'remove items').type, 'string');
});
c.done();
console.log('LOCAL EDITS OK');
