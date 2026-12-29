// Myra writing a prototype's code through a stand-in Claude Code: the files change in the prototype's folder, the
// preview shows the result, the build's block links the card it came from, her explanation comes with an Undo that
// puts the folder back without touching what's staged, the header says Building until the build ends, a selection left
// out of the request reaches the builder as every card, and a change outside the folder is reported on the block.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eventually } from './support/eventually.ts';
import { textIfThere } from './support/fileText.ts';
import { launch } from './support/launch.ts';
import { fromGitMenu } from './support/prototype.ts';
import { quiet } from './support/settled.ts';
import { standIn } from './support/standIn.ts';
import { storedBoard } from './support/storedBoard.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-build-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
git('init', '-q', '-b', 'main');
// linking a repo makes sure git knows who commits
git('config', 'user.name', 'Ann Lee');
git('config', 'user.email', 'ann@example.com');
fs.mkdirSync(path.join(repo, 'prototypes'));
fs.writeFileSync(path.join(repo, 'prototypes', 'design.md'), 'Buttons are always mint.\n');

const bin = path.join(work, 'bin');
fs.mkdirSync(bin);
// a stand-in for Claude Code: for a build it writes App.tsx where it's run (and, when asked, a file outside), then
// reports it the way stream-json does; Myra's ordinary questions just get a short reply
// the script is read by a shell, which takes a backslash in a path for its own
const here = work.replaceAll('\\', '/');
standIn(
  bin,
  'claude',
  'sh',
  `prompt=$(cat)
case "$*" in
  *stream-json*)
    printf '%s' "$prompt" > ${here}/prompt.txt; printf '%s\\n' "$@" > ${here}/args.txt
    seen=''; for a in "$@"; do [ "$seen" = 1 ] && ls "$a" > ${here}/pictures.txt && echo "$a" > ${here}/picture-dir.txt; seen=''; [ "$a" = --add-dir ] && seen=1; done
    echo 'export function App() { return <h1>Built by Myra</h1>; }' > src/App.tsx
    case "$prompt" in *OUTSIDE*) echo stray > ../../stray.txt ;; esac
    case "$prompt" in *SLOW*) sleep 3 ;; esac
    echo '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Write","input":{"file_path":"'"$(pwd -W 2>/dev/null || pwd)"'/src/App.tsx"}}]}}'
    printf '%s\\n' '{"type":"result","is_error":false,"result":"I built the heading from your Checkout note.\\nCARDS: src/App.tsx=n1"}' ;;
  *)
    case "$prompt" in
      *BUILD-ALL*) echo '{"type":"result","is_error":false,"result":"{\\"say\\": \\"On it.\\", \\"build\\": {\\"request\\": \\"Build every card.\\"}}"}' ;;
      *) echo '{"type":"result","is_error":false,"result":"{\\"say\\": \\"ok\\"}"}' ;;
    esac ;;
esac
`,
);
// first on PATH, and there before Fenmyr starts, since Fenmyr remembers where it found Claude Code
const l = await launch({ env: { PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` } });
const { page } = l;
const lastMyra = () =>
  page.evaluate(() => [...document.querySelectorAll('#mcList .mc-msg.myra')].map(m => m.textContent ?? '').join(' | '));
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (await check()) return;
    await quiet(page, { motion: false });
  }
  assert.fail(`${what}: ${await lastMyra()}`);
};
const build = (request: string) =>
  page.evaluate(r => window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: r } }, 'build it'), request);

try {
  const home = await page.evaluate(() => window.__fenmyr.curBoard().id);
  const dir = await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
    const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Checkout', stack: 'react' });
    await window.Fenmyr.save({
      id: 'pb',
      name: 'Checkout',
      folder: 'pf',
      kind: 'prototype',
      proto,
      cards: [
        { id: 'n1', type: 'note', x: 0, y: 0, w: 220, h: 120, body: 'Checkout: show the total first' },
        {
          id: 'i1',
          type: 'image',
          x: 300,
          y: 0,
          w: 100,
          h: 100,
          src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        },
        {
          id: 'k1',
          type: 'drawing',
          x: 450,
          y: 0,
          w: 40,
          h: 40,
          pts: [
            [0, 0],
            [20, 30],
          ],
          ow: 40,
          oh: 40,
        },
      ],
      wires: [],
      tray: [],
    });
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('pb');
    return proto.dir;
  }, repo);
  const app = path.join(repo, dir, 'src/App.tsx');
  git('add', '-A');
  git('commit', '-qm', 'start');
  fs.writeFileSync(path.join(repo, 'staged.txt'), 'mine');
  git('add', 'staged.txt');
  const starter = fs.readFileSync(app, 'utf8');

  await build('Make the Checkout heading.');
  await until(
    async () => /I built the heading from your Checkout note/.test(await lastMyra()),
    'her explanation arrives',
  );
  assert.doesNotMatch(await lastMyra(), /CARDS:/, 'the builder’s card line stays out of the chat');
  // the build's block, with the card its code came from, then her explanation with its buttons; her line between them
  // that asks for the name of the stroke on the board is not one of the two (tests/sketchAsk.ts has it)
  const buttons = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#mcList .mc-msg.myra')]
        .filter(m => !/sketch(es)? without/.test(m.firstChild?.textContent ?? ''))
        .slice(-2)
        .map(m => [...m.querySelectorAll('button')].map(b => b.textContent)),
    );
  const built = await buttons();
  assert.deepStrictEqual(
    built,
    [['↗ Checkout: show the total first'], ['Undo this build', 'Explain the code', 'Commit']],
    'Myra links the code back to the card it came from',
  );
  await quiet(page, { motion: false });
  await page.evaluate(id => window.__fenmyr.openBoard(id), home);
  await quiet(page, { motion: false });
  await page.evaluate(() => window.__fenmyr.openBoard('pb'));
  await until(async () => (await lastMyra()).includes('I built the heading'), 'the prototype opens again');
  await quiet(page, { motion: false });
  assert.deepStrictEqual(await buttons(), built, 'Commit, Undo and the card button are back after opening it again');
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await page.locator('#mcList button', { hasText: '↗ Checkout' }).last().click();
  assert.deepStrictEqual(await page.evaluate(() => window.__fenmyr.sel), ['n1'], 'her card button selects it');
  const sources = () => JSON.stringify(storedBoard(l.data, 'pb').proto.sources);
  await until(
    async () => sources() === JSON.stringify({ 'src/App.tsx': ['n1'] }),
    'the board keeps which card each file came from',
  );
  await until(
    async () => (await page.textContent('#pr-code .pc-from')) === 'From the boardCheckout: show the total first',
    'the code pane shows the card a file came from',
  );
  await page.click('#pr-code .pc-card');
  assert.deepStrictEqual(await page.evaluate(() => window.__fenmyr.sel), ['n1'], 'and a click selects it on the board');
  assert.match(fs.readFileSync(app, 'utf8'), /Built by Myra/, 'the code is written in the prototype’s folder');
  const prompt = fs.readFileSync(path.join(work, 'prompt.txt'), 'utf8');
  assert.match(prompt, /Make the Checkout heading\./, 'the builder gets the request');
  assert.match(prompt, /Checkout: show the total first/, 'and the cards');
  assert.match(prompt, /Buttons are always mint\./, 'and design.md');
  const args = fs.readFileSync(path.join(work, 'args.txt'), 'utf8').split('\n'),
    settings = JSON.parse(args.find(a => a.startsWith('{')) ?? '{}'),
    mode = args.indexOf('--permission-mode');
  assert.deepStrictEqual(
    args.slice(mode, mode + 9),
    [
      '--permission-mode',
      'acceptEdits',
      '--tools',
      'Read,Write,Edit,MultiEdit,Glob,Grep',
      '--allowedTools',
      'Read,Write,Edit,MultiEdit,Glob,Grep',
      '--disallowedTools',
      'Bash,WebFetch,WebSearch,Task',
      '--strict-mcp-config',
    ],
    'the builder is offered its file tools alone and no MCP servers, and may edit with them',
  );
  assert.deepStrictEqual(
    settings.permissions,
    { blockWritesOutsideWorkingDirectories: true, blockReadsOutsideWorkingDirectories: true },
    'the builder’s file tools may read and write only in the prototype’s folder and its pictures',
  );
  assert.match(prompt, /Build only the product itself\./, 'and that the preview holds only the product');
  assert.deepStrictEqual(
    fs.readFileSync(path.join(work, 'pictures.txt'), 'utf8').trim().split('\n'),
    ['1.png', '2.png'],
    'and pictures of the image and the drawing',
  );
  assert.match(prompt, /PICTURES OF THEM[\s\S]*1\.png \(image /, 'named in its instructions');
  assert.ok(
    !fs.existsSync(fs.readFileSync(path.join(work, 'picture-dir.txt'), 'utf8').trim()),
    'which are gone after the build',
  );
  const frame = page.frameLocator('#pr-preview iframe');
  await until(
    async () =>
      (await frame
        .locator('h1')
        .textContent()
        .catch(() => '')) === 'Built by Myra',
    'the preview shows it',
  );
  assert.match(
    await page.evaluate(() => document.querySelector('.pc-text')?.textContent ?? ''),
    /Built by Myra|<!doctype/i,
  );

  await page.locator('#mcList .m-acts button', { hasText: 'Undo this build' }).last().click();
  await until(async () => textIfThere(app) === starter, 'Undo puts the folder back');
  assert.strictEqual(
    git('diff', '--cached', '--name-only').trim(),
    'staged.txt',
    'what was staged stays staged, and only that',
  );

  await build('Make the Checkout heading. Then more.');
  await until(async () => (await lastMyra()).split('I built the heading').length === 3, 'a second build');
  const tapMyra = (label: string) => page.locator('#mcList .m-acts button', { hasText: label }).last().click();
  await tapMyra('Commit');
  await until(
    async () =>
      /Commit 1 changed file in acme\/prototypes\/checkout to main\? Message: “Make the Checkout heading”/.test(
        await lastMyra(),
      ),
    'Myra asks before committing, in git’s terms',
  );
  assert.match(await lastMyra(), /It stays on this computer until you push/, 'and in plain words');
  await tapMyra('Commit');
  await until(async () => /Committed\./.test(await lastMyra()), 'the commit is made');
  assert.strictEqual(git('log', '-1', '--format=%s').trim(), 'Make the Checkout heading');
  assert.deepStrictEqual(
    git('show', '--name-only', '--format=', 'HEAD').trim().split('\n'),
    [`${dir}/src/App.tsx`],
    'only the prototype’s folder',
  );
  assert.strictEqual(
    git('diff', '--cached', '--name-only').trim(),
    'staged.txt',
    'what the person staged stays staged',
  );

  const bare = path.join(work, 'github.git');
  execFileSync('git', ['init', '-q', '--bare', bare]);
  git('remote', 'add', 'origin', bare);
  // coming back to the window, as from the terminal that added the remote, reads the repo again
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await page.waitForFunction(() => document.querySelector('#prGit .pg-state')?.textContent?.endsWith('Not pushed yet'));
  await fromGitMenu(page, 'Push main to GitHub');
  await until(async () => /Push main of acme to /.test(await lastMyra()), 'Myra asks before pushing');
  await page.locator('#mcList .m-acts button.danger', { hasText: 'Push main to' }).last().click();
  await until(async () => /Pushed\./.test(await lastMyra()), 'the push is made');
  assert.strictEqual(
    execFileSync('git', ['-C', bare, 'log', '-1', '--format=%s', 'main']).toString().trim(),
    'Make the Checkout heading',
    'GitHub’s stand-in has the commit',
  );

  git('config', '--unset', 'user.name');
  git('config', '--unset', 'user.email');
  fs.writeFileSync(app, 'export const App = () => <p>one more</p>;\n');
  await page.click('#prGit [data-git="commit"]');
  await until(async () => (await lastMyra()).split('Commit 1 changed file').length === 3, 'Myra asks again');
  await tapMyra('Commit');
  await until(async () => /Git doesn’t know who is committing/.test(await lastMyra()), 'a commit git refuses says why');

  // what the header's status line shows, without what only a screen reader hears
  const status = () =>
    page.evaluate(() => {
      const s = document.getElementById('mcStatus');
      return (s?.textContent ?? '').replace(s?.querySelector('.mc-heard')?.textContent ?? '', '');
    });
  await build('SLOW heading.');
  await until(async () => (await status()).startsWith('Building'), 'the header says she is building');
  await page.evaluate(() => window.__fenmyr.ask('Is it nearly done?'));
  assert.match(await lastMyra(), /\| ok$/, 'a question answered while the build runs');
  assert.match(await status(), /^Building/, 'leaves Building in the header');
  assert.strictEqual(
    await page.textContent('#mcStatus [role="status"]'),
    'Building',
    'screen readers hear Building, not each file it writes',
  );
  await until(async () => (await lastMyra()).split('I built the heading').length === 4, 'the slow build ends');
  await eventually(status, 'Ready', { label: 'the header once the slow build has ended' });

  await page.evaluate(() => {
    window.__fenmyr.selectOnly(['n1']);
    window.__fenmyr.applyToolbar();
  });
  await page.click('#mcSees [data-chip="sel"] .mcs-x');
  await page.evaluate(() => window.__fenmyr.ask('BUILD-ALL'));
  await until(async () => (await lastMyra()).split('I built the heading').length === 5, 'a build asked for in words');
  assert.deepStrictEqual(await page.evaluate(() => window.__fenmyr.sel), ['n1'], 'the card stays selected');
  assert.match(
    fs.readFileSync(path.join(work, 'prompt.txt'), 'utf8'),
    /"id":"k1"/,
    'and with the selection left out the builder reads every card',
  );

  await build('OUTSIDE this time.');
  await until(
    async () =>
      /Also changed outside this prototype: stray\.txt\. Undo this build won’t put that back\./.test(await lastMyra()),
    'a change outside the folder is reported',
  );
  const shot = await page.evaluate(() => window.Fenmyr.captureArea({ x: 0, y: 0, w: 40, h: 30 }));
  assert.match(shot, /^data:image\/png;base64,/, 'a wireframe can be captured as it looks');
  assert.deepStrictEqual(l.errors, []);
  console.log('BUILD OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
