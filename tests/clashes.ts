// The clashes a board keeps from reading in (#518): read from disk with anything odd left out, kept one to a place with
// the newest winning, and never in the board's copy in the repo, so they don't travel to the other computer. Plain Node.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardCopy } from '../src/shared/boardCopy.ts';
import { factsOf } from '../src/shared/boardEdits.ts';
import { keepClashes, readClashes } from '../src/shared/clashes.ts';
import { parseBoard } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';

const c = checks();

const text = (now: string) => ({
  kind: 'field' as const,
  at: ['card', 'n1', 'text'],
  take: [{ path: ['card', 'n1', 'text'], was: 'mine', now }],
});

await c.check('a clash read from disk keeps what it needs, and anything else is left out', () => {
  assert.deepStrictEqual(readClashes([{ ...text('theirs'), when: 5 }, { kind: 'odd', at: [] }, { kind: 'field' }, 7]), [
    { ...text('theirs'), when: 5 },
  ]);
  assert.deepStrictEqual(
    readClashes([{ kind: 'removedThere', at: [], take: [{ path: 'x' }] }]),
    [{ kind: 'removedThere', at: [], take: [], when: 0 }],
    'an edit without a path is no edit',
  );
  assert.strictEqual(readClashes([]), undefined);
  assert.strictEqual(readClashes('no'), undefined);
});

await c.check('one clash to a place: a newer read replaces it, and other places stay', () => {
  const first = keepClashes(undefined, [text('one')], 1),
    other = { kind: 'field' as const, at: ['card', 'n2', 'x'], take: [] };
  assert.deepStrictEqual(keepClashes(first, [text('two'), other], 2), [
    { ...text('two'), when: 2 },
    { ...other, when: 2 },
  ]);
  assert.deepStrictEqual(keepClashes(first, [], 3), first, 'a read with no clash leaves them as they were');
});

await c.check('a board keeps its clashes, and its copy in the repo never holds them', () => {
  const board = parseBoard({
    id: 'b',
    name: 'B',
    cards: [],
    wires: [],
    tray: [],
    clashes: [{ ...text('t'), when: 1 }],
  });
  assert.deepStrictEqual(board?.clashes, [{ ...text('t'), when: 1 }]);
  const copy = boardCopy({ ...board });
  assert.ok(!('clashes' in copy), 'the copy leaves them out');
  assert.ok(![...factsOf(copy).keys()].some(k => k.includes('clashes')), 'and the merge never sees them');
});

await c.check('the board list counts what each board keeps, so Push can wait on boards that aren’t open', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-clashes-'));
  process.env.XDG_DATA_HOME = path.join(work, 'data');
  process.env.XDG_CONFIG_HOME = path.join(work, 'config');
  try {
    const storage = await import('../src/host/storage.ts'),
      { default: P } = await import('../src/host/paths.ts');
    fs.mkdirSync(P.boardsDir, { recursive: true });
    const made = { name: 'B', cards: [], wires: [], tray: [] };
    storage.save({
      id: 'two',
      ...made,
      clashes: [
        { ...text('a'), when: 1 },
        { kind: 'removedThere', at: [], take: [], when: 1 },
      ],
    });
    storage.save({ id: 'none', ...made });
    const counts = Object.fromEntries(storage.list().map(b => [b.id, b.clashes]));
    assert.deepStrictEqual(counts, { two: 2, none: undefined });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

c.done();
