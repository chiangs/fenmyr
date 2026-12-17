// A linked project's boards live in its repo (#518): one saved in Fenmyr's folder before moves there at start and is
// only there, a save reaches it, and a delete takes it out, through the host's own calls. What the repo holds, and every
// way a board moves, is in tests/boardHomeStore.ts.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-h-')),
  repo = path.join(data, 'repo');
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
fs.mkdirSync(path.join(data, 'fenmyr'), { recursive: true });
fs.writeFileSync(
  path.join(data, 'fenmyr', 'folders.json'),
  JSON.stringify({
    projects: [{ id: 'p', name: 'P', repo: { path: repo } }],
    folders: [{ id: 'f', name: 'F', project: 'p' }],
    order: {},
  }),
);
const note = { id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 120, body: 'First' };
const l = await launch({
  data,
  boards: [
    { id: 'kept', name: 'Kept', folder: 'f', cards: [note] },
    { id: 'other', name: 'Other', cards: [{ ...note, id: 'o' }] },
  ],
  open: 'other',
});
const { page } = l;
const copy = (id: string) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(repo, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
  } catch {
    return null;
  }
};
const c = checks();

await c.check('at start, the project’s board is in the repo, and only there', async () => {
  await eventually(() => copy('kept')?.name, 'Kept', { label: 'the board is there' });
  assert.ok(!fs.existsSync(path.join(data, 'fenmyr', 'boards', 'kept.json')), 'and not in Fenmyr’s folder');
  assert.strictEqual(copy('other'), null);
});
await c.check('a save reaches the board in the repo', async () => {
  await page.evaluate(async () => {
    await window.__fenmyr.openBoard('kept');
    await window.__fenmyr.changeBoard('kept', b => {
      b.name = 'Kept, renamed';
      return true;
    });
  });
  await eventually(() => copy('kept')?.name, 'Kept, renamed', { label: 'the file follows' });
});
await c.check('deleting the board takes it out of the repo, as deleted', async () => {
  await page.evaluate(async () => {
    await window.__fenmyr.openBoard('other');
    await Fenmyr.remove('kept');
  });
  await eventually(() => copy('kept'), null, { label: 'the file leaves' });
  const file = JSON.parse(fs.readFileSync(path.join(repo, 'fenmyr', 'project.json'), 'utf8'));
  assert.deepStrictEqual(file.gone, { kept: 'deleted' });
});
await l.close();
c.done();
fs.rmSync(data, { recursive: true, force: true });
