// A process build that put files back says so: "I kept to the flow and put back 2 other files: src/App.tsx,
// src/engine/run.ts", naming ten at most. Its block draws that line, marked done, after the files it kept and before what
// it changed outside the prototype, Myra's one line for the block in her snapshot of the chat says it after the files and
// before how the preview ran, and a record keeps the files and drops what isn't a path inside the folder. A build that put
// nothing back, such as every screens build and every record from before, reads as it did. In Node: the block is the pieces
// the chat draws from a record, as tests/vibeBlock.ts reads it.
import './support/nodePage.ts';
import assert from 'node:assert';
import { type BuildRecord, buildLine, putBackWords, readBuildRecord } from '../src/shared/build.ts';
import { buildPieces } from '../src/web/proto/buildBlock.ts';
import { checks } from './support/checks.ts';

const c = checks();
const T = Date.UTC(2026, 11, 11, 9, 30);
const SNAPSHOT = 'a'.repeat(40);
const FLOW = { kind: 'text', path: 'src/flow.json', added: 4, removed: 2 } as const;
const record = (end: Partial<Extract<NonNullable<BuildRecord['end']>, { kind: 'built' }>>): BuildRecord => ({
  kind: 'build',
  board: 'pb',
  build: 'b1',
  request: 'Change the flow.',
  cards: 3,
  start: { at: T, snapshot: SNAPSHOT },
  end: { kind: 'built', at: T + 30_000, files: [FLOW], outside: [], from: [], ...end },
});
const block = (a: BuildRecord) => {
  const box = buildPieces(a).find(p => 'slot' in p && p.slot === 'summary');
  assert(box && 'lines' in box, 'the build has a block');
  return { lines: [...box.lines], marks: [...('marks' in box && box.marks ? box.marks : [])] };
};
const PUT = ['src/App.tsx', 'src/engine/run.ts'];

await c.check('it names the files, one or many, and ten at most', () => {
  assert.strictEqual(
    putBackWords(PUT),
    'I kept to the flow and put back 2 other files: src/App.tsx, src/engine/run.ts',
  );
  assert.strictEqual(putBackWords(['src/App.tsx']), 'I kept to the flow and put back 1 other file: src/App.tsx');
  const twelve = Array.from({ length: 12 }, (_, i) => `src/f${i}.ts`);
  assert.strictEqual(
    putBackWords(twelve),
    `I kept to the flow and put back 12 other files: ${twelve.slice(0, 10).join(', ')}, and 2 more`,
  );
});

await c.check('Myra’s line says it after the files and before the preview', () => {
  const put = putBackWords(PUT);
  assert.strictEqual(
    buildLine(record({ putBack: PUT, check: { kind: 'ran', count: 0, errors: [] } }), null),
    `Built in 30 s: src/flow.json +4 −2. ${put}. Preview runs · no errors`,
  );
  assert.strictEqual(
    buildLine(record({}), null),
    'Built in 30 s: src/flow.json +4 −2',
    'a build with none reads as it did',
  );
});

await c.check('the block draws it after the files, marked done, and before what changed outside', () => {
  const seen = block(record({ putBack: PUT, outside: ['README.md'] }));
  assert.deepStrictEqual(seen.lines, [
    'Read 3 cards',
    'src/flow.json +4 −2',
    putBackWords(PUT),
    'Also changed outside this prototype: README.md. Undo this build won’t put that back.',
  ]);
  assert.deepStrictEqual(seen.marks.slice(0, 4), ['done', 'done', 'done', 'bad']);
});

await c.check('a block of a build that put nothing back has no such line', () => {
  assert(!block(record({})).lines.some(l => l.startsWith('I kept to the flow')));
  assert(!block(record({ putBack: [] })).lines.some(l => l.startsWith('I kept to the flow')));
});

await c.check('a record keeps the files it put back, and only those that are paths inside the folder', () => {
  const stored = (putBack: unknown[]) => ({ ...record({}), end: { ...record({}).end, putBack } });
  const kept = readBuildRecord(stored([...PUT, '/etc/passwd', '../out.ts', 3]));
  assert(kept?.end?.kind === 'built');
  assert.deepStrictEqual(kept.end.putBack, PUT);
  const none = readBuildRecord(stored([]));
  assert(none?.end?.kind === 'built' && !('putBack' in none.end), 'none is no field, as with a record from before');
});

c.done();
console.log('PUT BACK WORDS OK');
