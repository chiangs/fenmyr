// A note tagged #ignore, in any case, is left out of what a build is sent, for a screens prototype and a process alike:
// when nothing is selected, when it is, and when it and others are, with no wire to it on the cards that are sent. Only
// notes have tags, so no other card is left out. Myra's welcome notes and a process board's example step start with the
// tag, so a board with only those cards sends none of them. The note beside the example names each field the example
// fills in, and the notes keep to the words each is meant to say. No app.
import assert from 'node:assert';
import { IGNORE_TAG, isIgnored } from '../src/shared/ignoreTag.ts';
import type { Card, Wire } from '../src/shared/model.ts';
import { aboutOf, buildBriefs } from '../src/web/proto/brief.ts';
import { PROCESS_EXAMPLE, PROCESS_KEY, PROCESS_NOTES, WELCOME_NOTES } from '../src/web/proto/welcomeWords.ts';
import { checks } from './support/checks.ts';

const c = checks();
const note = (id: string, y: number, tags?: string[]): Card => ({
  id,
  type: 'note',
  x: 0,
  y,
  w: 220,
  h: 140,
  title: `Step ${id}`,
  ...(tags ? { tags } : {}),
});
const idsOf = (cards: readonly { id: string }[]) => cards.map(x => x.id);

await c.check('a note with the tag in any case is ignored, and nothing else is', () => {
  assert.strictEqual(IGNORE_TAG, 'ignore');
  for (const tags of [['ignore'], ['Ignore'], ['IGNORE'], ['other', 'ignore'], ['ignore', 'other']])
    assert.ok(isIgnored(note('a', 0, tags)), `${tags} is ignored`);
  for (const tags of [undefined, [], ['ignored'], ['not-ignore'], ['other'], ['ign']])
    assert.ok(!isIgnored(note('a', 0, tags)), `${JSON.stringify(tags)} is not`);
  const base = { id: 'x', x: 0, y: 0, w: 100, h: 100, tags: ['ignore'] };
  const others: Card[] = [
    { ...base, type: 'doc' },
    { ...base, type: 'checklist', items: [] },
  ];
  for (const other of others)
    assert.ok(!isIgnored(other), `a ${other.type} with the tag is still sent: only notes have tags`);
});

// a flow of three steps with a side note on the middle one, joined by wires, as a process board holds one
const cards: Card[] = [note('a', 0), note('b', 200), note('c', 400), note('side', 200, ['Ignore'])];
const wires: Wire[] = [
  { id: 'w1', a: 'a', b: 'b', arrow: true },
  { id: 'w2', a: 'b', b: 'c', arrow: true },
  { id: 'w3', a: 'side', b: 'b' },
  { id: 'w4', a: 'c', b: 'side' },
];
const kinds = {
  'a screens prototype': { cards, wires },
  'a process': { cards: [...cards, { ...note('spec', 600), type: 'doc' as const }], wires, proto: { spec: 'spec' } },
} as const;

for (const [kind, board] of Object.entries(kinds))
  for (const [selected, sent] of [
    [[], ['a', 'b', 'c']],
    [['a'], ['a']],
    [['a', 'side'], ['a']],
    [
      ['a', 'b', 'c', 'side'],
      ['a', 'b', 'c'],
    ],
    // a selection of only the note leaves nothing selected that a build can use, so it is sent everything else
    [['side'], ['a', 'b', 'c']],
  ] as const)
    await c.check(`${kind}: with ${JSON.stringify(selected)} selected a build is sent ${sent}`, () => {
      const { briefs } = buildBriefs(board, new Set(selected), false);
      assert.deepStrictEqual(briefs.map(b => b.id).sort(), [...sent].sort());
      assert.ok(!briefs.some(b => b.text.includes('side')), 'no card mentions the note, as a wire to it or otherwise');
      assert.ok(
        briefs.every(b => !JSON.parse(b.text).wires?.some((w: { to: string }) => w.to === 'side')),
        'and no card has a wire to it',
      );
    });

await c.check('the note is left out of what a build is about, and the same note without the tag is not', () => {
  assert.deepStrictEqual(idsOf(aboutOf({ cards })), ['a', 'b', 'c']);
  const plain = cards.map(x => (x.id === 'side' ? note('side', 200) : x));
  assert.deepStrictEqual(idsOf(aboutOf({ cards: plain })), ['a', 'b', 'c', 'side']);
  const { briefs } = buildBriefs({ cards: plain, wires }, new Set(), false);
  assert.ok(
    briefs.some(b => b.id === 'side'),
    'once the tag is off the note is sent',
  );
});

// Myra's notes and the example step as the cards a new board starts with
const asCards = (notes: readonly { tags: readonly string[] }[], example: boolean): Card[] => [
  ...notes.map((n, i) => ({ id: `m${i}`, type: 'note' as const, x: 0, y: i * 300, w: 400, h: 200, tags: [...n.tags] })),
  ...(example
    ? [PROCESS_KEY, PROCESS_EXAMPLE].map(({ tags }, i) => ({
        id: `ex${i}`,
        type: 'note' as const,
        x: 500,
        y: 300 + i * 200,
        w: 220,
        h: 133,
        tags: [...tags],
      }))
    : []),
];
for (const [what, notes, example] of [
  ['a screens board', WELCOME_NOTES, false],
  ['a process board', PROCESS_NOTES, true],
] as const)
  await c.check(`${what} with only its welcome cards sends none of them`, () => {
    const board = { cards: asCards(notes, example), wires: [] };
    assert.ok(board.cards.length >= 3 && board.cards.every(isIgnored), 'each starts with the tag');
    assert.deepStrictEqual(buildBriefs(board, new Set(), false).items, []);
    assert.deepStrictEqual(buildBriefs(board, new Set(idsOf(board.cards)), false).items, []);
  });

await c.check('the example step fills in each field the note beside it names', () => {
  const words = PROCESS_NOTES.find(n => n.title === 'What to put on the board')?.text ?? '';
  const named = [...words.matchAll(/^(Label|Title|Body): /gm)].map(m => m[1]);
  assert.deepStrictEqual(named, ['Label', 'Title', 'Body'], 'in the order a note shows them, top to bottom');
  assert.deepStrictEqual(
    [PROCESS_EXAMPLE.label, PROCESS_EXAMPLE.title, PROCESS_EXAMPLE.body, [...PROCESS_EXAMPLE.tags]],
    ['HR', 'Check details', 'Compares the details with our records, takes 3 days', ['ignore']],
  );
  assert.strictEqual(PROCESS_EXAMPLE.w, 220);
  assert.ok(words.includes('#ignore'), 'the note says what the tag does');
});

c.done();
console.log('ignoreTag: ok');
