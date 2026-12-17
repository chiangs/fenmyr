// A linked project gets a GitHub repo from its Repo… dialog: made by the account picked (whose token never reaches the
// page or the library), or taken from the repo's existing GitHub origin.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from './support/launch.ts';
import { fromGitMenu } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-github-')));
const bin = path.join(work, 'bin'),
  acme = path.join(work, 'acme'),
  lion = path.join(work, 'lion'),
  calls = path.join(work, 'calls');
for (const d of [bin, acme, lion]) fs.mkdirSync(d);
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args]);
for (const d of [acme, lion]) {
  git(d, 'init', '-q', '-b', 'main');
  git(d, 'config', 'user.name', 'Ann Lee');
  git(d, 'config', 'user.email', 'ann@example.com');
}
git(lion, 'remote', 'add', 'origin', 'git@github.com:ann-lee/lion.git');
const flaky = path.join(work, 'flaky'),
  half = path.join(work, 'half'),
  taken = path.join(work, 'taken');
for (const d of [flaky, half, taken]) {
  fs.mkdirSync(d);
  git(d, 'init', '-q', '-b', 'main');
  git(d, 'config', 'user.name', 'Ann Lee');
  git(d, 'config', 'user.email', 'ann@example.com');
}
const accounts =
  '{"hosts":{"github.com":[{"state":"success","active":true,"host":"github.com","login":"ann-lee"},{"state":"success","active":false,"host":"github.com","login":"ann-work"}]}}';
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
case "$*" in
  "auth status --json hosts") echo '${accounts}' ;;
  "auth token --hostname github.com --user "*) echo "tok-$6" ;;
  "repo create flaky "*|"repo create halfmade "*)
    echo "HTTP 502: Bad Gateway (https://api.github.com/graphql)" >&2; exit 1 ;;
  "repo create taken "*)
    echo "GraphQL: Name already exists on this account (createRepository)" >&2; exit 1 ;;
  "api repos/ann-work/halfmade --jq .full_name") echo "ann-work/halfmade" ;;
  "api repos/"*) echo "HTTP 404: Not Found" >&2; exit 1 ;;
  "api --method POST user/repos "*)
    echo "$GH_TOKEN $*" >> ${calls}
    echo "ann-work/flaky" ;;
  "repo create "*)
    echo "$GH_TOKEN $*" >> ${calls}
    git -C "$6" remote add origin "git@github.com:ann-work/$3.git"
    echo "https://github.com/ann-work/$3" ;;
esac
`,
  { mode: 0o755 },
);

const l = await launch({ env: { PATH: `${bin}:${process.env.PATH ?? ''}` } });
const { page } = l;
const library = () => fs.readFileSync(path.join(l.data, 'fenmyr', 'folders.json'), 'utf8');
const screen = () => page.evaluate(() => document.querySelector('.rl-body')?.textContent ?? '');
// the dialog turns its buttons off while a step runs and draws the next screen when it's done
const press = async (action: string) => {
  await page.click(`.rl-body [data-a="${action}"]`);
  await page.waitForFunction(
    () => !document.querySelector('.rl-body') || !!document.querySelector('.rl-body button:not([disabled])'),
  );
};
const openRepo = async (name: string) => {
  await page.evaluate(name => {
    const head = [...document.querySelectorAll('#boards .node.project .node-head')].find(h =>
      h.textContent?.includes(name),
    );
    head?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
    document.querySelector<HTMLElement>('#rowMenu [data-m="repo"]')?.click();
  }, name);
  await quiet(page, { motion: false });
};

try {
  await page.evaluate(
    async ([acme, lion, flaky, half, taken]) => {
      await window.Fenmyr.saveFolders({
        projects: [
          { id: 'p1', name: 'Acme Checkout', open: true, repo: { path: acme } },
          { id: 'p2', name: 'Lioness', open: true, repo: { path: lion } },
          { id: 'p3', name: 'Flaky', open: true, repo: { path: flaky } },
          { id: 'p4', name: 'Halfmade', open: true, repo: { path: half } },
          { id: 'p5', name: 'Taken', open: true, repo: { path: taken } },
        ],
        folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
        order: {},
      });
      await window.__fenmyr.refreshBoards();
    },
    [acme, lion, flaky, half, taken],
  );

  await openRepo('Acme Checkout');
  assert.match(await screen(), /Only on this computer/);
  await press('github');
  assert.match(await screen(), /GitHub account/);
  assert.strictEqual(await page.inputValue('#rlRepoName'), 'acme-checkout', 'the name comes from the project');
  assert.strictEqual(await page.inputValue('#rlAcct'), 'ann-lee', 'the account in use is picked first');
  assert.ok(await page.isChecked('#rlPrivate'), 'new repos are private unless unticked');
  await page.selectOption('#rlAcct', 'ann-work');
  await page.fill('#rlRepoName', 'bad name!');
  await press('createGitHub');
  assert.match(await screen(), /letters, numbers, dots, dashes and underscores/, 'a bad name is explained');
  assert.strictEqual(await page.inputValue('#rlAcct'), 'ann-work', 'the account picked is kept');
  await page.fill('#rlRepoName', 'acme-protos');
  await press('createGitHub');
  await quiet(page, { motion: false });
  assert.match(await screen(), /github\.com\/ann-work\/acme-protos · as ann-work/);
  assert.deepStrictEqual(JSON.parse(library()).projects[0].repo, {
    path: acme,
    github: { owner: 'ann-work', name: 'acme-protos', account: 'ann-work' },
  });
  assert.strictEqual(
    fs.readFileSync(calls, 'utf8').trim(),
    `tok-ann-work repo create acme-protos --private --source ${acme} --remote origin`,
    'gh made it as the account picked, privately, from the linked folder',
  );
  assert.strictEqual(
    git(acme, 'remote', 'get-url', 'origin').toString().trim(),
    'https://github.com/ann-work/acme-protos.git',
  );
  await press('done');

  await openRepo('Lioness');
  await press('github');
  assert.match(await screen(), /already has a copy on GitHub at github\.com\/ann-lee\/lion/);
  await press('useGitHub');
  // GitHub didn't say whether it is private, so the boards' going there is asked about once
  assert.match(await screen(), /couldn’t find out whether ann-lee\/lion is private/);
  await press('publicYes');
  assert.deepStrictEqual(JSON.parse(library()).projects[1].repo.github, {
    owner: 'ann-lee',
    name: 'lion',
    account: 'ann-lee',
  });
  assert.strictEqual(
    fs.readFileSync(calls, 'utf8').trim().split('\n').length,
    1,
    'using an existing copy makes nothing',
  );

  await press('done');
  const create = async (project: string) => {
    await openRepo(project);
    await press('github');
    await page.selectOption('#rlAcct', 'ann-work');
    await press('createGitHub');
  };
  await create('Flaky');
  assert.strictEqual(
    git(flaky, 'remote', 'get-url', 'origin').toString().trim(),
    'https://github.com/ann-work/flaky.git',
    'a 502 from GraphQL falls back to REST',
  );
  assert.match(
    fs.readFileSync(calls, 'utf8'),
    /tok-ann-work api --method POST user\/repos -f name=flaky -F private=true/,
    'made as the same account, still private',
  );
  await press('done');
  await create('Halfmade');
  assert.strictEqual(
    git(half, 'remote', 'get-url', 'origin').toString().trim(),
    'https://github.com/ann-work/halfmade.git',
    'a repo GitHub made before failing is used',
  );
  assert.doesNotMatch(fs.readFileSync(calls, 'utf8'), /name=halfmade/, 'and not made twice');
  await press('done');
  await create('Taken');
  assert.match(await screen(), /Name already exists on this account/, 'a real refusal is explained, not retried');
  assert.ok(!git(taken, 'remote').toString().trim(), 'and nothing is set');
  await page.keyboard.press('Escape');

  await l.app.evaluate(({ shell }) => {
    shell.openExternal = async (url: string) => {
      Reflect.set(globalThis, '__opened', url);
    };
  });
  await page.evaluate(
    async ([acme, folder]) => {
      const proto = await window.Fenmyr.protoCreate({ root: String(acme), name: 'Hub', stack: 'react' });
      await window.Fenmyr.save({
        id: 'hub',
        name: 'Hub',
        folder,
        kind: 'prototype',
        proto,
        cards: [],
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('hub');
    },
    [acme, 'pf'],
  );
  await page.waitForSelector('#prGit [data-git="more"]');
  await fromGitMenu(page, /^Open .+ on GitHub$/);
  await quiet(page, { motion: false });
  assert.strictEqual(
    await l.app.evaluate(() => Reflect.get(globalThis, '__opened')),
    'https://github.com/ann-work/acme-protos',
    'the git bar’s GitHub button opens the repo’s page',
  );

  const seen = (await page.content()) + library();
  assert.ok(!seen.includes('tok-'), 'no token reaches the page or the library file');
  assert.deepStrictEqual(l.errors, []);
  console.log('GITHUB OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
