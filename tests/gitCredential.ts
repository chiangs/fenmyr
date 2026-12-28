// The sign-in Fenmyr gives git for one push or fetch is gh, run by git through its own shell. A path with a space, a
// quote or Windows' \ has to reach that shell whole, or git asks nobody and the push fails. Real git, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';

const work = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-credential-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
// none of the person's own helpers
process.env.GIT_CONFIG_GLOBAL = path.join(work, 'gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';
fs.writeFileSync(process.env.GIT_CONFIG_GLOBAL, '');
const { asCredential, setup } = await import('../src/host/git.ts');

const bin = path.join(work, "Ann's programs $HOME"),
  gh = path.join(bin, 'gh'),
  repo = path.join(work, 'repo');
fs.mkdirSync(bin);
// git's shell runs it on Windows too, so it needs no ending there
fs.writeFileSync(
  gh,
  '#!/bin/sh\n[ "$1 $2 $3" = "auth git-credential get" ] || exit 1\necho username=ann-lee\necho "password=$GH_TOKEN"\n',
  { mode: 0o755 },
);
execFileSync('git', ['init', '-q', repo]);

const c = checks();
await c.check('git gets the account’s sign-in from gh, wherever gh is', () => {
  const as = asCredential({ gh, env: { GH_TOKEN: 'tok-ann' } });
  const said = execFileSync('git', ['-C', repo, ...as.flags, 'credential', 'fill'], {
    input: 'protocol=https\nhost=github.com\n\n',
    encoding: 'utf8',
    env: { ...process.env, ...as.env },
  });
  assert.match(said, /^username=ann-lee$/m);
  assert.match(said, /^password=tok-ann$/m);
});
await c.check('with no account, git is given no helper, and never asks a person', () => {
  const as = asCredential(null);
  assert.deepEqual(as.flags, []);
  assert.equal(as.env.GIT_TERMINAL_PROMPT, '0');
});
await c.check('gh set up in the person’s own git config is seen, bare or in quotes', async () => {
  for (const said of ['!gh', '!/usr/bin/gh', "!'C:\\Program Files\\GitHub CLI\\gh.exe'", '!"/opt/my tools/gh"']) {
    execFileSync('git', ['config', '--global', 'credential.https://github.com.helper', `${said} auth git-credential`]);
    assert.ok((await setup()).ghForGit, said);
  }
});
c.done();
fs.rmSync(work, { recursive: true, force: true });
