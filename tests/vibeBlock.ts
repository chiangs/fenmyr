// A vibe build's block says so. From records as the chat keeps them: the block of a record with `vibe` has "Vibe build ·
// design set aside" as its second line, straight after the line that says what was read and marked done, before the lines
// of what was left out, and the lines after it keep their marks; the block of a record without it has no such line, and
// a record from before reads as it did. In Node: the block is the pieces the chat draws from a record, and that the chat
// draws a block's lines and marks as they are is every build test that reads one, such as tests/buildCheckCounts.ts.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { ChatAction } from '../src/shared/chat.ts';
import type { ContextUse } from '../src/shared/contextFit.ts';
import { VIBE_LINE } from '../src/shared/vibe.ts';
import { buildPieces } from '../src/web/proto/buildBlock.ts';
import { checks } from './support/checks.ts';

const c = checks();
const T = Date.UTC(2026, 11, 4, 9, 30);
const SNAPSHOT = 'a'.repeat(40);
// the parts of a vibe build, which has its rules and no design; two cards were left out to fit, so a block with the vibe
// line has a line after it that is marked
const use: ContextUse = {
  window: 1_000_000,
  parts: [
    { kind: 'request', tokens: 300 },
    { kind: 'cards', tokens: 19_000, count: 12 },
    { kind: 'myra', tokens: 400 },
  ],
  left: ['n3', 'n4'],
  pictures: [],
  shortened: [],
  unseen: [],
  sketched: [],
  tooBig: [],
};
type BuildAct = Extract<ChatAction, { kind: 'build' }>;
const record = (build: string, more: Partial<BuildAct>): BuildAct => ({
  kind: 'build',
  board: 'pb',
  build,
  request: 'Make a weather app.',
  cards: 4,
  start: { at: T, snapshot: SNAPSHOT, use },
  end: {
    kind: 'built',
    at: T + 50_000,
    files: [{ kind: 'text', path: 'src/App.tsx', added: 3, removed: 1 }],
    outside: [],
    from: [],
    check: { kind: 'ran', count: 0, errors: [] },
  },
  ...more,
});
// a record from before builds kept what they were sent, which only knows how many cards it read
const old = (build: string, more: Partial<BuildAct>): BuildAct => ({
  ...record(build, more),
  start: { at: T, snapshot: SNAPSHOT },
});
// the block's lines and the mark of each, as the chat draws them
function block(a: BuildAct) {
  const box = buildPieces(a).find(p => 'slot' in p && p.slot === 'summary');
  assert(box && 'lines' in box, `the ${a.build} build has a block`);
  return { lines: [...box.lines], marks: [...('marks' in box && box.marks ? box.marks : [])] };
}
const vibe = { vibe: { reading: 'Mood: quiet' } };

await c.check('the vibe line is the second line, marked done, and the lines after it keep their marks', () => {
  const seen = block(record('vibe', vibe));
  assert.deepStrictEqual(seen.lines, [
    'Read 12 cards and myra.md · about 2% of the context',
    VIBE_LINE,
    '2 cards were left out to fit',
    'src/App.tsx +3 −1',
    'Preview runs · no errors',
  ]);
  assert.deepStrictEqual(seen.marks, ['done', 'done', 'bad', 'done', 'done']);
  assert.strictEqual(VIBE_LINE, 'Vibe build · design set aside');
});

await c.check('a build that is not a vibe has no such line, and its marks are as they were', () => {
  const seen = block(record('plain', {}));
  assert(!seen.lines.includes(VIBE_LINE));
  assert.deepStrictEqual(seen.marks, ['done', 'bad', 'done', 'done']);
});

await c.check('a vibe build whose record has no use still says so after its first line, marked done', () => {
  const seen = block(old('vibe-old', vibe));
  assert.deepStrictEqual(seen.lines.slice(0, 2), ['Read 4 cards', VIBE_LINE]);
  assert.deepStrictEqual(seen.marks.slice(0, 2), ['done', 'done']);
});

await c.check('a record from before that is not a vibe reads as it did', () => {
  const seen = block(old('plain-old', {}));
  assert.deepStrictEqual(seen.lines.slice(0, 1), ['Read 4 cards']);
  assert(!seen.lines.includes(VIBE_LINE));
});

c.done();
console.log('VIBE BLOCK OK');
