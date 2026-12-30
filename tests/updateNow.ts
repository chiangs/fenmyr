// Update now on a clone install: with local changes, commits of its own or another branch, Stable and Beta refuse in
// plain words before the installer starts, and Every change keeps the checks it always had. When nothing stops it,
// the installer is started with the release as an argument, or with --update alone on Every change. The installer is
// a stand-in that writes down what it was given. One that stops early, as a failed build on a Mac does, puts what it
// said in place of "Updating…" with where its log is, and Update now can be pressed again; one that ends without
// closing the app says to reopen it. While it runs, the step it is on shows, without its picture or its asides, and
// a check for a new version leaves it alone, and the bar's own Update now starts no second installer.
// A Node.js that is installed but won't start is refused the same way, with the loader's line.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import type { UpdateChannel } from '../src/shared/updateChannel.ts';
import { everyOfflineCard } from './fixtures/boards.ts';
import { appCopy } from './support/appCopy.ts';
import { launch } from './support/launch.ts';
import { makeRepo } from './support/updateRepo.ts';

const r = makeRepo();
r.tag('v1.0.0', r.first);
const app = appCopy('1.0.0');
fs.writeFileSync(path.join(app.dir, 'install.json'), JSON.stringify({ repo: r.repo, commit: r.first }));
// stand-in programs go first on the app's PATH, so a case can put a broken `node` in front of the real one
const programs = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-bin-'));
const l = await launch({
  dir: app.dir,
  boards: [everyOfflineCard()],
  open: 'every',
  env: { PATH: `${programs}:${process.env.PATH}` },
});
const updateLog = path.join(l.data, 'fenmyr', 'update.log');

// the message Update now refuses with, or "started"
const press = (page: Page, channel: UpdateChannel) =>
  page.evaluate(
    c =>
      Fenmyr.updateNow(c).then(
        () => 'started',
        e => (e instanceof Error ? e.message : String(e)),
      ),
    channel,
  );
async function refused(why: string, channels: [UpdateChannel, RegExp][]) {
  for (const [channel, message] of channels) {
    assert.match(await press(l.page, channel), message, `${why}, on ${channel}`);
    assert.ok(!fs.existsSync(updateLog), `${why}, on ${channel}: the installer was never started`);
  }
}

// The installer is a stand-in that writes down what it was given. It goes in last: a commit made earlier would add it.
const args = path.join(r.repo, 'args.txt');
const standIn = () =>
  fs.writeFileSync(
    path.join(r.repo, 'install.sh'),
    '#!/bin/bash\nprintf "%s\\n" "$@" > args.tmp && mv args.tmp args.txt\n',
    {
      mode: 0o755,
    },
  );
function appears(file: string) {
  return new Promise<void>((done, fail) => {
    const signal = AbortSignal.timeout(30_000);
    const watcher = fs.watch(path.dirname(file), { signal }, () => {
      if (!fs.existsSync(file)) return;
      watcher.close();
      done();
    });
    signal.addEventListener('abort', () => fail(new Error(`${path.basename(file)} never appeared`)));
    if (fs.existsSync(file)) {
      watcher.close();
      done();
    }
  });
}
// a stand-in installer that runs these lines
const installer = (body: string) =>
  fs.writeFileSync(path.join(r.repo, 'install.sh'), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
// presses Update now in Settings → About and waits until it can be pressed again, with what it says under it then
async function pressInSettings() {
  await l.page.evaluate(() => document.getElementById('suGo')?.click());
  // the press saves the board before it disables the button, which the host answers late; without this the wait for the
  // button below ends at once and reads what the last update said
  await l.page.waitForFunction(() => {
    const b = document.getElementById('suGo');
    return b instanceof HTMLButtonElement && b.disabled;
  });
  await l.page.waitForFunction(() => {
    const b = document.getElementById('suGo');
    return b instanceof HTMLButtonElement && !b.disabled;
  });
  return l.page.evaluate(() => {
    const b = document.getElementById('suGo');
    return {
      sub: document.getElementById('suSub')?.textContent ?? '',
      label: b?.textContent ?? '',
      disabled: b instanceof HTMLButtonElement && b.disabled,
    };
  });
}
async function started(channel: UpdateChannel) {
  fs.rmSync(args, { force: true });
  assert.strictEqual(await press(l.page, channel), 'started', `Update now starts on ${channel}`);
  await appears(args);
  return fs.readFileSync(args, 'utf8').trim().split('\n');
}

try {
  await refused('with no newer release', [
    ['stable', /no newer release/],
    ['beta', /no newer release/],
  ]);

  fs.appendFileSync(path.join(r.repo, 'WHATSNEW.md'), '- mine\n');
  const changes = /has its own changes, so it wasn't updated/;
  await refused('with local changes', [
    ['stable', changes],
    ['beta', changes],
    ['main', changes],
  ]);
  r.git('checkout', '--', 'WHATSNEW.md');

  r.tag('v1.1.0', r.second);
  r.commit('- first\n- the new thing\n- mine\n');
  const commits = /has commits of its own, so it wasn't updated/;
  await refused('with a commit GitHub lacks', [
    ['stable', commits],
    ['beta', commits],
    ['main', /has diverged from GitHub/],
  ]);
  r.git('reset', '-q', '--hard', 'origin/main');

  r.git('checkout', '-q', '-b', 'other');
  await refused('on another branch', [
    ['stable', /is on the branch "other"\. Switch it to main, or choose Every change\./],
    ['beta', /is on the branch "other"\. Switch it to main, or choose Every change\./],
  ]);
  r.git('checkout', '-q', 'main');
  r.git('branch', '-q', '-D', 'other');

  // a Node.js that is installed but won't start, as after a system update moved a library it needs: refused with the
  // loader's line, and the installer never starts
  const node = path.join(programs, 'node');
  fs.writeFileSync(
    node,
    '#!/bin/sh\necho "node: error while loading shared libraries: libsimdjson.so.37: cannot open shared object file: No such file or directory" >&2\nexit 127\n',
    { mode: 0o755 },
  );
  const wontStart =
    /Node\.js is installed but won't start, so nothing was changed: node: error while loading shared libraries: libsimdjson\.so\.37/;
  await refused("with a Node.js that won't start", [
    ['stable', wontStart],
    ['main', wontStart],
  ]);
  fs.rmSync(node);

  // nothing in the way: the release goes to the installer as an argument
  standIn();
  assert.deepStrictEqual(await started('stable'), ['--update', '--to', 'v1.1.0'], 'Stable installs the newest release');
  r.tag('v1.2.0-beta.1', r.second);
  assert.deepStrictEqual(await started('beta'), ['--update', '--to', 'v1.2.0-beta.1'], 'Beta installs the newest beta');
  assert.deepStrictEqual(await started('main'), ['--update'], 'Every change just updates');
  assert.ok(fs.existsSync(updateLog), 'the installer writes to the update log');

  // while the installer runs, the step it last said shows in place of "Getting the new version", leaving out the
  // picture in front of it and an aside in brackets after it
  const go = path.join(r.repo, 'go');
  // The step names no platform, as the app reads "Mac" as "this computer" off a Mac. The installer waits for `go`, which
  // is written even when a check fails, so a failure ends the test instead of leaving the installer running.
  installer(
    `echo "  🫧  Installing Fenmyr…"\necho "  Building Fenmyr (arm64)…"\necho "  (Optional: an aside)"\nwhile [ ! -f "${go}" ]; do sleep 0.1; done\nexit 1`,
  );
  try {
    await l.page.evaluate(() => document.getElementById('suGo')?.click());
    await l.page.waitForFunction(() => document.getElementById('suSub')?.textContent?.startsWith('Building'));
    // a check that starts now writes "Checking for a new version…" at once, so it is read in the same tick
    const during = await l.page.evaluate(() => {
      document.getElementById('suCheck')?.click();
      return document.getElementById('suSub')?.textContent ?? '';
    });
    assert.ok(
      during.startsWith('Building Fenmyr'),
      `a check while the update runs leaves its progress alone (got: ${during})`,
    );
    await l.page.evaluate(() => document.getElementById('ubGo')?.click());
    await l.page.waitForFunction(
      () => document.getElementById('ubText')?.textContent === 'Fenmyr is already updating.',
    );
    assert.match(
      (await l.page.textContent('#suSub')) ?? '',
      /^Building Fenmyr \(arm64\)… Fenmyr will close and reopen in (a few minutes|about 30 seconds)\.$/,
      'the step the installer is on, and how long is left',
    );
  } finally {
    fs.writeFileSync(go, '');
  }
  await l.page.waitForFunction(() => {
    const b = document.getElementById('suGo');
    return b instanceof HTMLButtonElement && !b.disabled;
  });
  fs.rmSync(go);

  // an installer that stops early, as install-mac.sh does when the build fails: its own line, without the details under
  // it, takes the place of "Updating…" in Settings, and the button can be pressed again
  installer(
    'echo "  Building Fenmyr for this Mac (arm64)…"\necho "  The build didn\'t work. The details are in /x/install-mac.log:"\necho "    npm error something"\nexit 1',
  );
  const failed = await pressInSettings();
  assert.strictEqual(
    failed.sub,
    `The update stopped before it finished. The build didn't work. The details are in /x/install-mac.log. Everything it did is in ${updateLog}.`,
    'what the installer said, and where its log is',
  );
  assert.deepStrictEqual([failed.label, failed.disabled], ['Update now', false], 'and Update now can be pressed again');
  const note = path.join(l.data, 'fenmyr', 'update-began.json');
  assert.ok(!fs.existsSync(note), 'this copy told of it, so none is left for the next to tell');
  installer('exit 3');
  assert.strictEqual(
    (await pressInSettings()).sub,
    `The update stopped before it finished. Everything it did is in ${updateLog}.`,
    'an installer that said nothing still gets an answer',
  );
  installer('exit 0');
  assert.strictEqual(
    (await pressInSettings()).sub,
    "The update finished, but Fenmyr didn't reopen. Quit Fenmyr and open it again.",
    'one that ended without closing the app says to reopen it',
  );
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
  app.remove();
  r.remove();
  fs.rmSync(programs, { recursive: true, force: true });
}
console.log('UPDATE NOW OK');
