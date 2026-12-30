// Linking a project to GitHub works every time (#1064). Create on GitHub uses the repo GitHub made before it failed to
// answer, through GraphQL or REST, and an empty repo of the account's that already has the name; it says a name is taken
// when that repo has files, says GitHub isn't answering when it can't be reached, and never shows GitHub's own words.
// Use one already on GitHub lists the account's repos and makes an empty one origin, joins one with a README to a folder
// with commits and to one with none, so the README is there and a push lands, and refuses, changing nothing in the folder
// down to its .git, a repo whose files would land on the folder's, one holding a Fenmyr project, and a folder with
// changes staged. A public one is asked about first. gh is a stand-in, and GitHub bare repos on this machine.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { ghAsked, ghStandIn, githubFails, githubRepo } from './support/ghStandIn.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-existing-')));
const bin = path.join(work, 'bin'),
  github = path.join(work, 'github');
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=Ann Lee', '-c', 'user.email=ann@example.com', ...args])
    .toString()
    .trim();

// a linked folder, with the files given committed, and the rest left as they are
function folder(name: string, committed: Record<string, string>, loose: Record<string, string> = {}) {
  const dir = path.join(work, name);
  fs.mkdirSync(dir);
  git(dir, 'init', '-q', '-b', 'main');
  const write = (files: Record<string, string>) => {
    for (const [file, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    }
  };
  write(committed);
  if (Object.keys(committed).length) {
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'start');
  }
  write(loose);
  return dir;
}

const PROJECTS = {
  flaky: folder('flaky', {}),
  graphMade: folder('graph-made', {}),
  emptyTaken: folder('empty-taken', {}),
  fullTaken: folder('full-taken', {}),
  down: folder('down', {}),
  useEmpty: folder('use-empty', { 'a.txt': 'a\n' }),
  useReadme: folder('use-readme', { 'a.txt': 'a\n' }),
  useFresh: folder('use-fresh', {}, { 'notes.txt': 'mine\n' }),
  useClash: folder(
    'use-clash',
    { 'README.md': 'mine\n', '.gitignore': 'notes.txt\n' },
    { docs: 'a file, where GitHub has a folder\n', 'notes.txt': 'ignored here\n' },
  ),
  useProject: folder('use-project', { 'a.txt': 'a\n' }),
  useStaged: folder('use-staged', { 'a.txt': 'a\n' }, { 'b.txt': 'b\n' }),
  usePublic: folder('use-public', { 'a.txt': 'a\n' }),
};
git(PROJECTS.useStaged, 'add', 'b.txt');
githubRepo(github, 'ann', 'empty-taken');
githubRepo(github, 'ann', 'full-taken', { 'README.md': 'full\n' });
githubRepo(github, 'ann', 'blank');
githubRepo(github, 'ann', 'starter', { 'README.md': '# Starter\n' });
githubRepo(github, 'ann', 'fresh-start', { 'README.md': '# Fresh\n', LICENSE: 'MIT\n' });
githubRepo(github, 'ann', 'site', {
  'README.md': 'theirs\n',
  '.gitignore': 'dist\n',
  'docs/guide.md': 'guide\n',
  'notes.txt': 'theirs\n',
  LICENSE: 'MIT\n',
});
githubRepo(github, 'ann', 'old-project', { 'fenmyr/project.json': '{}\n', 'README.md': 'old\n' });
githubRepo(github, 'ann', 'tidy', { 'README.md': 'tidy\n' });
githubRepo(github, 'ann', 'open-site', { 'README.md': '# Open\n' });
const repos = ['blank', 'starter', 'fresh-start', 'site', 'old-project', 'tidy'].map(name => ({
  owner: 'ann',
  name,
  private: true,
}));
const env = ghStandIn(bin, github, 'ann', [...repos, { owner: 'ann', name: 'open-site', private: false }]);

const l = await launch({ env: { ...env, GIT_CONFIG_NOSYSTEM: '1' } });
const { page } = l;
type Link = { path: string; github?: { owner: string; name: string; account: string } };
const library = (): { projects: { id: string; repo?: Link }[] } =>
  JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'folders.json'), 'utf8'));
const githubOf = (id: string) => library().projects.find(p => p.id === id)?.repo?.github;
const screen = () => page.evaluate(() => document.querySelector('.rl-body')?.textContent ?? '');
const shown: string[] = [];
const settled = async () => {
  await page.waitForFunction(
    () =>
      !document.querySelector('.rl-body') ||
      !!document.querySelector('.rl-body:not(:has([aria-busy])) button:not([disabled])'),
  );
  shown.push(await screen());
};
// the dialog turns its buttons off while a step runs and draws the next screen when it's done
const press = async (action: string) => {
  await page.click(`.rl-body [data-a="${action}"]`);
  await settled();
};
const choose = async (full: string) => {
  await page.waitForSelector('.rl-repo');
  await page.locator('.rl-repo', { has: page.locator('b', { hasText: new RegExp(`^${full}$`) }) }).click();
  await settled();
};
const openGitHub = async (id: string) => {
  await page.evaluate(name => {
    const head = [...document.querySelectorAll('#boards .node.project .node-head')].find(
      h => h.querySelector('.fname')?.textContent === name,
    );
    if (!head) throw new Error(`no project row ${name}`);
    head.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
    document.querySelector<HTMLElement>('#rowMenu [data-m="repo"]')?.click();
  }, id);
  await page.waitForFunction(() => !!document.querySelector('.rl-body:not(:has([aria-busy])) button:not([disabled])'));
  await quiet(page, { motion: false });
  await press('github');
};
const close = async () => {
  await page.evaluate(() => document.querySelector('.rl-body')?.closest('.tdlg-wrap')?.remove());
  shown.length = 0;
};
const origin = (dir: string) => {
  try {
    return git(dir, 'remote', 'get-url', 'origin');
  } catch {
    return '';
  }
};
// every byte of the folder, its .git included
function snapshot(dir: string) {
  const all: Record<string, string> = {};
  const walk = (at: string) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true })) {
      const p = path.join(at, e.name);
      if (e.isDirectory()) walk(p);
      else all[path.relative(dir, p)] = createHash('sha1').update(fs.readFileSync(p)).digest('hex');
    }
  };
  walk(dir);
  return all;
}

const c = checks({ progress: true, after: close });
try {
  await page.evaluate(async folders => {
    await window.Fenmyr.saveFolders({
      projects: Object.entries(folders).map(([id, dir]) => ({ id, name: id, open: true, repo: { path: dir } })),
      // a board open in useEmpty, so its git bar is in view when the project is linked; in Not synced, it stays out of
      // the repo
      folders: [{ id: 'fe', name: 'Not synced', project: 'useEmpty', kind: 'notSynced', open: true }],
      order: {},
    });
    await window.Fenmyr.save({ id: 'emptyBoard', name: 'Plan', folder: 'fe', cards: [], wires: [], tray: [] });
    await window.__fenmyr.refreshBoards();
  }, PROJECTS);
  const bar = (text: string) => page.locator('#prGit.on .pg-state', { hasText: text }).waitFor({ timeout: 5000 });
  // a board of a project lists only that project's rows, so the board open before comes back after
  const onBoard = async (id: string) => {
    const was = await page.evaluate(async id => {
      const before = window.__fenmyr.curBoard()?.id ?? '';
      await window.__fenmyr.openBoard(id);
      return before;
    }, id);
    if (!(await page.evaluate(() => document.getElementById('myra')?.classList.contains('chat'))))
      await page.click('#mPill');
    await quiet(page, { motion: false });
    return async () => {
      await page.evaluate(async was => window.__fenmyr.openBoard(was), was);
      await quiet(page, { motion: false });
    };
  };

  const create = async (id: string, name: string) => {
    await openGitHub(id);
    await page.fill('#rlRepoName', name);
    await press('createGitHub');
  };
  const linkedAs = async (id: string, dir: string, name: string) => {
    assert.match(await screen(), new RegExp(`github\\.com/ann/${name} · as ann`), 'the project is linked');
    assert.strictEqual(origin(dir), `https://github.com/ann/${name}.git`, 'origin is GitHub’s https address');
    assert.deepStrictEqual(githubOf(id), { owner: 'ann', name, account: 'ann' });
    assert.deepStrictEqual(
      shown.filter(s => /HTTP|GraphQL|already exists on this account/.test(s)),
      [],
      'GitHub’s own words are never shown',
    );
  };

  await c.check('a REST create that answers 500 after GitHub made the repo links it', async () => {
    githubFails(bin, '502', '500 made');
    await create('flaky', 'flaky');
    await linkedAs('flaky', PROJECTS.flaky, 'flaky');
    assert.ok(
      ghAsked(bin).some(x => x.startsWith('api --method POST user/repos -f name=flaky')),
      'it was made through REST, after GraphQL failed',
    );
  });

  await c.check('a GraphQL create that answers 500 after GitHub made the repo links it, made once', async () => {
    githubFails(bin, '500 made', null);
    await create('graphMade', 'graph-made');
    await linkedAs('graphMade', PROJECTS.graphMade, 'graph-made');
    assert.ok(!ghAsked(bin).some(x => x.includes('name=graph-made')), 'and REST never made it again');
  });

  await c.check('a name already taken by an empty repo of the account links it', async () => {
    githubFails(bin, null, null);
    await create('emptyTaken', 'empty-taken');
    await linkedAs('emptyTaken', PROJECTS.emptyTaken, 'empty-taken');
  });

  await c.check('a name taken by a repo with files is refused in plain words, suggesting another', async () => {
    githubFails(bin, null, null);
    await create('fullTaken', 'full-taken');
    assert.match(
      await screen(),
      /You already have a repo called full-taken on GitHub\. Choose another name, such as full-taken-2\./,
    );
    assert.doesNotMatch(await screen(), /GraphQL|Name already exists/, 'not GitHub’s own words');
    assert.strictEqual(origin(PROJECTS.fullTaken), '', 'and nothing is set');
    assert.strictEqual(githubOf('fullTaken'), undefined);
  });

  await c.check('GitHub refusing for another reason is told in plain words, never GitHub’s own', async () => {
    githubFails(bin, '403', null);
    await create('down', 'down');
    assert.match(
      await screen(),
      /GitHub didn’t accept the sign-in for ann\. Sign in again in Settings → Connections → Git and GitHub\./,
    );
    githubFails(bin, '422', null);
    await press('createGitHub');
    assert.match(await screen(), /GitHub didn’t make the repo\. Try again, or choose another name\./);
    assert.doesNotMatch(shown.join('\n'), /HTTP|Server Error/);
    assert.strictEqual(origin(PROJECTS.down), '', 'and nothing is set');
    githubFails(bin, null, null);
  });

  await c.check('GitHub down for GraphQL and REST says so after looking again, with nothing set', async () => {
    githubFails(bin, '503', '503');
    const started = Date.now();
    await create('down', 'down');
    assert.match(await screen(), /GitHub isn’t answering right now\. Try again in a minute\./);
    assert.doesNotMatch(await screen(), /HTTP/);
    assert.ok(Date.now() - started >= 5000, 'it looked again for about five seconds first');
    assert.ok(ghAsked(bin).filter(x => x === 'api repos/ann/down --jq .full_name').length >= 4, 'more than once');
    assert.strictEqual(origin(PROJECTS.down), '');
    githubFails(bin, null, null);
  });

  // Use one already on GitHub: the account's repos, and the chosen one joined, or refused with the folder as it was
  const use = async (id: keyof typeof PROJECTS, full: string) => {
    await openGitHub(id);
    await press('useExisting');
    await page.waitForSelector('.rl-repo');
    const before = snapshot(PROJECTS[id]);
    await choose(full);
    return before;
  };

  await c.check('every button of the GitHub screen sits inside its dialog', async () => {
    await openGitHub('useEmpty');
    const outside = await page.evaluate(() => {
      const box = document.querySelector('.rl-body')?.closest('.tdlg')?.getBoundingClientRect();
      if (!box) return ['no dialog'];
      return [...document.querySelectorAll<HTMLElement>('.rl-body button')]
        .filter(b => {
          const r = b.getBoundingClientRect();
          return r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom;
        })
        .map(b => b.textContent ?? '');
    });
    assert.deepStrictEqual(outside, [], 'no button pokes out of the dialog');
    await press('back');
  });

  await c.check('Use one already on GitHub lists the account’s repos, as Get it from GitHub does', async () => {
    await openGitHub('useEmpty');
    await press('useExisting');
    await page.waitForSelector('.rl-repo');
    const listed = await page.evaluate(() =>
      [...document.querySelectorAll('.rl-repo b')].map(b => b.textContent ?? ''),
    );
    assert.deepStrictEqual(listed, [...repos.map(r => `ann/${r.name}`), 'ann/open-site']);
    await press('back');
    assert.ok(await page.locator('#rlRepoName').count(), 'Back goes back to the GitHub screen');
  });

  await c.check('an empty repo becomes origin, and the folder keeps its commits', async () => {
    const head = git(PROJECTS.useEmpty, 'rev-parse', 'HEAD'),
      back = await onBoard('emptyBoard');
    try {
      await bar('Not on GitHub');
      await use('useEmpty', 'ann/blank');
      await linkedAs('useEmpty', PROJECTS.useEmpty, 'blank');
      // the git bar says so at once, with no coming back to the window or push to draw it again
      await bar('Not pushed yet').catch(async () => {
        const said = await page.locator('#prGit .pg-state').textContent();
        throw new Error(`the git bar still says “${said}” once the project is on GitHub`);
      });
    } finally {
      await back();
    }
    assert.strictEqual(git(PROJECTS.useEmpty, 'rev-parse', 'HEAD'), head);
  });

  await c.check('a repo with only a README is joined to the folder’s history, and the push lands', async () => {
    const dir = PROJECTS.useReadme,
      head = git(dir, 'rev-parse', 'HEAD');
    await use('useReadme', 'ann/starter');
    await linkedAs('useReadme', dir, 'starter');
    assert.strictEqual(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), '# Starter\n', 'its README is here');
    assert.strictEqual(git(dir, 'rev-parse', 'HEAD^1'), head, 'joined on top of the folder’s own commit');
    const pushed = await page.evaluate(root => window.Fenmyr.gitPush({ root, account: 'ann' }), dir);
    assert.strictEqual(pushed.kind === 'repo' && pushed.ahead, 0);
    const bare = path.join(github, 'ann', 'starter.git');
    assert.strictEqual(git(bare, 'rev-parse', 'main'), git(dir, 'rev-parse', 'HEAD'), 'GitHub has the joined commit');
  });

  await c.check('a repo with files is checked out in a folder with no commits yet, which keeps its own', async () => {
    const dir = PROJECTS.useFresh;
    await use('useFresh', 'ann/fresh-start');
    await linkedAs('useFresh', dir, 'fresh-start');
    assert.strictEqual(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), '# Fresh\n');
    assert.strictEqual(fs.readFileSync(path.join(dir, 'notes.txt'), 'utf8'), 'mine\n', 'the folder’s file stays');
    const pushed = await page.evaluate(root => window.Fenmyr.gitPush({ root, account: 'ann' }), dir);
    assert.strictEqual(pushed.kind === 'repo' && pushed.upstream, 'origin/main', 'and the push lands');
  });

  await c.check(
    'a repo whose files this folder has too is refused, naming them, with the folder as it was',
    async () => {
      const before = await use('useClash', 'ann/site');
      const said = await screen();
      assert.match(
        said,
        /ann\/site has files where this folder has some too: \.gitignore, README\.md, docs\/guide\.md/,
      );
      assert.match(said, /and 1 more file\./, 'up to three are named');
      assert.match(said, /nothing here has changed/);
      assert.deepStrictEqual(
        snapshot(PROJECTS.useClash),
        before,
        'every byte of the folder, its .git too, is as it was',
      );
      assert.strictEqual(githubOf('useClash'), undefined);
      await press('back');
      assert.ok(await page.locator('.rl-repo').count(), 'Choose another repo goes back to the list');
    },
  );

  await c.check('a repo that holds a Fenmyr project is refused, pointing to New project’s From GitHub', async () => {
    const before = await use('useProject', 'ann/old-project');
    assert.match(
      await screen(),
      /ann\/old-project already holds a Fenmyr project\..*choose New project, then From GitHub/,
    );
    assert.deepStrictEqual(snapshot(PROJECTS.useProject), before);
    assert.strictEqual(origin(PROJECTS.useProject), '');
  });

  await c.check('a folder with changes staged is refused before git joins anything', async () => {
    const before = await use('useStaged', 'ann/tidy');
    assert.match(await screen(), /This folder has changes staged for a commit/);
    assert.deepStrictEqual(snapshot(PROJECTS.useStaged), before);
  });

  await c.check('a public repo is asked about first, as Create on GitHub asks', async () => {
    const dir = PROJECTS.usePublic,
      before = await use('usePublic', 'ann/open-site');
    assert.match(await screen(), /ann\/open-site is public on GitHub/);
    assert.deepStrictEqual(snapshot(dir), before, 'nothing happens before the answer');
    await press('back');
    assert.ok(await page.locator('.rl-repo').count(), 'Back goes back to the list');
    await choose('ann/open-site');
    await press('publicYes');
    await linkedAs('usePublic', dir, 'open-site');
    assert.strictEqual(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), '# Open\n');
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
