// A build counts the notes and Docs tagged #ignore it left out: those among the selected cards, among the brought ones,
// or on the whole board when nothing usable is selected, and a selection of only tagged cards builds the whole board, so
// every one counts. The record keeps the count as a whole number above 0, and how many of those were Docs, and reads
// them back as that alone. The block says it right after the line of what was read, marked done, with a vibe build's
// line and the lines of what was left out after it, and Myra's line for the block says it too: by kind, so Docs and notes
// are each counted, and a record from before Docs took tags reads as notes. She is told what the tag means on a prototype
// of either kind and not on an ordinary board. In Node: the block is the pieces the chat draws from a record.
import './support/nodePage.ts';
import assert from 'node:assert';
import fs from 'node:fs';
import { ask } from '../src/host/prompts.ts';
import { type BuildRecord, buildLine, readBuildRecord } from '../src/shared/build.ts';
import type { ContextUse } from '../src/shared/contextFit.ts';
import { skippedWords } from '../src/shared/ignoreTag.ts';
import type { Card, Wire } from '../src/shared/model.ts';
import { VIBE_LINE } from '../src/shared/vibe.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { buildPieces } from '../src/web/proto/buildBlock.ts';
import { checks } from './support/checks.ts';

const c = checks();
const note = (id: string, tags?: string[]): Card => ({
  id,
  type: 'note',
  x: 0,
  y: 0,
  w: 220,
  h: 140,
  title: id,
  ...(tags ? { tags } : {}),
});
const board = (cards: Card[], wires: Wire[] = []) => ({ cards, wires });
const skippedBy = (b: ReturnType<typeof board>, sel: string[], brought = false) =>
  buildBriefs(b, new Set(sel), brought).skipped;
const docsBy = (b: ReturnType<typeof board>, sel: string[], brought = false) =>
  buildBriefs(b, new Set(sel), brought).skippedDocs;
const doc = (id: string, tags?: string[]): Card => ({
  id,
  type: 'doc',
  x: 300,
  y: 0,
  w: 240,
  h: 52,
  title: id,
  ...(tags ? { tags } : {}),
});

// two steps, and three notes tagged in any case
const plain = board([
  note('a'),
  note('b'),
  note('t1', ['ignore']),
  note('t2', ['Ignore']),
  note('t3', ['x', 'IGNORE']),
]);

await c.check('with nothing selected every tagged note on the board counts', () => {
  assert.strictEqual(skippedBy(plain, []), 3);
  assert.strictEqual(skippedBy(board([note('a'), note('b')]), []), 0);
});

await c.check('with a selection only the tagged notes in it count', () => {
  assert.strictEqual(skippedBy(plain, ['a']), 0);
  assert.strictEqual(skippedBy(plain, ['a', 't1']), 1);
  assert.strictEqual(skippedBy(plain, ['a', 'b', 't1', 't2', 't3']), 3);
});

await c.check('a selection of only tagged notes builds the whole board, so every tagged note counts', () => {
  assert.strictEqual(skippedBy(plain, ['t1']), 3);
  assert.strictEqual(skippedBy(plain, ['t1', 't2']), 3);
  assert.deepStrictEqual(buildBriefs(plain, new Set(['t1']), false).items.length, 2);
});

await c.check('brought cards count the tagged ones among them, and nothing else, even when all are tagged', () => {
  assert.strictEqual(skippedBy(plain, ['a', 't1', 't2'], true), 2);
  assert.strictEqual(skippedBy(plain, ['a', 'b'], true), 0);
  assert.strictEqual(skippedBy(plain, ['t1'], true), 1);
  assert.strictEqual(skippedBy(plain, [], true), 0);
});

await c.check('a Doc counts as a Doc and a note as a note, among the selected and the brought', () => {
  const mixed = board([note('a'), note('t1', ['ignore']), doc('d1', ['Ignore']), doc('d2', ['ignore']), doc('plain')]);
  assert.deepStrictEqual([skippedBy(mixed, []), docsBy(mixed, [])], [3, 2], 'nothing selected: all of them');
  assert.deepStrictEqual([skippedBy(mixed, ['a', 'd1']), docsBy(mixed, ['a', 'd1'])], [1, 1], 'only the selected');
  assert.deepStrictEqual([skippedBy(mixed, ['a', 't1']), docsBy(mixed, ['a', 't1'])], [1, 0], 'a note alone');
  assert.deepStrictEqual(
    [skippedBy(mixed, ['d1']), docsBy(mixed, ['d1'])],
    [3, 2],
    'only a tagged Doc builds the board',
  );
  assert.deepStrictEqual([skippedBy(mixed, ['a', 'd2'], true), docsBy(mixed, ['a', 'd2'], true)], [1, 1], 'brought');
  assert.deepStrictEqual([skippedBy(plain, []), docsBy(plain, [])], [3, 0], 'a board with no Doc counts none');
});

await c.check(
  'a card that is given no tags is no count, and neither is one the build is never sent whatever its tag',
  () => {
    const other: Card = { id: 'list', type: 'checklist', x: 0, y: 0, w: 100, h: 100, tags: ['ignore'], items: [] };
    assert.strictEqual(skippedBy(board([note('a'), other]), []), 0, 'a checklist has no tags to speak of');
    const spec = {
      cards: [note('a'), note('spec', ['ignore']), note('t', ['ignore'])],
      wires: [],
      proto: { spec: 'spec' },
    };
    assert.strictEqual(skippedBy(spec, []), 1, 'the spec card is left out whatever its tag');
  },
);

const record = (more: Partial<BuildRecord> = {}, lost: Partial<ContextUse> = {}): BuildRecord => ({
  kind: 'build',
  board: 'pb',
  build: 'b1',
  request: 'Build it.',
  cards: 4,
  start: {
    at: 1000,
    snapshot: 'a'.repeat(40),
    use: {
      window: 1_000_000,
      parts: [
        { kind: 'request', tokens: 300 },
        { kind: 'cards', tokens: 19_000, count: 12 },
      ],
      left: [],
      pictures: [],
      shortened: [],
      unseen: [],
      tooBig: [],
      ...lost,
    },
  },
  end: {
    kind: 'built',
    at: 31_000,
    files: [{ kind: 'text', path: 'src/flow.json', added: 4, removed: 2 }],
    outside: [],
    from: [],
    check: { kind: 'ran', count: 0, errors: [] },
  },
  ...more,
});
const READ = 'Read 12 cards · about 2% of the context';
const block = (a: BuildRecord) => {
  const box = buildPieces(a).find(p => 'slot' in p && p.slot === 'summary');
  assert(box && 'lines' in box, 'the build has a block');
  return { lines: [...box.lines], marks: [...('marks' in box && box.marks ? box.marks : [])] };
};

await c.check('the words for one note and for several', () => {
  assert.strictEqual(skippedWords(1), 'Skipped 1 note tagged #ignore');
  assert.strictEqual(skippedWords(2), 'Skipped 2 notes tagged #ignore');
  assert.strictEqual(skippedWords(5), 'Skipped 5 notes tagged #ignore');
  assert.strictEqual(skippedWords(5, 0), 'Skipped 5 notes tagged #ignore');
});

await c.check('the words for Docs alone, for notes alone, and for both', () => {
  assert.strictEqual(skippedWords(1, 1), 'Skipped 1 doc tagged #ignore');
  assert.strictEqual(skippedWords(2, 2), 'Skipped 2 docs tagged #ignore');
  assert.strictEqual(skippedWords(3, 1), 'Skipped 1 doc and 2 notes tagged #ignore');
  assert.strictEqual(skippedWords(2, 1), 'Skipped 1 doc and 1 note tagged #ignore');
  assert.strictEqual(skippedWords(4, 2), 'Skipped 2 docs and 2 notes tagged #ignore');
  assert.strictEqual(skippedWords(2, 5), 'Skipped 2 docs tagged #ignore', 'no more Docs than cards');
});

await c.check('the words for a kind of card come from the card table, and are not written out again here', () => {
  const source = fs.readFileSync(new URL('../src/shared/ignoreTag.ts', import.meta.url), 'utf8');
  assert.ok(source.includes('nounOf('), 'a kind is named by nounOf');
  assert.deepStrictEqual(source.match(/'(?:docs|notes)'/g), null, 'and no plural is spelt out by hand');
});

await c.check('the record keeps it only as a whole number above 0, through a save and a load', () => {
  const read = (skipped: unknown) => readBuildRecord(JSON.parse(JSON.stringify({ ...record(), skipped })));
  assert.strictEqual(read(3)?.skipped, 3);
  assert.strictEqual(read(1)?.skipped, 1);
  for (const x of [0, -1, 1.5, NaN, Infinity, '2', true, null, {}, [], [2], undefined])
    assert.ok(!('skipped' in (read(x) ?? { skipped: 0 })), `${JSON.stringify(x)} is not kept`);
  assert.strictEqual(readBuildRecord(JSON.parse(JSON.stringify(record({ skipped: 4 }))))?.skipped, 4);
  assert.ok(!('skipped' in (readBuildRecord(JSON.parse(JSON.stringify(record()))) ?? { skipped: 0 })));
});

await c.check('the record keeps how many were Docs only as a whole number above 0, within what was skipped', () => {
  const read = (more: object) => readBuildRecord(JSON.parse(JSON.stringify({ ...record(), ...more })));
  assert.strictEqual(read({ skipped: 3, skippedDocs: 2 })?.skippedDocs, 2);
  assert.strictEqual(read({ skipped: 2, skippedDocs: 5 })?.skippedDocs, 2, 'never more than were skipped');
  for (const x of [0, -1, 1.5, NaN, '2', true, null, {}, [], undefined])
    assert.ok(!('skippedDocs' in (read({ skipped: 3, skippedDocs: x }) ?? { skippedDocs: 0 })), `${JSON.stringify(x)}`);
  assert.ok(
    !('skippedDocs' in (read({ skippedDocs: 2 }) ?? { skippedDocs: 0 })),
    'with nothing skipped, none were Docs',
  );
  assert.strictEqual(read({ skipped: 3 })?.skippedDocs, undefined, 'a record from before Docs took tags');
});

await c.check('the block says it right after the line of what was read, marked done', () => {
  const seen = block(record({ skipped: 1 }));
  assert.deepStrictEqual(seen.lines, [
    READ,
    'Skipped 1 note tagged #ignore',
    'src/flow.json +4 −2',
    'Preview runs · no errors',
  ]);
  assert.deepStrictEqual(seen.marks, ['done', 'done', 'done', 'done']);
  assert.strictEqual(block(record({ skipped: 5 })).lines[1], 'Skipped 5 notes tagged #ignore');
});

await c.check('the block says Docs and notes by kind, and a record from before Docs took tags says notes', () => {
  assert.strictEqual(
    block(record({ skipped: 3, skippedDocs: 1 })).lines[1],
    'Skipped 1 doc and 2 notes tagged #ignore',
  );
  assert.strictEqual(block(record({ skipped: 2, skippedDocs: 2 })).lines[1], 'Skipped 2 docs tagged #ignore');
  assert.strictEqual(block(record({ skipped: 2 })).lines[1], 'Skipped 2 notes tagged #ignore');
});

await c.check('a build that skipped none reads as it did', () => {
  assert.deepStrictEqual(block(record()).lines, [READ, 'src/flow.json +4 −2', 'Preview runs · no errors']);
});

await c.check('a vibe build’s line and the lines of what was left out follow it, each with its own mark', () => {
  const seen = block(record({ skipped: 2, vibe: { reading: 'Mood: quiet' } }, { left: ['n3', 'n4'] }));
  assert.deepStrictEqual(seen.lines, [
    READ,
    'Skipped 2 notes tagged #ignore',
    VIBE_LINE,
    '2 cards were left out to fit',
    'src/flow.json +4 −2',
    'Preview runs · no errors',
  ]);
  assert.deepStrictEqual(seen.marks, ['done', 'done', 'done', 'bad', 'done', 'done']);
  const left = block(record({ skipped: 2 }, { left: ['n3'] }));
  assert.deepStrictEqual(left.lines.slice(0, 3), [
    READ,
    'Skipped 2 notes tagged #ignore',
    '1 card was left out to fit',
  ]);
  assert.deepStrictEqual(left.marks.slice(0, 3), ['done', 'done', 'bad']);
});

await c.check('it shows in a block that has not ended, and in one from before builds kept what they were sent', () => {
  const asked: BuildRecord = { kind: 'build', board: 'pb', build: 'b2', request: 'Build it.', cards: 3, skipped: 1 };
  assert.deepStrictEqual(block(asked).lines, ['Read 3 cards', 'Skipped 1 note tagged #ignore']);
  assert.deepStrictEqual(block({ ...record({ skipped: 1 }), start: { at: 1000, snapshot: 'a'.repeat(40) } }).lines, [
    'Read 4 cards',
    'Skipped 1 note tagged #ignore',
    'src/flow.json +4 −2',
    'Preview runs · no errors',
  ]);
});

await c.check('Myra’s line for the block says it after the files and before how the preview ran', () => {
  assert.strictEqual(
    buildLine(record({ skipped: 2 }), null),
    'Built in 30 s: src/flow.json +4 −2. Skipped 2 notes tagged #ignore. Preview runs · no errors',
  );
  assert.strictEqual(
    buildLine(record({ skipped: 3, skippedDocs: 1 }), null),
    'Built in 30 s: src/flow.json +4 −2. Skipped 1 doc and 2 notes tagged #ignore. Preview runs · no errors',
  );
  assert.strictEqual(buildLine(record(), null), 'Built in 30 s: src/flow.json +4 −2. Preview runs · no errors');
});

const base = {
  request: 'what do you read here?',
  boardJSON: '{}',
  style: { name: 'Myra', chat: 'normal' as const, emoji: true },
  commands: undefined,
  confirmed: false,
  mobbin: false,
  higgs: false,
  web: false,
  vaultNotes: [],
  vaultTasks: undefined,
  canVault: false,
  files: [],
  plan: undefined,
};
const told = (prompt: string) => {
  const from = prompt.indexOf('IGNORED CARDS:');
  return from === -1 ? null : prompt.slice(from, prompt.indexOf('\n', from));
};

await c.check('she is told what the tag means on a prototype of either kind, and not on an ordinary board', () => {
  const screens = told(ask({ ...base, prototype: true })),
    process = told(ask({ ...base, prototype: true, process: true }));
  assert.ok(screens && process, 'both kinds are told');
  assert.strictEqual(screens, process, 'the same words');
  assert.match(
    screens,
    /a note or a Doc tagged "ignore" is left out of every build and is no part of what is being built/,
  );
  assert.match(screens, /never sum it up as a step, never name its words in a build request/);
  assert.match(screens, /never add the tag to a card or remove it unless they ask/);
  assert.match(screens, /When a step seems to be missing from a build, look for the tag on its note or Doc/);
  assert.strictEqual(told(ask({ ...base, prototype: false })), null, 'an ordinary board is told nothing');
  const on = ask({ ...base, prototype: true, process: true });
  assert.ok(on.indexOf('IGNORED CARDS:') < on.indexOf('PROCESS BOARD:'), 'it comes before what she reads of a process');
});

c.done();
console.log('SKIPPED NOTES OK');
