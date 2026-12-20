// A note or a Doc tagged #ignore, in any case, is left out of what a build is sent, for a screens prototype and a process
// alike: when nothing is selected, when it is, and when it and others are, with no wire to it on the cards that are sent.
// Only a note and a Doc are given tags, so no other card is left out. A Rules or Design Doc with the tag is left out of
// the guides too. Myra's welcome notes and a process board's example step start with the tag, so a board with only those
// cards sends none of them. The note beside the example names each field the example
// fills in, and the notes keep to the words each is meant to say. No app.
import assert from 'node:assert';
import { guidesOf } from '../src/shared/guides.ts';
import { IGNORE_TAG, isIgnored } from '../src/shared/ignoreTag.ts';
import type { Card, CardOf, Wire } from '../src/shared/model.ts';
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
const doc = (id: string, y: number, tags?: string[], more: Partial<CardOf<'doc'>> = {}): Card => ({
  id,
  type: 'doc',
  x: 300,
  y,
  w: 240,
  h: 52,
  title: `Doc ${id}`,
  body: `<p>Words of ${id}</p>`,
  ...(tags ? { tags } : {}),
  ...more,
});
const idsOf = (cards: readonly { id: string }[]) => cards.map(x => x.id);
const TAGS_IN_ANY_CASE = [['ignore'], ['Ignore'], ['IGNORE'], ['other', 'ignore'], ['ignore', 'other']];
const NOT_THE_TAG = [undefined, [], ['ignored'], ['not-ignore'], ['other'], ['ign']];

await c.check('a note with the tag in any case is ignored, and nothing else is', () => {
  assert.strictEqual(IGNORE_TAG, 'ignore');
  for (const tags of TAGS_IN_ANY_CASE) assert.ok(isIgnored(note('a', 0, tags)), `${tags} is ignored`);
  for (const tags of NOT_THE_TAG) assert.ok(!isIgnored(note('a', 0, tags)), `${JSON.stringify(tags)} is not`);
  const base = { id: 'x', x: 0, y: 0, w: 100, h: 100, tags: ['ignore'] };
  const others: Card[] = [{ ...base, type: 'checklist', items: [] }];
  for (const other of others)
    assert.ok(!isIgnored(other), `a ${other.type} with the tag is still sent: only a note and a Doc have tags`);
});

await c.check('a Doc with the tag in any case is ignored, and one without it is not', () => {
  for (const tags of TAGS_IN_ANY_CASE) assert.ok(isIgnored(doc('d', 0, tags)), `${tags} is ignored`);
  for (const tags of NOT_THE_TAG) assert.ok(!isIgnored(doc('d', 0, tags)), `${JSON.stringify(tags)} is not`);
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

// two steps, a reference Doc beside them, and one more Doc with the tag
const withDocs: Card[] = [note('a', 0), note('b', 200), doc('ref', 0), doc('away', 200, ['Ignore'])];

for (const [selected, sent] of [
  [[], ['a', 'b', 'ref']],
  [['ref'], ['ref']],
  [['a', 'away'], ['a']],
  // a selection of only the tagged Doc leaves nothing selected that a build can use, so it is sent everything else
  [['away'], ['a', 'b', 'ref']],
] as const)
  await c.check(`a Doc tagged #ignore is left out of a build with ${JSON.stringify(selected)} selected`, () => {
    const { briefs } = buildBriefs({ cards: withDocs, wires: [] }, new Set(selected), false);
    assert.deepStrictEqual(briefs.map(b => b.id).sort(), [...sent].sort());
    assert.ok(!briefs.some(b => b.text.includes('Words of away')), 'its words are in no brief');
  });

await c.check('the Doc is left out of what a build is about, and the same Doc without the tag is not', () => {
  assert.deepStrictEqual(idsOf(aboutOf({ cards: withDocs })), ['a', 'b', 'ref']);
  const plain = withDocs.map(x => (x.id === 'away' ? doc('away', 200) : x));
  assert.deepStrictEqual(idsOf(aboutOf({ cards: plain })), ['a', 'b', 'ref', 'away']);
  assert.ok(buildBriefs({ cards: plain, wires: [] }, new Set(), false).briefs.some(b => b.id === 'away'));
});

await c.check(
  'a Rules or Design Doc tagged #ignore is left out of the guides, with its switch for the repo’s file',
  () => {
    const guide = (id: string, role: 'rules' | 'design', tags?: string[], ignoreRepo = false) =>
      doc(id, 0, tags, { role, body: `${id} words`, ...(ignoreRepo ? { ignoreRepo } : {}) });
    const kept = guidesOf([guide('r1', 'rules'), guide('d1', 'design', undefined, true)]);
    assert.deepStrictEqual(kept, {
      rules: { text: 'r1 words', ignoreRepo: false },
      design: { text: 'd1 words', ignoreRepo: true },
    });
    const left = guidesOf([guide('r1', 'rules', ['Ignore']), guide('d1', 'design', ['ignore'], true)]);
    assert.deepStrictEqual(left, {
      rules: { text: '', ignoreRepo: false },
      design: { text: '', ignoreRepo: false },
    });
    // one of two cards of a role is left out, and the other still speaks
    const half = guidesOf([guide('r1', 'rules'), { ...guide('r2', 'rules', ['ignore']), y: 300 }]);
    assert.strictEqual(half.rules.text, 'r1 words');
    // and a guide is no card a build is sent, tag or none
    const { briefs } = buildBriefs(
      { cards: [note('a', 0), guide('r1', 'rules', ['ignore'])], wires: [] },
      new Set(),
      false,
    );
    assert.deepStrictEqual(
      briefs.map(b => b.id),
      ['a'],
    );
  },
);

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
