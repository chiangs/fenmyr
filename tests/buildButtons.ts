// The buttons under Myra's build lines once they are stored: after two builds only the newest build's Undo this build
// and Commit show, and Undo puts back only that build; Commit and Undo this build show only on the prototype they
// built; and a reply that opens a new prototype doesn't take what it changed on the old board with it.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { replyBoard } from './fixtures/boards.ts';
import { textIfThere } from './support/fileText.ts';
import { launch, settle } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-build-buttons-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(path.join(repo, 'prototypes'), { recursive: true });
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
git('init', '-q', '-b', 'main');
git('config', 'user.name', 'Ann Lee');
git('config', 'user.email', 'ann@example.com');
fs.writeFileSync(path.join(repo, 'prototypes', 'design.md'), 'x\n');
const bin = path.join(work, 'bin');
fs.mkdirSync(bin);
// a stand-in for Claude Code whose builds are numbered
fs.writeFileSync(
  path.join(bin, 'claude'),
  `#!/bin/sh
case "$*" in
  *stream-json*)
    n=$(cat ${work}/n 2>/dev/null || echo 0); n=$((n+1)); echo $n > ${work}/n
    echo "export function App() { return <h1>Build $n</h1>; }" > src/App.tsx
    echo '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Write","input":{"file_path":"'"$PWD"'/src/App.tsx"}}]}}'
    printf '%s\\n' '{"type":"result","is_error":false,"result":"I built it.\\nCARDS: src/App.tsx=n1"}' ;;
  *) echo '{"type":"result","is_error":false,"result":"{\\"say\\": \\"ok\\"}"}' ;;
esac
`,
  { mode: 0o755 },
);

const l = await launch({
  boards: [replyBoard('one', 'One')],
  open: 'one',
  env: { PATH: `${bin}:${process.env.PATH ?? ''}` },
});
const { page } = l;
const rowsOf = (text: string) =>
  page.evaluate(
    text =>
      [...document.querySelectorAll('#mcList .mc-msg.myra')]
        .filter(m => m.firstChild?.textContent === text)
        .map(m => [...m.querySelectorAll('.m-acts button')].map(b => b.textContent ?? '')),
    text,
  );
const builtRows = () => rowsOf('I built it.');
const until = async (check: () => Promise<boolean>, what: string, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await quiet(page, { motion: false });
  }
  assert.fail(`${what}: ${JSON.stringify(await builtRows())}`);
};
const built = async (n: number) => {
  await until(async () => (await builtRows()).length === n, `build ${n} lands`);
  await settle(page, { motion: false });
};
const build = (request: string) =>
  page.evaluate(r => window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: r } }, 'build it'), request);
const open = async (id: string) => {
  await quiet(page, { motion: false });
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await settle(page, { motion: false });
  await page.evaluate(() => {
    if (!document.getElementById('myra')?.classList.contains('chat')) document.getElementById('mPill')?.click();
  });
  await settle(page, { motion: false });
};
const reopen = async (id: string) => {
  await open(id === 'one' ? 'pb' : 'one');
  await open(id);
};
const tap = (label: string) => page.locator('#mcList .m-acts button', { hasText: label }).last().click();
const fileOf = (id: string) => JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));

try {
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
      cards: [{ id: 'n1', type: 'note', x: 0, y: 0, w: 220, h: 120, body: 'Checkout: show the total first' }],
      wires: [],
      tray: [],
      // builds from before they were named, with a Commit that doesn't name its build either
      chat: ['aaa', 'bbb'].map((snapshot, t) => ({
        who: 'myra',
        text: 'An older build.',
        t,
        acts: [
          { kind: 'commit', board: 'pb', message: 'Older' },
          { kind: 'buildUndo', board: 'pb', snapshot },
        ],
      })),
    });
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('pb');
    return proto.dir;
  }, repo);
  const app = path.join(repo, dir, 'src/App.tsx');
  git('add', '-A');
  git('commit', '-qm', 'start');

  await open('pb');
  assert.deepStrictEqual(
    await rowsOf('An older build.'),
    [[], ['Commit', 'Undo this build']],
    'a prototype from before builds were named shows only the newest Commit and Undo in its chat',
  );
  await build('First build.');
  await built(1);
  await reopen('pb');
  assert.deepStrictEqual(await rowsOf('An older build.'), [[], []], 'and none of them once a new build starts');
  await build('Second build.');
  await built(2);
  await reopen('pb');
  await built(2);
  assert.deepStrictEqual(
    await builtRows(),
    [[], ['Undo this build', 'Explain the code', 'Commit']],
    'after two builds only the newest one’s Undo and Commit show',
  );

  await tap('Commit');
  await until(async () => (await page.textContent('#mcList'))?.includes('Message: “Second build”') ?? false, 'asks');
  await tap('Not now');
  await reopen('pb');
  assert.deepStrictEqual(
    await builtRows(),
    [[], ['Undo this build', 'Explain the code']],
    'Commit then Not now keeps that build’s Undo and Explain the code, and only the Commit goes',
  );
  await tap('Undo this build');
  await until(async () => textIfThere(app)?.includes('Build 1') ?? false, 'Undo puts back the last build');
  assert.match(fs.readFileSync(app, 'utf8'), /Build 1/, 'and only the last build');

  await open('one');

  const made = await page.evaluate(() =>
    window.__fenmyr.applyMyra(
      { say: 'Made it.', add: [{ body: 'On board one' }], newPrototype: { name: 'Shop', project: 'Acme' } },
      'q',
    ),
  );
  await settle(page, 1200);
  const now = await page.evaluate(() => window.__fenmyr.curBoard());
  assert.strictEqual(now.kind, 'prototype', 'the reply opens the new prototype');
  assert.ok(made, 'and is applied');
  const line = now.chat?.find(m => m.text === 'Made it.');
  assert.ok(line, 'her line lands on the new prototype');
  assert.deepStrictEqual(line.acts ?? [], [], 'without what the reply changed on board one');
  assert.ok(
    fileOf('one').cards.some((c: { body?: string }) => c.body === 'On board one'),
    'which board one keeps',
  );
  assert.deepStrictEqual(l.errors, []);
  console.log('BUILD BUTTONS OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
