// The app tests/bridgeFuzz.ts calls wrongly, and everything a call may name. What the host would do outside is stood in
// for: Claude Code, gh, npm and whisper.cpp are scripts that only say what they were asked, git finds GitHub in a folder
// here, the dialogs and the shell answer for themselves, pages and pictures come from a server on this machine, and
// updates are the preview's, so a call that goes through reaches nothing but this folder.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { writeStandIns } from '../smoke/standIns.ts';
import { LONG, LONG_LENGTH, type Valid } from './fuzzInputs.ts';
import { launch, ROOT } from './launch.ts';
import { assertNoStrayPageErrors } from './pageErrors.ts';
import { silentWav } from './silentWav.ts';
import { board, manifestFor } from './zipKit.ts';

/** How long a call may take before it counts as never answered. */
export const LIMIT_MS = 10_000;

export type Reply =
  | { state: 'none'; ms: number }
  | { state: 'ok'; ms: number; value?: unknown }
  | { state: 'refused'; ms: number; code: unknown; message: unknown };

// A call as the page posts it, and what the host answered. The page swaps LONG for a very long string.
async function post(page: Page, id: number, op: string, args: unknown, keep: boolean): Promise<Reply> {
  const r = await page.evaluate(
    ([id, op, args, limit, long, length, keep]) =>
      new Promise<{ state: 'none' | 'ok' | 'refused'; ms: number; code?: unknown; message?: unknown; value?: unknown }>(
        res => {
          const before = window.__fenmyrReply,
            started = performance.now(),
            fill = (v: unknown) => (v === long ? 'x'.repeat(Number(length)) : v);
          const sent =
            typeof args === 'object' && args !== null && !Array.isArray(args)
              ? Object.fromEntries(Object.entries(args).map(([k, v]) => [k, fill(v)]))
              : args;
          const timer = setTimeout(() => {
            window.__fenmyrReply = before;
            res({ state: 'none', ms: performance.now() - started });
          }, Number(limit));
          window.__fenmyrReply = (i, ok, value) => {
            if (i !== id) return before?.(i, ok, value);
            clearTimeout(timer);
            window.__fenmyrReply = before;
            const ms = performance.now() - started;
            if (ok) return res({ state: 'ok', ms, ...(keep ? { value } : {}) });
            const failure = typeof value === 'object' && value !== null ? value : {};
            res({ state: 'refused', ms, code: Reflect.get(failure, 'code'), message: Reflect.get(failure, 'message') });
          };
          window.fenmyrHost?.post({ id, op, args: sent });
        },
      ),
    [id, op, args, LIMIT_MS, LONG, LONG_LENGTH, keep] as const,
  );
  if (r.state === 'refused') return { state: 'refused', ms: r.ms, code: r.code, message: r.message };
  return r.state === 'ok' ? { state: 'ok', ms: r.ms, value: r.value } : { state: 'none', ms: r.ms };
}

const ghScript = (data: string) => `#!/bin/sh
echo "$@" >> "${data}/gh.log"
case "$1 $2" in
"auth status") echo '{"hosts":{}}';;
"auth login") echo "! First copy your one-time code: ABCD-1234";;
"api user/repos"*) echo '[{"owner":"fuzz","name":"fuzz","private":true}]';;
"repo clone") git init -q "$4";;
*) echo "gh: this is a stand-in" >&2; exit 1;;
esac
`;

export async function startWorld(opNames: string[]) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-fuzz-'));
  process.once('exit', () => process.env.KEEP || fs.rmSync(data, { recursive: true, force: true }));
  const out = path.join(data, 'out');
  fs.mkdirSync(out);
  const bin = path.join(data, '.local/bin');
  const { whisper, model } = writeStandIns(data);
  fs.writeFileSync(path.join(bin, 'gh'), ghScript(data), { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'npm'), `#!/bin/sh\necho "$@" >> "${data}/npm.log"\n`, { mode: 0o755 });

  const server = http.createServer((req, res) => {
    const ok = (type: string, body: string | Buffer) => res.writeHead(200, { 'content-type': type }).end(body);
    if (req.url === '/page')
      ok('text/html', '<title>Fuzz page</title><meta property="og:description" content="Words">');
    else if (req.url === '/pic.png') ok('image/png', Buffer.alloc(300, 1));
    else res.writeHead(404).end('no');
  });
  await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
  const address = server.address(),
    base = `http://127.0.0.1:${address && typeof address === 'object' ? address.port : 0}`;

  const github = path.join(data, 'github');
  execFileSync('git', ['init', '-q', '--bare', path.join(github, 'fuzz', 'fuzz.git')]);

  const l = await launch({
    data,
    env: {
      PATH: `${bin}:${process.env.PATH ?? ''}`,
      FENMYR_WHISPER_BIN: whisper,
      FENMYR_WHISPER_MODEL: model,
      FENMYR_PREVIEW_UPDATE: '1',
      // git's address for GitHub is a folder here, holding the one repo a call that is right names
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: `url.${github}/.insteadOf`,
      GIT_CONFIG_VALUE_0: 'https://github.com/',
    },
  });
  const { app, page } = l;
  let crashed: string | null = null;
  page.on('crash', () => {
    crashed ??= 'the page crashed';
  });
  app.on('close', () => {
    crashed ??= 'the app closed';
  });

  // The dialogs turn away or answer with a file of their own, and nothing is opened, shown or revealed. Each counts how
  // often it was asked, so the summary shows the stand-ins were reached.
  await app.evaluate(({ dialog, shell }, out) => {
    const asked = { revealed: 0, opened: 0, trashed: 0, links: 0, openers: 0, savers: 0 };
    Reflect.set(globalThis, '__asked', asked);
    shell.showItemInFolder = () => {
      asked.revealed++;
    };
    shell.openPath = async () => {
      asked.opened++;
      return '';
    };
    shell.trashItem = async () => {
      asked.trashed++;
    };
    shell.openExternal = async () => {
      asked.links++;
    };
    dialog.showOpenDialog = async () => {
      asked.openers++;
      return { canceled: true, filePaths: [] };
    };
    dialog.showSaveDialog = async () => {
      asked.savers++;
      return { canceled: false, filePath: `${out}/fuzz.bin` };
    };
  }, out);

  let seq = 7_000_000;
  const ask = (op: string, args: unknown, keep = false) => post(page, ++seq, op, args, keep);
  async function made(op: string, args: unknown) {
    const r = await ask(op, args, true);
    if (r.state !== 'ok') throw new Error(`${op} was not answered while the test set up: ${JSON.stringify(r)}`);
    return r.value;
  }

  // two repos with a prototype in the first, and a vault: what the calls name
  const repo = path.join(data, 'fuzz-repo'),
    other = path.join(data, 'fuzz-other'),
    dir = 'prototypes/fuzz-flow',
    vaultDir = path.join(data, 'fuzz-vault');
  for (const d of [repo, other]) {
    fs.mkdirSync(d);
    execFileSync('git', ['-C', d, 'init', '-q', '--initial-branch=main']);
    execFileSync('git', ['-C', d, 'config', 'user.name', 'Fuzz']);
    execFileSync('git', ['-C', d, 'config', 'user.email', 'fuzz@example.com']);
  }
  await made('protoCreate', { root: repo, name: 'Fuzz flow', stack: 'react' });
  await made('gitCommit', { root: repo, scope: { kind: 'prototype', dir }, message: 'Fuzz flow' });
  fs.cpSync(path.join(ROOT, 'tests', 'sample-vault'), vaultDir, { recursive: true });
  const added = await made('vaultAdd', { path: vaultDir });
  const vault = typeof added === 'object' && added !== null ? String(Reflect.get(added, 'id')) : '';

  // what a call that is right holds
  const values: Valid = {
    path: repo,
    root: repo,
    fromRoot: repo,
    toRoot: other,
    'ghRepoCreate.path': other,
    // a new folder, which a clone may be made in, once
    'ghRepoClone.path': path.join(data, 'fuzz-clone'),
    // the same for git's, whose one call with a flag misread goes through, so it is made where calls write
    'gitClone.path': path.join(out, 'fuzz-git-clone'),
    dir,
    scope: { kind: 'prototype', dir },
    file: 'src/App.tsx',
    rel: 'Reading/Cloudberries.md',
    url: `${base}/page`,
    'fetchImage.url': `${base}/pic.png`,
    allow: [''],
    files: ['src/App.tsx'],
    packages: ['left-pad'],
    account: '',
    // an account gh has no sign-in for, so joining a repo stops before git reaches for GitHub
    'ghRepoUse.account': 'nobody-here',
    branch: 'main',
    commit: 'HEAD',
    ext: 'webm',
    html: '<p>fuzz</p>',
    data: 'ZnV6eg==',
    email: 'fuzz@example.com',
    json: '{}',
    audio: silentWav(800),
    x: 0,
    y: 0,
    w: 200,
    h: 200,
    manifest: manifestFor(['b1']),
    boards: [board('b1')],
    ...Object.fromEntries(opNames.filter(op => op.startsWith('vault')).map(op => [`${op}.id`, vault])),
  };

  return {
    data,
    vaultDir,
    values,
    ask,
    page,
    errors: l.errors,
    crashed: () => crashed,
    /** What the stand-ins were asked, for the summary. */
    asked: () => app.evaluate(() => JSON.stringify(Reflect.get(globalThis, '__asked'))),
    async close() {
      server.close();
      await app.close().catch(() => undefined);
      // not l.close(): an app the calls brought down is already a failed check, which this must not mask
      assertNoStrayPageErrors(l.errors, undefined);
    },
    /** Notes a call that took the page down. */
    fell(why: string) {
      crashed ??= why;
    },
    folder: (name: string) => path.join(data, 'fenmyr', name),
  };
}
