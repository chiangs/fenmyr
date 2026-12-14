// A process build whose flow no case can finish says so: its block draws "No case can finish: no path leads to an end."
// marked as a problem, after the wires it read wrongly and before how the preview ran, and Myra's one line for the block
// says it too. A record keeps it, as true only, and a build that can finish reads as it did. In Node: the block is the
// pieces the chat draws from a record.
import './support/nodePage.ts';
import assert from 'node:assert';
import { type BuildRecord, buildLine, readBuildRecord } from '../src/shared/build.ts';
import { type Misread, misreadWords } from '../src/shared/misreadWires.ts';
import { buildPieces } from '../src/web/proto/buildBlock.ts';
import { checks } from './support/checks.ts';

const c = checks();
const T = Date.UTC(2026, 11, 14, 9, 30);
const FLOW = { kind: 'text', path: 'src/flow.json', added: 4, removed: 2 } as const;
const SAID = 'No case can finish: no path leads to an end.';
const DRAFT: Misread = { wire: 'dashed', from: 'Draft', to: 'Legal review' };
const record = (more: Record<string, unknown> = {}): BuildRecord => ({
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

await c.check('it says no case can finish, marked as a problem, before how the preview ran', () => {
  const seen = block(record({ noEnd: true }));
  assert.deepStrictEqual(seen.lines, ['Read 3 cards', 'src/flow.json +4 −2', SAID, 'Preview runs · no errors']);
  assert.deepStrictEqual(seen.marks, ['done', 'done', 'bad', 'done']);
});

await c.check('it comes after the wires the build read wrongly', () => {
  const seen = block(record({ noEnd: true, misread: [DRAFT] }));
  assert.deepStrictEqual(seen.lines.slice(2, 4), [misreadWords(DRAFT), SAID]);
  assert.deepStrictEqual(seen.marks, ['done', 'done', 'bad', 'bad', 'done']);
});

await c.check('a build that can finish reads as it did', () => {
  assert.deepStrictEqual(block(record()).lines, ['Read 3 cards', 'src/flow.json +4 −2', 'Preview runs · no errors']);
});

await c.check('Myra’s line for the block says it after the files and before how the preview ran', () => {
  assert.strictEqual(
    buildLine(record({ noEnd: true }), null),
    'Built in 30 s: src/flow.json +4 −2. No case can finish: no path leads to an end. Preview runs · no errors',
  );
  assert.strictEqual(
    buildLine(record({ noEnd: true, misread: [DRAFT] }), null),
    `Built in 30 s: src/flow.json +4 −2. ${misreadWords(DRAFT).slice(0, -1)}. No case can finish: no path leads to an end. Preview runs · no errors`,
  );
  assert.strictEqual(buildLine(record(), null), 'Built in 30 s: src/flow.json +4 −2. Preview runs · no errors');
});

await c.check('the record keeps it as true only, through a save and a load', () => {
  const stored = (noEnd: unknown) => {
    const a = record();
    return readBuildRecord(JSON.parse(JSON.stringify({ ...a, end: { ...a.end, noEnd } })));
  };
  const noEndOf = (a: BuildRecord | null) => (a?.end?.kind === 'built' && 'noEnd' in a.end ? a.end.noEnd : undefined);
  assert.strictEqual(noEndOf(stored(true)), true);
  for (const x of [false, 'true', 1, null, {}, [], undefined])
    assert.strictEqual(noEndOf(stored(x)), undefined, String(x));
  assert.strictEqual(noEndOf(readBuildRecord(JSON.parse(JSON.stringify(record({ noEnd: true }))))), true);
});

c.done();
console.log('NO END BLOCK OK');
