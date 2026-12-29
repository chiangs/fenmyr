// A GitHub repo copied to this computer with plain git (src/host/gitClone.ts), in plain Node: over https and over SSH, it
// answers with the boards and folders the repo's Fenmyr files hold and leaves origin at the address it built; a repo with
// no commits or a broken project file is still copied; git and ssh are told never to ask, and a person's own SSH command
// is kept; each refusal says what to do; a failure leaves no half folder and touches no folder it didn't make. gh's copy
// (gh.ts cloneRepo) answers the same. GitHub is bare repos on this machine, and a server here that refuses as GitHub
// does, so the refusals' words are git's own.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { errorReply } from '../src/shared/hostError.ts';
import { checks } from './support/checks.ts';
import { ghStandIn, githubRepo } from './support/ghStandIn.ts';
import { standIn } from './support/standIn.ts';

const WINDOWS = process.platform === 'win32';
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-git-clone-'))),
  slashed = (p: string) => p.replaceAll('\\', '/'),
  github = path.join(work, 'github'),
  clones = path.join(work, 'clones'),
  config = path.join(work, 'gitconfig'),
  realGit =
    execFileSync(WINDOWS ? 'where' : 'sh', WINDOWS ? ['git'] : ['-c', 'command -v git'])
      .toString()
      .trim()
      .split(/\r?\n/)[0] ?? 'git';

process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.GIT_CONFIG_GLOBAL = config;
process.env.GIT_CONFIG_NOSYSTEM = '1';
// what the shell that runs the test may hold, which would answer for git or stand in the way of what is set below
for (const name of ['GIT_ASKPASS', 'SSH_ASKPASS', 'GIT_SSH', 'GIT_SSH_COMMAND']) delete process.env[name];
const { cloneWithGit } = await import('../src/host/gitClone.ts');
const { cloneRepo } = await import('../src/host/gh.ts');

const PATH = process.env.PATH ?? '';
const HTTPS = 'https://github.com/',
  SSH = 'git@github.com:';

// An ssh that writes down what it was asked and runs git's own end of the clone on the bare repos here, or, once it has
// words in ssh.says, refuses with those.
const bin = path.join(work, 'bin');
const sshScript = `echo "$*" >> "${slashed(bin)}/ssh.log"
if [ -s "${slashed(bin)}/ssh.says" ]; then cat "${slashed(bin)}/ssh.says" >&2; exit 255; fi
for last; do :; done
cd "${slashed(github)}" && eval "git \${last#git-}"
`;
const ssh = standIn(bin, 'ssh', 'sh', sshScript),
  wrapper = standIn(bin, 'work-tunnel', 'sh', sshScript);
const sshAsked = () => fs.readFileSync(path.join(bin, 'ssh.log'), 'utf8');

// a server that refuses every request with one status, as GitHub's does
const server = http.createServer((_req, res) => {
  if (status === 401) res.setHeader('www-authenticate', 'Basic realm="GitHub"');
  res.writeHead(status, { 'content-type': 'text/plain' }).end('no');
});
let status = 404;
await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
const address = server.address(),
  refuses = `http://127.0.0.1:${address && typeof address === 'object' ? address.port : 0}/`;

/** The person's git settings for the next clone, and the ssh on their PATH back to one that works. */
function settings(text = '') {
  fs.writeFileSync(config, text);
  fs.writeFileSync(path.join(bin, 'ssh.log'), '');
  fs.writeFileSync(path.join(bin, 'ssh.says'), '');
  delete process.env.GIT_SSH_COMMAND;
  process.env.PATH = `${bin}${path.delimiter}${PATH}`;
}
const instead = (from: string, to: string) => `[url "${to}"]\n  insteadOf = ${from}\n`;
const command = (value: string) => `[core]\n  sshCommand = ${JSON.stringify(value)}\n`;

let made = 0;
const place = () => path.join(clones, `copy-${++made}`);
const originOf = (dir: string) => execFileSync('git', ['-C', dir, 'config', 'remote.origin.url']).toString().trim();
const refusedWith = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (e) {
    return errorReply(e).message;
  }
  return assert.fail('it should have been refused');
};
const sorted = (r: { boards: string[]; folders: string[] }) => ({ ...r, boards: [...r.boards].sort() });

const HELD = { boards: ['b-one', 'b-two'], folders: ['f-plan', 'f-code'] };
githubRepo(github, 'acme', 'site', {
  'README.md': '# Site\n',
  'fenmyr/boards/b-one.json': '{"id":"b-one"}',
  'fenmyr/boards/b-two.json': '{"id":"b-two"}',
  'fenmyr/boards/notes.txt': 'not a board',
  'fenmyr/boards/older/b-three.json': '{"id":"b-three"}',
  'fenmyr/project.json': JSON.stringify({
    v: 1,
    folders: [
      { id: 'f-plan', name: 'Plan' },
      { id: 'f-code', name: 'Code', kind: 'prototyping' },
      { id: 'f-here', name: 'Not synced', kind: 'notSynced' },
      { name: 'No id' },
      'odd',
    ],
  }),
});
githubRepo(github, 'acme', 'bare');
githubRepo(github, 'acme', 'plain', { 'README.md': '# Plain\n' });
githubRepo(github, 'acme', 'broken', {
  'fenmyr/boards/b-one.json': '{"id":"b-one"}',
  'fenmyr/project.json': '{"v":1,"folders":[',
});
githubRepo(github, 'acme', 'odd', { 'fenmyr/project.json': '{"v":1,"folders":{"id":"x"}}' });

const c = checks();
try {
  await c.check('https: the ids it holds, its files, and origin as built', async () => {
    settings(instead(HTTPS, `${slashed(github)}/`));
    const dir = place();
    assert.deepStrictEqual(sorted(await cloneWithGit('acme', 'site', false, dir)), HELD);
    assert.strictEqual(originOf(dir), 'https://github.com/acme/site.git');
    assert.ok(fs.existsSync(path.join(dir, 'README.md')));
  });

  await c.check('SSH: the ids it holds, and origin as built', async () => {
    settings(command(`"${slashed(ssh)}"`));
    const dir = place();
    assert.deepStrictEqual(sorted(await cloneWithGit('acme', 'site', true, dir)), HELD);
    assert.strictEqual(originOf(dir), 'git@github.com:acme/site.git');
    assert.match(sshAsked(), /git@github\.com git-upload-pack 'acme\/site\.git'/);
  });

  await c.check('an empty folder already there is used', async () => {
    settings(instead(HTTPS, `${slashed(github)}/`));
    const dir = place();
    fs.mkdirSync(dir, { recursive: true });
    assert.deepStrictEqual(sorted(await cloneWithGit('acme', 'site', false, dir)), HELD);
  });

  await c.check('a repo with no commits, and one with no Fenmyr files, hold nothing', async () => {
    settings(instead(HTTPS, `${slashed(github)}/`));
    for (const name of ['bare', 'plain']) {
      const dir = place();
      assert.deepStrictEqual(await cloneWithGit('acme', name, false, dir), { boards: [], folders: [] }, name);
      assert.ok(fs.existsSync(path.join(dir, '.git')), name);
    }
  });

  await c.check('a project file that is broken gives no folder ids, and stays as it came', async () => {
    settings(instead(HTTPS, `${slashed(github)}/`));
    const dir = place();
    assert.deepStrictEqual(await cloneWithGit('acme', 'broken', false, dir), { boards: ['b-one'], folders: [] });
    assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'fenmyr')).sort(), ['boards', 'project.json']);
    assert.deepStrictEqual(await cloneWithGit('acme', 'odd', false, place()), { boards: [], folders: [] });
  });

  // git for Windows puts its own ssh before any on PATH, so there only a command that names one can be stood in for
  if (!WINDOWS)
    await c.check('ssh runs in batch mode, also when a git setting turns https into SSH', async () => {
      settings();
      await cloneWithGit('acme', 'site', true, place());
      assert.match(sshAsked(), /^-o BatchMode=yes .*git@github\.com/);
      settings(instead(HTTPS, SSH));
      await cloneWithGit('acme', 'site', false, place());
      assert.match(sshAsked(), /^-o BatchMode=yes .*git@github\.com/);
    });

  await c.check("the person's own SSH command is kept, with batch mode added", async () => {
    settings(command(`"${slashed(ssh)}" -i setting-key`));
    await cloneWithGit('acme', 'site', true, place());
    assert.match(sshAsked(), /^-i setting-key -o BatchMode=yes /);
    settings(command('false'));
    process.env.GIT_SSH_COMMAND = `"${slashed(ssh)}" -i env-key`;
    await cloneWithGit('acme', 'site', true, place());
    assert.match(sshAsked(), /^-i env-key -o BatchMode=yes /);
  });

  await c.check("a command that isn't OpenSSH is given no option it may not know", async () => {
    settings(command(`"${slashed(wrapper)}" --via office`));
    await cloneWithGit('acme', 'site', true, place());
    assert.match(sshAsked(), /--via office/);
    assert.doesNotMatch(sshAsked(), /BatchMode/);
  });

  await c.check('an SSH command set only for some folders is still the one used', async () => {
    const only = path.join(work, 'only-here');
    settings(`[includeIf "gitdir:${slashed(clones)}/"]\n  path = ${JSON.stringify(slashed(only))}\n`);
    fs.writeFileSync(only, command(`"${slashed(ssh)}" -i folder-key`));
    await cloneWithGit('acme', 'site', true, place());
    assert.match(sshAsked(), /^-i folder-key /);
  });

  const refusals = async (cases: [string, () => void, boolean, RegExp][]) => {
    for (const [what, set, overSsh, words] of cases) {
      set();
      const dir = place();
      const said = await refusedWith(() => cloneWithGit('acme', 'gone', overSsh, dir));
      assert.match(said, words, what);
      assert.ok(!fs.existsSync(dir), `${what}: nothing is left behind`);
    }
  };
  const answers = (n: number) => () => {
    settings(instead(HTTPS, refuses));
    status = n;
  };
  const says = (words: string) => () => {
    settings(command(`"${slashed(ssh)}"`));
    fs.writeFileSync(path.join(bin, 'ssh.says'), `${words}\n`);
  };
  const NO_REPO =
    /^GitHub has no repo called acme\/gone, or this computer’s git has no access to it\. Check the address, and that your GitHub account can open the repo\.$/;
  const NO_SIGN_IN =
    /^Git isn’t signed in to GitHub on this computer\. Check the address, then sign in at Settings → Connections → Git and GitHub and try again\.$/;
  const NO_KEY =
    /^Git couldn’t sign in to GitHub over SSH\. Check that this computer’s SSH key is on your GitHub account and that “ssh -T git@github\.com” works in a terminal, or use the https address\.$/;
  const NO_CONNECTION = /^This computer can’t reach GitHub\. Check the internet connection, then try again\.$/;

  await c.check('https refusals say what to do and leave no folder', () =>
    refusals([
      ['not found', answers(404), false, NO_REPO],
      ['no access', answers(403), false, NO_REPO],
      ['a sign-in asked for', answers(401), false, NO_SIGN_IN],
      // nothing listens on port 1
      ['no connection', () => settings(instead(HTTPS, 'http://127.0.0.1:1/')), false, NO_CONNECTION],
    ]),
  );

  await c.check('SSH refusals say what to do and leave no folder', () =>
    refusals([
      ['not found', says('ERROR: Repository not found.'), true, NO_REPO],
      ['no key', says('git@github.com: Permission denied (publickey).'), true, NO_KEY],
      ['unknown host key', says('Host key verification failed.'), true, NO_KEY],
      [
        'no name lookup',
        says('ssh: Could not resolve hostname github.com: Name or service not known'),
        true,
        NO_CONNECTION,
      ],
      ['no route', says('ssh: connect to host github.com port 22: Connection timed out'), true, NO_CONNECTION],
      // git's own advice comes after it, and says less
      ['anything else', says('Connection closed by 140.82.121.4'), true, /^Connection closed by 140\.82\.121\.4$/],
    ]),
  );

  // a git that writes down what it was told, leaves half a folder and ends as `ending` says; its other calls are git's own
  const halfway = (name: string, ending: string) => {
    settings();
    const at = path.join(work, name);
    standIn(
      at,
      'git',
      'sh',
      `case " $* " in
*" clone "*) echo "$GIT_TERMINAL_PROMPT $LC_ALL $SSH_ASKPASS_REQUIRE" > "${slashed(at)}/told"
  for last; do :; done
  mkdir -p "$last/.git" && echo half > "$last/.git/half"
  ${ending} ;;
*) exec "${slashed(realGit)}" "$@" ;;
esac
`,
    );
    process.env.PATH = `${at}${path.delimiter}${PATH}`;
    return () => fs.readFileSync(path.join(at, 'told'), 'utf8').trim();
  };

  await c.check('git is told never to ask, and half a folder is taken away', async () => {
    const told = halfway('half-fails', 'echo "fatal: the disk said no" >&2; exit 128');
    const dir = place();
    assert.strictEqual(await refusedWith(() => cloneWithGit('acme', 'site', false, dir)), 'the disk said no');
    assert.strictEqual(told(), '0 C never');
    assert.ok(!fs.existsSync(dir), 'the half folder is gone');
    assert.ok(fs.existsSync(clones), 'the folder around it stays');
  });

  if (!WINDOWS)
    await c.check('a clone that was stopped says so, and leaves nothing', async () => {
      halfway('half-stopped', 'kill -9 $$');
      const dir = place();
      const said = await refusedWith(() => cloneWithGit('acme', 'site', false, dir));
      assert.strictEqual(said, 'Git took more than 10 minutes to copy the repo, so it was stopped. Try again.');
      assert.ok(!fs.existsSync(dir));
    });

  await c.check("a folder that isn't empty is refused and untouched", async () => {
    settings(instead(HTTPS, `${slashed(github)}/`));
    const dir = place();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'mine.txt'), 'mine');
    assert.strictEqual(await refusedWith(() => cloneWithGit('acme', 'site', false, dir)), 'That folder isn’t empty.');
    assert.deepStrictEqual(fs.readdirSync(dir), ['mine.txt']);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'mine.txt'), 'utf8'), 'mine');
  });

  await c.check("an owner or a name GitHub wouldn't have is refused before git runs", async () => {
    settings(command(`"${slashed(ssh)}"`));
    for (const [owner, name] of [
      ['ac me', 'site'],
      ['acme/x', 'site'],
      ['-oProxyCommand=x', 'site'],
      ['acme', 'si te'],
      ['acme', '../site'],
      ['', 'site'],
      ['acme', ''],
    ] as const) {
      const dir = place();
      const said = await refusedWith(() => cloneWithGit(owner, name, true, dir));
      assert.strictEqual(said, "That isn't a repo on GitHub.", `${owner}/${name}`);
      assert.ok(!fs.existsSync(dir));
    }
    assert.strictEqual(sshAsked(), '');
  });

  await c.check("gh's copy answers with the ids too, with origin on https", async () => {
    settings(instead(HTTPS, `${slashed(github)}/`));
    const gh = path.join(work, 'gh');
    ghStandIn(gh, github, 'ann-lee', []);
    process.env.PATH = `${gh}${path.delimiter}${PATH}`;
    const dir = place();
    assert.deepStrictEqual(sorted(await cloneRepo('acme', 'site', 'ann-lee', dir)), HELD);
    assert.strictEqual(originOf(dir), 'https://github.com/acme/site.git');
    const failed = place();
    await refusedWith(() => cloneRepo('acme', 'nowhere', 'ann-lee', failed));
    assert.ok(!fs.existsSync(failed));
  });
} finally {
  server.close();
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
c.done();
console.log('GIT CLONE OK');
