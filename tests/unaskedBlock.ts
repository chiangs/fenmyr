// A process build that put back parts of its flow no changed card asked for says so: its block draws "I put back 2 parts no
// changed card asked for: the message New expense to approve, the case Team lunch", marked done, after the files and before
// how the preview ran, and Myra's one line for the block says it too. A flow that couldn't be put back says why, and
// once the person has kept the build's version the line says that. The block offers Keep the build's version only for the
// open prototype's newest build, while it isn't undone, kept or unread. A record keeps the note and drops what isn't one.
// In Node: the block is the pieces the chat draws from a record, as tests/putBackWords.ts reads it.
import './support/nodePage.ts';
import assert from 'node:assert';
import { type BuildRecord, buildLine, readBuildRecord } from '../src/shared/build.ts';
import { type UnaskedNote, unaskedWords } from '../src/shared/unasked.ts';
import { appState, session } from '../src/web/core/state.ts';
import { buildPieces } from '../src/web/proto/buildBlock.ts';
import { checks } from './support/checks.ts';

const c = checks();
const T = Date.UTC(2026, 11, 11, 9, 30);
const SNAPSHOT = 'a'.repeat(40);
const KEPT = 'b'.repeat(40);
const FLOW = { kind: 'text', path: 'src/flow.json', added: 4, removed: 2 } as const;
const PARTS = [
  { part: 'messages', id: 'msg-new', words: 'the message New expense to approve' },
  { part: 'cases', id: 'lunch', words: 'the case Team lunch' },
];
const back = (more: Partial<Extract<UnaskedNote, { kind: 'back' }>> = {}): UnaskedNote => ({
  kind: 'back',
  parts: PARTS,
  commit: KEPT,
  files: [{ ...FLOW, added: 9, removed: 5 }],
  ...more,
});
const end = (unasked: UnaskedNote | undefined) => ({
  kind: 'built' as const,
  at: T + 30_000,
  files: [FLOW],
  outside: [],
  ...(unasked ? { unasked } : {}),
  from: [],
  check: { kind: 'ran' as const, count: 0, errors: [] },
});
const record = (unasked: UnaskedNote | undefined, more: Partial<BuildRecord> = {}): BuildRecord => ({
  kind: 'build',
  board: 'pb',
  build: 'b1',
  request: 'Change the flow.',
  cards: 3,
  start: { at: T, snapshot: SNAPSHOT },
  end: end(unasked),
  ...more,
});
const block = (a: BuildRecord) => {
  const box = buildPieces(a).find(p => 'slot' in p && p.slot === 'summary');
  assert(box && 'lines' in box, 'the build has a block');
  return { lines: [...box.lines], marks: [...('marks' in box && box.marks ? box.marks : [])] };
};
const buttons = (a: BuildRecord) =>
  buildPieces(a).flatMap(p => ('slot' in p && p.slot === 'other' && 'button' in p ? [p.button.label] : []));
const SAID = 'I put back 2 parts no changed card asked for: the message New expense to approve, the case Team lunch';

// a prototype open on the board, in a project with a repo, whose chat holds these builds, oldest first, and whose
// `proto.build` is the one it names
function open(chat: BuildRecord[], more: { build?: string; repo?: boolean } = {}) {
  appState.projects = [{ id: 'p1', name: 'Acme', ...(more.repo === false ? {} : { repo: { path: '/repo' } }) }];
  appState.folders = [{ id: 'f1', name: 'Flows', project: 'p1' }];
  session.board = {
    id: 'pb',
    name: 'Flow',
    cards: [],
    wires: [],
    tray: [],
    folder: 'f1',
    chat: chat.map(a => ({ who: 'myra', text: '', t: T, acts: [a] })),
    kind: 'prototype',
    proto: { dir: 'prototypes/leave', stack: 'react', kind: 'process', build: more.build ?? 'b1' },
  };
}

await c.check('it says what it put back, after the files and before how the preview ran', () => {
  const seen = block(record(back()));
  assert.deepStrictEqual(seen.lines, ['Read 3 cards', 'src/flow.json +4 −2', SAID, 'Preview runs · no errors']);
  assert.deepStrictEqual(seen.marks, ['done', 'done', 'done', 'done']);
  assert.strictEqual(unaskedWords(back()), SAID);
});

await c.check('one part reads as one, and ten are named at most', () => {
  const one = unaskedWords(back({ parts: [PARTS[0] ?? { part: '', id: '', words: '' }] }));
  assert.strictEqual(one, 'I put back 1 part no changed card asked for: the message New expense to approve');
  const twelve = Array.from({ length: 12 }, (_, i) => ({ part: 'cases', id: `c${i}`, words: `the case ${i}` }));
  const many = unaskedWords(back({ parts: twelve }));
  assert(many.startsWith('I put back 12 parts no changed card asked for: the case 0, the case 1'));
  assert(many.endsWith('the case 9, and 2 more'));
});

await c.check('a flow that could not be put back says why, and a kept build says so', () => {
  const unread: UnaskedNote = { kind: 'unread', parts: PARTS };
  assert.strictEqual(
    unaskedWords(unread),
    'I found 2 parts no changed card asked for, but putting them back would leave a flow that doesn’t read, so I left the build as it is: the message New expense to approve, the case Team lunch',
  );
  assert.strictEqual(
    unaskedWords(back({ kept: true })),
    'I kept the build’s version of 2 parts no changed card asked for: the message New expense to approve, the case Team lunch',
  );
});

await c.check('a build that put nothing back reads as it did', () => {
  const seen = block(record(undefined));
  assert.deepStrictEqual(seen.lines, ['Read 3 cards', 'src/flow.json +4 −2', 'Preview runs · no errors']);
});

await c.check('Myra’s line for the block says it after the files and before how the preview ran', () => {
  assert.strictEqual(
    buildLine(record(back()), null),
    `Built in 30 s: src/flow.json +4 −2. ${SAID}. Preview runs · no errors`,
  );
});

await c.check('the record keeps the note, and drops what is not one or has a bad part', () => {
  const stored = (unasked: unknown) => {
    const a = record(undefined);
    return readBuildRecord({ ...a, end: { ...a.end, unasked } });
  };
  const noteOf = (a: BuildRecord | null) => (a?.end?.kind === 'built' ? a.end.unasked : undefined);
  assert.deepStrictEqual(noteOf(stored(back({ kept: true }))), back({ kept: true }));
  assert.deepStrictEqual(noteOf(stored({ kind: 'unread', parts: PARTS })), { kind: 'unread', parts: PARTS });
  assert.deepStrictEqual(
    noteOf(stored({ ...back(), parts: [...PARTS, { part: 4 }, 'x'], files: [FLOW, { path: '../x' }, 3] })),
    back({ files: [FLOW] }),
    'a bad part or file drops alone',
  );
  assert.strictEqual(noteOf(stored({ ...back(), commit: 'HEAD' })), undefined, 'a commit that is not one');
  assert.strictEqual(noteOf(stored({ ...back(), parts: [] })), undefined, 'a note with no parts');
  assert.strictEqual(noteOf(stored({ kind: 'maybe', parts: PARTS })), undefined, 'a kind it does not know');
});

await c.check('Keep the build’s version shows for the newest build only, until it is kept or undone', () => {
  const KEEP = 'Keep the build’s version';
  const shown = (a: BuildRecord, more: { build?: string; repo?: boolean } = {}, later: BuildRecord[] = []) => {
    open([a, ...later], more);
    return buttons(a);
  };
  assert.deepStrictEqual(shown(record(back())), [KEEP]);
  assert.deepStrictEqual(shown(record(back({ kept: true }))), [], 'not once kept');
  assert.deepStrictEqual(shown(record({ kind: 'unread', parts: PARTS })), [], 'nothing was put back to keep');
  assert.deepStrictEqual(shown(record(undefined)), [], 'a build that put nothing back');
  assert.deepStrictEqual(shown(record(back(), { undone: true })), [], 'not once undone');
  assert.deepStrictEqual(
    shown(record(back()), { build: 'b2' }, [record(undefined, { build: 'b2' })]),
    [],
    'not for an older build',
  );
  assert.deepStrictEqual(shown(record(back()), { repo: false }), [], 'not where the project has no repo');
});

await c.check(
  'it shows when the build changed nothing once its parts were put back, which leaves the build before it',
  () => {
    const nothing = record(back(), { end: { ...end(back()), files: [] } });
    open([record(undefined, { build: 'b0' }), nothing], { build: 'b0' });
    assert.deepStrictEqual(buttons(nothing), ['Keep the build’s version']);
  },
);

c.done();
console.log('UNASKED BLOCK OK');
