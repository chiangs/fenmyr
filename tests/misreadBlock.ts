// A process build that read a wire wrongly says so: its block draws "The dashed wire from Draft to Legal review was built
// as a path every case takes.", or the same for a flow wire that made no path and a hierarchy wire that made one, marked
// as a problem, after the files and the changes it didn't make and before how the preview ran, and Myra's one line for the
// block says it too. A record keeps the wires and drops what isn't one, and a build with none reads as it did. In Node: the block is the pieces the chat draws from a record.
import './support/nodePage.ts';
import assert from 'node:assert';
import { type BuildRecord, buildLine, readBuildRecord } from '../src/shared/build.ts';
import { type Misread, misreadWords } from '../src/shared/misreadWires.ts';
import { buildPieces } from '../src/web/proto/buildBlock.ts';
import { checks } from './support/checks.ts';

const c = checks();
const T = Date.UTC(2026, 11, 12, 9, 30);
const FLOW = { kind: 'text', path: 'src/flow.json', added: 4, removed: 2 } as const;
const DRAFT: Misread = { wire: 'dashed', from: 'Draft', to: 'Legal review' };
const SAID = 'The dashed wire from Draft to Legal review was built as a path every case takes.';
const record = (misread: Misread[] | undefined, more: Record<string, unknown> = {}): BuildRecord => ({
  kind: 'build',
  board: 'pb',
  build: 'b1',
  request: 'Build the document process.',
  cards: 3,
  start: { at: T, snapshot: 'a'.repeat(40) },
  end: {
    kind: 'built',
    at: T + 30_000,
    files: [FLOW],
    outside: [],
    ...(misread ? { misread } : {}),
    from: [],
    check: { kind: 'ran', count: 0, errors: [] },
    ...more,
  },
});
const block = (a: BuildRecord) => {
  const box = buildPieces(a).find(p => 'slot' in p && p.slot === 'summary');
  assert(box && 'lines' in box, 'the build has a block');
  return { lines: [...box.lines], marks: [...('marks' in box && box.marks ? box.marks : [])] };
};

await c.check('it says which wire, after the files and before how the preview ran, marked as a problem', () => {
  assert.strictEqual(misreadWords(DRAFT), SAID);
  const seen = block(record([DRAFT]));
  assert.deepStrictEqual(seen.lines, ['Read 3 cards', 'src/flow.json +4 −2', SAID, 'Preview runs · no errors']);
  assert.deepStrictEqual(seen.marks, ['done', 'done', 'bad', 'done']);
  const two = block(record([DRAFT, { wire: 'dashed', from: 'Legal review', to: 'Publish' }]));
  assert.deepStrictEqual(two.lines.slice(2, 4), [
    SAID,
    'The dashed wire from Legal review to Publish was built as a path every case takes.',
  ]);
  assert.deepStrictEqual(two.marks, ['done', 'done', 'bad', 'bad', 'done']);
});

await c.check('a flow wire with no path and a hierarchy wire built as one are said as plainly', () => {
  const flow: Misread = { wire: 'flow', from: 'Draft', to: 'Publish' };
  const part: Misread = { wire: 'hierarchy', from: 'Publish', to: 'Check the links' };
  assert.strictEqual(
    misreadWords(flow),
    'The flow wire from Draft to Publish was built with no path from one to the other.',
  );
  assert.strictEqual(
    misreadWords(part),
    'The hierarchy wire from Publish to Check the links was built as a path, but it makes the second part of the first.',
  );
  assert.deepStrictEqual(block(record([flow, part])).marks, ['done', 'done', 'bad', 'bad', 'done']);
});

await c.check('it comes after the changes the build didn’t make', () => {
  const missed = [
    { try: { kind: 'skip', step: 'approve' }, what: 'Skip Manager approves', was: '', cards: [], withRule: false },
  ];
  const seen = block(record([DRAFT], { missed }));
  assert.deepStrictEqual(seen.lines.slice(2, 4), [
    'I didn’t make 1 of the changes you tried: Skip Manager approves',
    SAID,
  ]);
});

await c.check('a build that read every dashed wire as optional reads as it did', () => {
  assert.deepStrictEqual(block(record(undefined)).lines, [
    'Read 3 cards',
    'src/flow.json +4 −2',
    'Preview runs · no errors',
  ]);
});

await c.check('Myra’s line for the block says it after the files and before how the preview ran', () => {
  assert.strictEqual(
    buildLine(record([DRAFT]), null),
    `Built in 30 s: src/flow.json +4 −2. ${SAID.slice(0, -1)}. Preview runs · no errors`,
  );
  assert.strictEqual(
    buildLine(record(undefined), null),
    'Built in 30 s: src/flow.json +4 −2. Preview runs · no errors',
  );
});

await c.check('the record keeps the wires, and drops what isn’t one', () => {
  const stored = (misread: unknown) => {
    const a = record(undefined);
    return readBuildRecord({ ...a, end: { ...a.end, misread } });
  };
  const misreadOf = (a: BuildRecord | null) => (a?.end?.kind === 'built' ? a.end.misread : undefined);
  assert.deepStrictEqual(misreadOf(stored([DRAFT])), [DRAFT]);
  assert.deepStrictEqual(
    misreadOf(stored([DRAFT, { from: 1 }, 'x', null, { wire: 'plain', from: 'a', to: 'b' }])),
    [DRAFT],
    'a bad one drops alone',
  );
  for (const x of [[], 'x', {}, null, [{ from: 1 }], [{ from: 'a', to: 'b' }]])
    assert.strictEqual(misreadOf(stored(x)), undefined, JSON.stringify(x));
});

c.done();
console.log('MISREAD BLOCK OK');
