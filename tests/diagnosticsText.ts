// The text Copy diagnostics puts on the clipboard, in plain Node: the build and what it runs on, the log in a fence that
// a line of backticks can't end, the oldest lines dropped first when there are too many, the log's last lines read
// across the turn to the older file, and the home folder written as ~ wherever it appears.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLog, readTail } from '../src/host/log.ts';
import { appBuildOf, detailsText } from '../src/shared/buildStamp.ts';
import { diagnosticsText, LOG_LINES, withoutHome } from '../src/shared/diagnosticsText.ts';
import { checks } from './support/checks.ts';

const FULL = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const where = { install: 'clone', platform: 'linux', arch: 'x64', electron: '44.9.1', chrome: '140.0.1' } as const;
const build = appBuildOf('1.1.0-beta.3', { commit: FULL, changes: false, builtAt: '2026-11-21T10:30:00Z' }, where);
const HOME = '/home/ada';
const at = new Date('2026-12-07T10:15:00.000Z');
const text = (log: string[], over: Partial<Parameters<typeof diagnosticsText>[0]> = {}) =>
  diagnosticsText({ build, channel: 'beta', log, home: HOME, at, ...over });
const row = (i: number) =>
  JSON.stringify({ t: `2026-12-07T10:00:${String(i % 60).padStart(2, '0')}.000Z`, kind: 'op', i });

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-diag-'));
const c = checks();

await c.check('the text is the build, what it runs on, the channel and the log in a fence', () => {
  const start = JSON.stringify({ t: '2026-12-07T10:00:00.000Z', kind: 'start', version: '1.1.0-beta.3' });
  const quit = JSON.stringify({ t: '2026-12-07T10:00:09.000Z', kind: 'quit' });
  assert.strictEqual(
    text([start, quit]),
    [
      detailsText(build),
      'Update channel: Beta',
      'Copied at 2026-12-07T10:15:00.000Z',
      '',
      'Log, 2 lines, newest last',
      '```',
      start,
      quit,
      '```',
      '',
    ].join('\n'),
  );
  assert.match(text([start]), /\nLog, 1 line, newest last\n/, 'one line is not "1 lines"');
});

await c.check('only an install made from a clone names a channel', () => {
  for (const install of ['appimage', 'mac', 'package', 'checkout'] as const)
    assert(!text([row(1)], { build: { ...build, install } }).includes('Update channel'), install);
  assert(text([row(1)], { channel: 'main' }).includes('Update channel: Every change'));
});

await c.check('an empty log says so and has no fence', () => {
  const none = text([]);
  assert(none.endsWith('\n\nThe log has no lines yet.\n'), none);
  assert(!none.includes('```'));
});

await c.check('the last 200 lines go in, newest last, and the count says how many', () => {
  const log = Array.from({ length: LOG_LINES + 30 }, (_, i) => row(i));
  const kept = text(log).split('\n```\n')[1]?.split('\n') ?? [];
  assert.strictEqual(LOG_LINES, 200);
  assert.deepStrictEqual(kept.slice(0, LOG_LINES), log.slice(-LOG_LINES), 'the newest 200, oldest of them first');
  assert(text(log).includes(`Log, ${LOG_LINES} lines, newest last`));
});

await c.check('a log too long for an issue loses its oldest lines first, and says so', () => {
  const wide = (i: number) => JSON.stringify({ kind: 'op', i, pad: 'x'.repeat(400) });
  const log = Array.from({ length: 150 }, (_, i) => wide(i));
  const out = text(log);
  const kept = (out.split('\n```\n')[1] ?? '').split('\n').filter(Boolean);
  assert(out.length < 40_000, `${out.length} characters`);
  assert(kept.length > 50 && kept.length < 150, `${kept.length} lines kept`);
  assert.deepStrictEqual(kept, log.slice(-kept.length), 'what stays is the newest, in order');
  assert(out.includes(`the last ${kept.length} lines of 150`), 'the header says some were left out');
  assert(text([wide(1)].map(l => l.repeat(100))).includes('"kind":"op"'), 'one huge line still goes in');
});

await c.check('a line with backticks in it cannot end the block', () => {
  const sneaky = '{"message":"```\\n# not a heading ````"}';
  const out = text([row(1), sneaky]);
  const fence = out.match(/\n(`+)\n\{/)?.[1] ?? '';
  assert(fence.length >= 5, `a fence of ${fence.length} backticks`);
  assert(out.endsWith(`\n${fence}\n`));
  assert.strictEqual(out.split(`\n${fence}\n`).length, 3, 'the fence appears twice, around the whole log');
});

await c.check('the home folder is ~ wherever it appears', () => {
  assert.strictEqual(withoutHome('/home/ada/.local/share/fenmyr', '/home/ada'), '~/.local/share/fenmyr');
  assert.strictEqual(withoutHome('a /home/ada/x and /home/ada', '/home/ada'), 'a ~/x and ~');
  assert.strictEqual(withoutHome('/etc/hosts', '/'), '/etc/hosts', 'the root is no home to hide');
  assert.strictEqual(withoutHome('/etc/hosts', ''), '/etc/hosts');
  const out = text([JSON.stringify({ kind: 'op', message: `ENOENT ${HOME}/boards/x.json` }), row(2)], {
    build: { ...build, electron: `${HOME}/electron` },
  });
  assert(!out.includes(HOME), 'not in the log, and not in the header either');
  assert(out.includes('ENOENT ~/boards/x.json'));
});

await c.check('the last lines come from the older file when the current one is short', () => {
  const dir = path.join(root, 'turned');
  const write = createLog(dir, 900);
  for (let i = 0; i < 40; i++) write('op', { op: 'load', ms: i });
  const names = fs.readdirSync(dir).sort();
  assert.deepStrictEqual(names, ['fenmyr.log', 'fenmyr.log.1']);
  const current = fs.readFileSync(path.join(dir, 'fenmyr.log'), 'utf8').split('\n').filter(Boolean);
  assert(current.length < 30, `${current.length} lines in the current file`);
  const tail = readTail(dir, current.length + 5);
  assert.strictEqual(tail.length, current.length + 5, 'five more come from the older file');
  assert.deepStrictEqual(tail.slice(-current.length), current);
  assert.strictEqual(JSON.parse(tail.at(-1) ?? '').ms, 39);
  const ms = tail.map(l => JSON.parse(l).ms);
  assert.deepStrictEqual(
    ms,
    ms.map((_, i) => 39 - ms.length + 1 + i),
    'one run of calls with none missing and none twice',
  );
  assert.strictEqual(readTail(dir, 3).length, 3, 'a request the current file fills reads only that');
  const older = fs.readFileSync(path.join(dir, 'fenmyr.log.1'), 'utf8').split('\n').filter(Boolean);
  assert.strictEqual(readTail(dir, 1000).length, older.length + current.length, 'asked for more, it has both whole');
});

await c.check('a log that is not there is no lines', () => {
  assert.deepStrictEqual(readTail(path.join(root, 'never-made'), LOG_LINES), []);
  const dir = path.join(root, 'blank');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'fenmyr.log'), '\n\n');
  assert.deepStrictEqual(readTail(dir, LOG_LINES), []);
});

fs.rmSync(root, { recursive: true, force: true });
c.done();
console.log('DIAGNOSTICS TEXT OK');
