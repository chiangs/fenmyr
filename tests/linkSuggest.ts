// The Repo… dialog's first screen: Use this folder makes ~/fenmyr-projects/<name> a repo, links the project with its
// boards, records that Fenmyr made the folder, and goes on to GitHub; Choose another folder works as it did; a repo whose
// GitHub copy is public is asked about once; Get it from GitHub clones the chosen repo into the suggested folder and links
// it; the gone screen gets a project's known repo back; and with no gh, an address copies a repo with plain git. gh is a
// stand-in, and GitHub bare repos on this machine.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { ghAsked, ghStandIn, githubRepo, standInEnv } from './support/ghStandIn.ts';
import { repoDialog } from './support/githubProjects.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';
import { standIn } from './support/standIn.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-suggest-')));
const bin = path.join(work, 'bin'),
  github = path.join(work, 'github'),
  lion = path.join(work, 'lion'),
  pub = path.join(work, 'pub');
githubRepo(github, 'ann', 'remote', { 'README.md': 'remote\n' });
githubRepo(github, 'ann', 'gone', { 'README.md': 'gone\n' });
fs.mkdirSync(lion);
fs.mkdirSync(pub);
execFileSync('git', ['-C', pub, 'init', '-q', '-b', 'main']);
execFileSync('git', ['-C', pub, 'remote', 'add', 'origin', 'git@github.com:ann/pub.git']);
const env = ghStandIn(bin, github, 'ann', [
  { owner: 'ann', name: 'remote', private: true },
  { owner: 'ann', name: 'pub', private: false },
]);

const l = await launch({ env: { ...env, GIT_CONFIG_NOSYSTEM: '1' } });
await l.app.evaluate(({ dialog }, dir) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
}, lion);
const { page } = l;
const home = fs.realpathSync(l.data);
const projects = path.join(home, 'fenmyr-projects');
type Link = { path: string; made?: boolean; github?: { owner: string; name: string; account: string } };
const library = (): { projects: { id: string; repo?: Link }[] } =>
  JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'folders.json'), 'utf8'));
const repoOf = (id: string) => library().projects.find(p => p.id === id)?.repo;
const screen = () => page.evaluate(() => document.querySelector('.rl-body')?.textContent ?? '');
const shown: string[] = [];
// the dialog turns its buttons off while a step runs and draws the next screen when it's done
const press = async (action: string) => {
  await page.click(`.rl-body [data-a="${action}"]`);
  await page.waitForFunction(
    () =>
      !document.querySelector('.rl-body') ||
      !!document.querySelector('.rl-body:not(:has([aria-busy])) button:not([disabled])'),
  );
  shown.push(await screen());
};
const open = async (name: string) => {
  await page.evaluate(name => {
    const head = [...document.querySelectorAll('#boards .node.project .node-head')].find(h =>
      h.textContent?.includes(name),
    );
    if (!head) throw new Error(`no project row ${name}`);
    head.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
    document.querySelector<HTMLElement>('#rowMenu [data-m="repo"]')?.click();
  }, name);
  await page.waitForFunction(() => !!document.querySelector('.rl-body:not(:has([aria-busy])) button:not([disabled])'));
  await quiet(page, { motion: false });
};
const close = async () => {
  await page.evaluate(() => document.querySelector('.rl-body')?.closest('.tdlg-wrap')?.remove());
};

// each check starts with no dialog open, so one that fails leaves the next as it found it
const c = checks({ progress: true, after: close });
try {
  await page.evaluate(async () => {
    await window.Fenmyr.saveFolders({
      projects: [
        { id: 'p1', name: 'Acme Checkout', open: true },
        { id: 'p2', name: 'Lioness', open: true },
        { id: 'p3', name: 'Pub', open: true },
        { id: 'p4', name: 'Remote', open: true },
        {
          id: 'p5',
          name: 'Gone',
          open: true,
          repo: { path: '/nowhere/gone', github: { owner: 'ann', name: 'gone', account: 'ann' } },
        },
      ],
      folders: [
        { id: 'f1', name: 'Ideas', project: 'p1', open: true },
        { id: 'f3', name: 'Notes', project: 'p3', open: true },
      ],
      order: { f1: ['b1', 'b2'], f3: ['b3'] },
    });
    const placed: [string, string][] = [
      ['b1', 'f1'],
      ['b2', 'f1'],
      ['b3', 'f3'],
    ];
    for (const [id, folder] of placed)
      await window.Fenmyr.save({ id, name: id, folder, cards: [], wires: [], tray: [] });
    await window.__fenmyr.refreshBoards();
  });

  await c.check(
    'Use this folder makes ~/fenmyr-projects/<name> a repo, links it with its boards, and reaches GitHub',
    async () => {
      await open('Acme Checkout');
      const first = await screen();
      assert.match(first, /~[\\/]fenmyr-projects[\\/]acme-checkout/, 'the folder is offered');
      assert.match(first, /Its 2 boards go in the repo too/, 'and how many boards go in it');
      await press('useSuggested');
      const dir = path.join(projects, 'acme-checkout');
      assert.match(await screen(), /Online copy/, 'linked');
      assert.ok(fs.existsSync(path.join(dir, '.git')), 'the folder is a repo');
      assert.deepStrictEqual(repoOf('p1'), { path: dir, made: true }, 'the link records that Fenmyr made the folder');
      await quiet(page, { motion: false });
      const boards = fs.readdirSync(path.join(dir, 'fenmyr', 'boards')).sort();
      assert.deepStrictEqual(boards, ['b1.json', 'b2.json'], 'its boards are in the repo');
      assert.strictEqual(fs.readFileSync(path.join(dir, 'fenmyr', '.gitattributes'), 'utf8'), '* -text\n');
      await press('github');
      assert.match(await screen(), /GitHub account/, 'and it goes on to the GitHub step');
      await close();
    },
  );

  await c.check('Choose another folder works as before, and records no folder Fenmyr made', async () => {
    await open('Lioness');
    await press('pick');
    assert.match(await screen(), /isn't a git repo yet/);
    await press('init');
    assert.match(await screen(), /Online copy/);
    assert.deepStrictEqual(repoOf('p2'), { path: lion });
    await close();
  });

  await c.check('a repo whose GitHub copy is public is asked about once', async () => {
    await l.app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
    }, pub);
    shown.length = 0;
    await open('Pub');
    await press('pick');
    assert.match(await screen(), /ann\/pub is public on GitHub.*this project’s 1 board/, 'it asks before linking');
    assert.strictEqual(repoOf('p3'), undefined, 'nothing is linked yet');
    await press('back');
    assert.match(await screen(), /Use this folder/, 'Back goes back to the first screen, unlinked');
    await press('pick');
    await press('publicYes');
    assert.deepStrictEqual(repoOf('p3'), { path: pub });
    shown.length = 0;
    await press('github');
    await press('useGitHub');
    assert.deepStrictEqual(repoOf('p3')?.github, { owner: 'ann', name: 'pub', account: 'ann' });
    assert.deepStrictEqual(
      shown.filter(s => /is public on GitHub/.test(s)),
      [],
      'once said yes to, Use it doesn’t ask about the same repo again',
    );
    await close();
  });

  await c.check(
    'Get it from GitHub lists the repos, clones the chosen one into the suggested folder, and links it',
    async () => {
      await open('Remote');
      await press('fromGitHub');
      await page.waitForSelector('.rl-repo');
      const listed = await page.evaluate(() =>
        [...document.querySelectorAll('.rl-repo')].map(b => b.textContent?.replace(/\s+/g, ' ').trim()),
      );
      assert.deepStrictEqual(listed, ['ann/remotePrivate', 'ann/pubPublic']);
      await page.click('.rl-repo:has-text("ann/remote")');
      await page.waitForFunction(() => /Online copy/.test(document.querySelector('.rl-body')?.textContent ?? ''));
      const dir = path.join(projects, 'remote');
      assert.deepStrictEqual(repoOf('p4'), {
        path: dir,
        made: true,
        github: { owner: 'ann', name: 'remote', account: 'ann' },
      });
      assert.strictEqual(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), 'remote\n');
      const origin = execFileSync('git', ['-C', dir, 'config', 'remote.origin.url']).toString().trim();
      assert.strictEqual(origin, 'https://github.com/ann/remote.git', 'origin is GitHub’s https address');
      await close();
    },
  );

  await c.check('the gone screen gets the project’s own repo back from GitHub, into the suggested folder', async () => {
    await open('Gone');
    assert.match(await screen(), /isn't there any more/);
    const lists = () => ghAsked(bin).filter(x => x.startsWith('api user/repos')).length,
      listed = lists();
    await press('fromGitHub');
    assert.match(await screen(), /Online copy/);
    const dir = path.join(projects, 'gone');
    assert.deepStrictEqual(repoOf('p5'), {
      path: dir,
      made: true,
      github: { owner: 'ann', name: 'gone', account: 'ann' },
    });
    assert.ok(fs.existsSync(path.join(dir, 'README.md')));
    assert.strictEqual(lists(), listed, 'the repo it knows is got at once, with no list to choose from');
    await close();
  });
} finally {
  await l.close();
}

// A computer with git and no gh sign-in: an address is all it takes.
const out = path.join(work, 'signed-out');
fs.mkdirSync(out);
standIn(out, 'gh', 'sh', 'exit 1');
githubRepo(github, 'ann', 'ssh', { 'README.md': 'ssh\n' });
const l2 = await launch({
  env: {
    ...standInEnv(out, github),
    GIT_CONFIG_COUNT: '4',
    GIT_CONFIG_KEY_3: `url.${github}/.insteadOf`,
    GIT_CONFIG_VALUE_3: 'git@github.com:',
    GIT_CONFIG_NOSYSTEM: '1',
  },
});
const r = repoDialog(l2);
const signedOut = checks({
  progress: true,
  after: () => l2.page.evaluate(() => document.querySelector('.tdlg-wrap')?.remove()),
});
try {
  await signedOut.check('with no gh, an address copies the repo with plain git, over https and SSH', async () => {
    for (const [address, name] of [
      ['https://github.com/ann/remote', 'remote'],
      [' git@github.com:ann/ssh.git ', 'ssh'],
    ] as const) {
      await r.fromGitHub();
      await r.sees(/Set up GitHub first/);
      await r.type(address);
      // with nobody signed in, GitHub can't say whether the repo is private
      await r.sees(/couldn’t find out whether ann\/\w+ is private/);
      await r.press('publicYes');
      if (await l2.page.locator('.rl-body [data-a="publicYes"]').count()) assert.fail('it asks once');
      await r.closed();
      assert.deepStrictEqual(r.project(name)?.repo, { path: r.copyAt(name), made: true }, 'no gh account is recorded');
      const origin = execFileSync('git', ['-C', r.copyAt(name), 'config', 'remote.origin.url'])
        .toString()
        .trim();
      assert.strictEqual(origin, address.trim().startsWith('git@') ? address.trim() : `${address}.git`);
    }
  });
  await signedOut.check('what isn’t a repo on GitHub is refused, with what was typed kept', async () => {
    const was = r.copies();
    await r.fromGitHub();
    await r.sees(/Set up GitHub first/);
    for (const address of [
      'https://gitlab.com/ann/acme',
      'https://me:secret@github.com/ann/acme',
      '--upload-pack=x',
      '',
    ]) {
      await r.type(address);
      await r.sees(/That isn’t the address of a repo on GitHub/);
      assert.strictEqual(await l2.page.inputValue('#rlAddr'), address);
    }
    await r.type('https://github.com/ann/nothing-here');
    await r.sees(/couldn’t find out/);
    await r.press('publicYes');
    await l2.page.waitForFunction(() => !!document.querySelector('.rl-problem')?.textContent);
    assert.strictEqual(await l2.page.inputValue('#rlAddr'), 'https://github.com/ann/nothing-here');
    assert.deepStrictEqual(r.copies(), was, 'nothing is left of a copy that failed');
  });
  assert.deepStrictEqual(l2.errors, []);
} finally {
  await l2.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
signedOut.done();
