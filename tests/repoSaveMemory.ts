// What a linked project's board costs the host to save (#518). A repo board's file is several times the size of its
// board, one field to a line, so it is written in pieces, never whole in memory, and is the same bytes as when it was
// written whole. A board Fenmyr has just written is listed from what it wrote, not read back. A board moved to its home
// isn't changed by the move, so it keeps its time, and the board that opens when none was open is still the newest one.
// The host's own files, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mock } from 'node:test';
import { boardCopy, copyText } from '../src/shared/boardCopy.ts';
import { bigBoard, everyOfflineCard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-savecost-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
const storage = await import('../src/host/storage.ts');
const { default: P } = await import('../src/host/paths.ts');

const repo = path.join(work, 'repo');
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });
const library = () =>
  storage.saveFolders({
    projects: [{ id: 'p', name: 'P', repo: { path: repo } }],
    folders: [{ id: 'f', name: 'F', project: 'p' }],
    order: {},
  });
const inRepo = (id: string) => path.join(repo, 'fenmyr', 'boards', `${id}.json`);

// the file as it was written whole before: every object's keys with id first and the rest by name, at every depth
const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const byName = (_: string, v: unknown) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  return isPlain(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a === 'id' ? -1 : b === 'id' ? 1 : a < b ? -1 : 1)))
    : v;
};
const whole = (copy: Record<string, unknown>) => `${JSON.stringify(copy, byName, 2)}\n`;

// the board files read while `run` runs
function reads(run: () => void) {
  const spy = mock.method(fs, 'readFileSync');
  try {
    run();
    return spy.mock.calls.flatMap(call => {
      const [file] = call.arguments;
      return typeof file === 'string' && file.endsWith('.json') ? [path.basename(file)] : [];
    });
  } finally {
    spy.mock.restore();
  }
}

const c = checks();

await c.check('a repo board’s file is the same bytes as when it was written whole', () => {
  const odd = {
    z: 1,
    id: 'odd',
    10: 'ten',
    2: 'two',
    lost: Number.NaN,
    list: [Number.POSITIVE_INFINITY, undefined, null, [], {}, [[1, { b: 2, a: [3] }]]],
    gone: undefined,
    none: [],
    empty: {},
    words: 'a\nb "c"',
    cards: [undefined, { y: 1, x: 2, id: 'c' }],
  };
  for (const copy of [boardCopy(bigBoard(60, 3, 4)), boardCopy(everyOfflineCard()), odd, {}, { gone: undefined }])
    assert.strictEqual(copyText(copy), whole(copy));
  library();
  const board = { ...bigBoard(60, 3, 4), id: 'big', folder: 'f' };
  storage.save(board);
  assert.strictEqual(fs.readFileSync(inRepo('big'), 'utf8'), whole(boardCopy(board)));
});

await c.check('a board just saved is listed without reading its file back, in a repo or in Fenmyr’s folder', () => {
  library();
  const there = { ...bigBoard(60, 3, 4), id: 'there', name: 'There', folder: 'f', vaultAccess: [] },
    here = { ...bigBoard(60, 3, 4), id: 'here', name: 'Here', folder: null };
  storage.save(there);
  storage.save(here);
  storage.list();
  storage.save({ ...there, name: 'There again' });
  storage.save({ ...here, name: 'Here again' });
  assert.deepStrictEqual(
    reads(() => storage.list()).filter(f => f === 'there.json' || f === 'here.json'),
    [],
  );
  const ours = () =>
    storage
      .list()
      .filter(b => b.id === 'there' || b.id === 'here')
      .map(b => ({ ...b, updated: 0 }))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
  const listed = ours();
  // as it is when read: a new time on each file makes the list read them again
  for (const f of [inRepo('there'), path.join(P.boardsDir, 'here.json')])
    fs.utimesSync(f, new Date(1e12), new Date(1e12));
  assert.deepStrictEqual(ours(), listed);
  assert.deepStrictEqual(
    listed.map(b => b.name),
    ['Here again', 'There again'],
  );
});

await c.check('a board moved to its home keeps its time, so the newest board is still the one that opens', () => {
  const old = new Date(Date.now() - 3 * 86400 * 1000),
    file = path.join(P.boardsDir, 'moved.json');
  fs.writeFileSync(file, JSON.stringify({ ...bigBoard(20, 2, 2), id: 'moved', name: 'Moved', folder: 'later' }));
  fs.utimesSync(file, old, old);
  storage.save({ id: 'fresh', name: 'Fresh', folder: null, cards: [], wires: [] });
  storage.saveFolders({
    projects: [{ id: 'p', name: 'P', repo: { path: repo } }],
    folders: [
      { id: 'f', name: 'F', project: 'p' },
      { id: 'later', name: 'Later', project: 'p' },
    ],
    order: {},
  });
  assert.ok(fs.existsSync(inRepo('moved')), 'it moved to the repo');
  assert.strictEqual(Math.round(fs.statSync(inRepo('moved')).mtimeMs), old.getTime());
  assert.strictEqual(storage.list()[0]?.id, 'fresh');
});

c.done();
fs.rmSync(work, { recursive: true, force: true });
