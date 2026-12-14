// While a build writes in a repo, every op that changes files there is refused by the host itself, not by the handler
// that remembered to ask: a new prototype and a rename fail with a message, a commit answers busy, and the same folder
// reached through a symlink is the same repo. Once the build ends, the op works again.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { alive, buildStandIn } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';

const { work, repo } = freshRepo('fenmyr-build-lock-');
const link = path.join(work, 'acme-link');
fs.symlinkSync(repo, link);

const l = await launch({ claude: true });
const { page } = l;
const standIn = buildStandIn(l);

const until = async (what: string, check: () => boolean | Promise<boolean>) => {
  for (const end = Date.now() + 15000; Date.now() < end; await pause(50)) if (await check()) return;
  assert.fail(`never happened: ${what}`);
};
// what a call answers, or the message it failed with
const asks = (root: string, dir: string) => ({
  create: () =>
    page.evaluate(
      root =>
        window.Fenmyr.protoCreate({ root, name: 'Second', stack: 'react' }).then(
          () => 'worked',
          (e: unknown) => (e instanceof Error ? e.message : String(e)),
        ),
      root,
    ),
  rename: () =>
    page.evaluate(
      ({ root, dir }) =>
        window.Fenmyr.protoRename({ root, dir, name: 'Renamed' }).then(
          r => r,
          (e: unknown) => (e instanceof Error ? e.message : String(e)),
        ),
      { root, dir },
    ),
  remove: () => page.evaluate(({ root, dir }) => window.Fenmyr.protoRemove({ root, dir }), { root, dir }),
  commit: () =>
    page.evaluate(
      ({ root, dir }) => window.Fenmyr.gitCommit({ root, scope: { kind: 'prototype', dir }, message: 'Save' }),
      { root, dir },
    ),
  build: () =>
    page.evaluate(
      ({ root, dir }) =>
        window.Fenmyr.protoBuild({
          root,
          dir,
          stack: 'react',
          request: 'Again',
          purpose: '',
          device: '',
          cards: [],
          guides: { rules: { text: '', ignoreRepo: false }, design: { text: '', ignoreRepo: false } },
          vibe: false,
          errors: '',
          pictures: [],
          unseen: [],
          tooBig: [],
          over: [],
          build: '',
          board: '',
        }),
      { root, dir },
    ),
});

const REFUSED = 'A build is changing files in this folder. Try again when it ends.';
try {
  const dir = await page.evaluate(
    async repo => (await window.Fenmyr.protoCreate({ root: repo, name: 'Checkout', stack: 'react' })).dir,
    repo,
  );
  const there = asks(repo, dir),
    through = asks(link, dir);
  standIn.next({ files: { 'src/Total.tsx': 'total\n' }, hold: true });
  const started = await there.build();
  assert(started.kind === 'started', 'a build starts');
  await until('the build has written its file', () => standIn.wrote() === 1);

  assert.equal(await there.create(), REFUSED, 'a new prototype is refused while the build writes');
  assert.equal(await there.rename(), REFUSED, 'a rename is refused while the build writes');
  assert(fs.existsSync(path.join(repo, dir)), 'and the folder is where it was');
  assert.deepStrictEqual(await there.remove(), { kind: 'busy' }, 'deleting its code is refused too');
  assert(fs.existsSync(path.join(repo, dir)), 'and the folder is still there');
  assert.deepStrictEqual(await there.commit(), { kind: 'busy' }, 'a commit still answers busy');
  assert.deepStrictEqual(await asks(link, dir).commit(), { kind: 'busy' }, 'the symlink is the same repo for a commit');
  assert.equal(await through.rename(), REFUSED, 'and for a rename');
  assert.deepStrictEqual(await through.build(), { kind: 'busy' }, 'and so is a second build, started through it');

  standIn.release();
  await until('the build ends', async () => !alive(standIn.pid('build')));
  // the repo is free before the last event goes, so the first call after the process ends can still be early
  let renamed = await there.rename();
  for (const end = Date.now() + 15000; renamed === REFUSED && Date.now() < end; ) {
    await pause(50);
    renamed = await there.rename();
  }
  assert(typeof renamed === 'object' && renamed.dir.startsWith('prototypes/'), 'after the build, a rename works');
  assert(fs.existsSync(path.join(repo, renamed.dir)), 'and moved the folder');
} finally {
  const pid = standIn.pid('build');
  if (pid && alive(pid)) process.kill(pid);
  await l.close();
}
fs.rmSync(work, { recursive: true, force: true });
console.log('BUILD LOCK OK');
