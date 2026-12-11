// A process build that didn't make some of the changes it was sent to put on the board says so: its block draws "I didn't make
// 1 of the changes you tried: Skip Manager approves", marked as a problem, after the files and before how the preview ran,
// and Myra's one line for the block says it too. The block offers Try again for the open prototype's newest build, while it
// isn't undone, and the press asks for just those changes again. A record keeps the ones it didn't make, and drops what
// isn't a change. In Node: the block is the pieces the chat draws from a record, as tests/unaskedBlock.ts reads it.
import './support/nodePage.ts';
import assert from 'node:assert';
import { type BuildRecord, buildLine, readBuildRecord } from '../src/shared/build.ts';
import { missedWords, type TriedChange } from '../src/shared/triedChanges.ts';
import { appState, session } from '../src/web/core/state.ts';
import { buildPieces } from '../src/web/proto/buildBlock.ts';
import { type Prototype, whenTriesSent } from '../src/web/proto/triesAsk.ts';
import { checks } from './support/checks.ts';

const c = checks();
const T = Date.UTC(2026, 11, 11, 9, 30);
const FLOW = { kind: 'text', path: 'src/flow.json', added: 4, removed: 2 } as const;
const change = (what: string): TriedChange => ({
  try: { kind: 'skip', step: 'approve' },
  what,
  was: 'Was done by Priya',
  cards: ['approve'],
  withRule: false,
});
const SKIP = change('Skip Manager approves');
const SAID = 'I didn’t make 1 of the changes you tried: Skip Manager approves';
const record = (missed: TriedChange[] | undefined, more: Partial<BuildRecord> = {}): BuildRecord => ({
  kind: 'build',
  board: 'pb',
  build: 'b1',
  request: 'Put these on the board.',
  cards: 3,
  start: { at: T, snapshot: 'a'.repeat(40) },
  end: {
    kind: 'built',
    at: T + 30_000,
    files: [FLOW],
    outside: [],
    ...(missed ? { missed } : {}),
    from: [],
    check: { kind: 'ran', count: 0, errors: [] },
  },
  ...more,
});
const block = (a: BuildRecord) => {
  const box = buildPieces(a).find(p => 'slot' in p && p.slot === 'summary');
  assert(box && 'lines' in box, 'the build has a block');
  return { lines: [...box.lines], marks: [...('marks' in box && box.marks ? box.marks : [])] };
};
const buttons = (a: BuildRecord) =>
  buildPieces(a).flatMap(p => ('slot' in p && p.slot === 'other' && 'button' in p ? [p.button] : []));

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
    proto: { dir: 'prototypes/expense', stack: 'react', kind: 'process', build: more.build ?? 'b1' },
  };
}

await c.check(
  'it says how many it didn’t make, after the files and before how the preview ran, marked as a problem',
  () => {
    const seen = block(record([SKIP]));
    assert.deepStrictEqual(seen.lines, ['Read 3 cards', 'src/flow.json +4 −2', SAID, 'Preview runs · no errors']);
    assert.deepStrictEqual(seen.marks, ['done', 'done', 'bad', 'done']);
    assert.strictEqual(missedWords([SKIP]), SAID);
    const two = block(record([SKIP, change('Over £5,000 goes to Finance')]));
    assert.strictEqual(
      two.lines[2],
      'I didn’t make 2 of the changes you tried: Skip Manager approves, Over £5,000 goes to Finance',
    );
  },
);

await c.check('a build that made them all reads as it did', () => {
  assert.deepStrictEqual(block(record(undefined)).lines, [
    'Read 3 cards',
    'src/flow.json +4 −2',
    'Preview runs · no errors',
  ]);
});

await c.check('Myra’s line for the block says it after the files and before how the preview ran', () => {
  assert.strictEqual(
    buildLine(record([SKIP]), null),
    `Built in 30 s: src/flow.json +4 −2. ${SAID}. Preview runs · no errors`,
  );
});

await c.check('the record keeps the changes it didn’t make, and drops what isn’t one', () => {
  const stored = (missed: unknown) => {
    const a = record(undefined);
    return readBuildRecord({ ...a, end: { ...a.end, missed } });
  };
  const missedOf = (a: BuildRecord | null) => (a?.end?.kind === 'built' ? a.end.missed : undefined);
  assert.deepStrictEqual(missedOf(stored([SKIP])), [SKIP]);
  assert.deepStrictEqual(missedOf(stored([SKIP, { what: 4 }, 'x', null])), [SKIP], 'a bad one drops alone');
  for (const x of [[], 'x', {}, null, [{ what: 1 }]])
    assert.strictEqual(missedOf(stored(x)), undefined, JSON.stringify(x));
});

await c.check(
  'Try again shows for the newest build only, while it isn’t undone, and asks for just the changes it missed',
  () => {
    const asked: { board: string; tries: readonly TriedChange[] }[] = [];
    whenTriesSent((b: Prototype, tries) => asked.push({ board: b.id, tries }));
    const shown = (a: BuildRecord, more: { build?: string; repo?: boolean } = {}, later: BuildRecord[] = []) => {
      open([a, ...later], more);
      return buttons(a).map(b => b.label);
    };
    assert.deepStrictEqual(shown(record([SKIP])), ['Try again']);
    assert.deepStrictEqual(shown(record(undefined)), [], 'a build that made them all');
    assert.deepStrictEqual(shown(record([SKIP], { undone: true })), [], 'not once undone');
    assert.deepStrictEqual(
      shown(record([SKIP]), { build: 'b2' }, [record(undefined, { build: 'b2' })]),
      [],
      'not for an older build',
    );
    assert.deepStrictEqual(shown(record([SKIP]), { repo: false }), [], 'not where the project has no repo');
    open([record([SKIP])]);
    const [again] = buttons(record([SKIP]));
    assert(again, 'the button is there');
    assert.deepStrictEqual(asked, [], 'nothing is asked before it is pressed');
    void again.run();
    assert.deepStrictEqual(asked, [{ board: 'pb', tries: [SKIP] }]);
  },
);

c.done();
console.log('TRIED BLOCK OK');
