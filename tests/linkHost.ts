// The host refuses to make or get a repo for a project on Windows, or to pull into one, with no window. The page is told it is on Linux there
// until it knows better, so the host can't leave this to it. On Linux and a Mac the same operations still run.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { linkHandlers } from '../src/host/handlers/repoLink.ts';
import { HostError } from '../src/shared/hostError.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-link-host-')));
const dir = path.join(work, 'acme');
const windows = linkHandlers('win32');
const calls: Record<keyof typeof windows, () => unknown> = {
  gitInit: () => windows.gitInit({ path: dir, make: true }),
  ghRepoClone: () => windows.ghRepoClone({ owner: 'ada', name: 'acme', account: 'ada', path: dir }),
  ghRepoUse: () => windows.ghRepoUse({ owner: 'ada', name: 'acme', account: 'ada', path: dir }),
  gitPull: () => windows.gitPull?.({ root: dir }),
  gitTakeTheirs: () => windows.gitTakeTheirs?.({ root: dir }),
  ghRepoCreate: () => windows.ghRepoCreate({ path: dir, account: 'ada', name: 'acme', private: true }),
};
for (const [op, call] of Object.entries(calls))
  await assert.rejects(
    async () => call(),
    (e: unknown) =>
      e instanceof HostError &&
      e.code === 'refused' &&
      e.message === 'Linking a project to a repo doesn’t work on Windows yet. It’s planned for a later beta.',
    `${op} is refused on Windows`,
  );
assert(!fs.existsSync(dir), 'and no folder is made');

for (const platform of ['linux', 'darwin'] as const) {
  const at = path.join(work, platform);
  const here = linkHandlers(platform);
  assert(!here.gitPull && !here.gitTakeTheirs, `${platform} pulls as it did`);
  await here.gitInit({ path: at, make: true });
  assert(fs.existsSync(path.join(at, '.git')), `${platform} makes the repo`);
}
fs.rmSync(work, { recursive: true, force: true });
console.log('LINK HOST OK');
