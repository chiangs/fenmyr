// The host's log in the real app. A call is a line with its name and time, a failure has its code, and a quiet call
// (one the page makes for every board or card) is a line only when it fails. An error in the page lands as page-error
// with its words and place and nothing of the page; a loop of them is held to a few. What happens outside a call (an
// error nobody caught, a process that died, a window that stopped answering) is a line, and a page whose process died
// comes back.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { checks } from './support/checks.ts';
import { readLog, until, untilLine } from './support/hostLogFile.ts';
import { launch, ROOT } from './support/launch.ts';

const version: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-hl-'));
// A check below quits this app itself, so no close() judges it; the opt-out names what the test makes the page raise.
const l = await launch({
  data,
  pageErrors: {
    allow:
      /^(page boom 7421|Unexpected token 'S', "SECRET NOT|Cannot read properties of undefined \(reading 'id'\)|rejected 3318|That vault is not connected\.)/,
    why: 'the test throws, rejects and parses badly on the page on purpose, to see each logged',
  },
});
const { page, app } = l;
const c = checks();
// a note's words, which must never reach the log
const SECRET = 'SECRET NOTE TEXT 5521';
const vault = path.join(data, 'vault');
fs.cpSync(path.join(ROOT, 'tests', 'sample-vault'), vault, { recursive: true });

await c.check('the app says which build it is, once, as it starts', async () => {
  const start = await untilLine(data, 'start', x => x.kind === 'start');
  assert.strictEqual(start.version, version);
  assert.deepStrictEqual(
    Object.keys(start),
    ['t', 'kind', 'version', 'commit', 'changes', 'install', 'platform', 'arch', 'electron', 'chrome'],
    'the start line is the build and what it runs on',
  );
});

await c.check('a call is a line with its name and how long it took', async () => {
  await page.evaluate(() => Fenmyr.version());
  const ok = await untilLine(data, 'version', x => x.op === 'version');
  assert.deepStrictEqual(Object.keys(ok), ['t', 'kind', 'op', 'ms']);
  assert.strictEqual(ok.kind, 'op');
  assert(typeof ok.ms === 'number' && ok.ms >= 0 && ok.ms < 2000, `ms ${ok.ms}`);
});

// The words of a plain failure stay out (they can name a file); a code with the app's own words keeps them. The vault
// and its note are only in the call's arguments, which the line never holds.
await c.check('a failure has its code, and its words only when they are the app’s own', async () => {
  await page.evaluate(async vault => {
    const v = await Fenmyr.vaultAdd(vault);
    await Fenmyr.vaultNote(v.id, 'Reading/Gone.md', ['']).catch(() => null);
    await Fenmyr.vaultNote('no-such-vault', 'Reading/Cloudberries.md', ['']).catch(() => null);
    window.fenmyrHost?.post({ id: 777001, op: 'nope', args: {} });
  }, vault);
  const missing = await untilLine(data, 'a missing note', x => x.op === 'vaultNote' && x.code === 'missing');
  assert.deepStrictEqual(missing, {
    t: missing.t,
    kind: 'op',
    op: 'vaultNote',
    ms: missing.ms,
    code: 'missing',
    message: 'That note is not in the vault.',
  });
  const plain = await untilLine(data, 'a plain failure', x => x.op === 'vaultNote' && x.code === 'failed');
  assert.deepStrictEqual(Object.keys(plain), ['t', 'kind', 'op', 'ms', 'code', 'error', 'at']);
  assert.strictEqual(plain.error, 'Error');
  assert.match(String(plain.at), /main\.cjs:\d+:\d+$/);
  const unknown = await untilLine(data, 'an unknown op', x => x.op === 'nope');
  assert.deepStrictEqual({ ...unknown, t: 0, ms: 0 }, { t: 0, kind: 'op', op: 'nope', ms: 0, code: 'unknown-op' });
});

await c.check('a call the page makes for every board or card leaves no line when it works', async () => {
  // the page called list, load and save as it started and as it saved
  await page.evaluate(() => Fenmyr.appBuild());
  await untilLine(data, 'the call after them', x => x.op === 'appBuild');
  assert.deepStrictEqual(
    readLog(data).filter(x => x.kind === 'op' && ['list', 'load', 'save', 'log'].includes(String(x.op))),
    [],
  );
});

await c.check('the page logs nothing while it works', async () => {
  assert.deepStrictEqual(
    readLog(data).filter(x => x.kind === 'page-error'),
    [],
  );
});

// A script error, a JSON error that quotes the text that didn't parse (here a note's), a rejection, and a bridge call
// nobody caught: each is a line with the words, where and a few frames, and nothing of the page.
await c.check('an error in the page is a line with its words and place, and nothing of the page', async () => {
  await page.evaluate(secret => {
    window.__fenmyr.board.cards.push({ id: 'hl-note', type: 'note', x: 0, y: 0, w: 220, h: 140, body: secret });
    setTimeout(() => {
      throw new Error('page boom 7421');
    }, 0);
    setTimeout(() => JSON.parse(secret), 0);
    // the app's own code, called with nothing to draw
    setTimeout(() => Reflect.apply(window.__fenmyr.renderCard, undefined, []), 0);
    setTimeout(() => void Promise.reject(new Error('rejected 3318')), 0);
    // its words came from the host and may name a file, so only its code is kept
    void Fenmyr.vaultNote('no-such-vault', 'Reading/Cloudberries.md', ['']);
  }, SECRET);
  const boom = await untilLine(data, 'page boom', x => x.kind === 'page-error' && String(x.message).includes('boom'));
  assert.strictEqual(boom.event, 'error');
  assert.strictEqual(boom.message, 'Error: page boom 7421');
  assert(typeof boom.line === 'number' && boom.line > 0);
  // a script the test ran has no file of its own; the app's own code has one, and its frames name files and lines
  const own = await untilLine(data, 'an error in the app', x => x.kind === 'page-error' && x.source === 'app.js');
  assert.deepStrictEqual(Object.keys(own), ['t', 'kind', 'event', 'message', 'source', 'line', 'col', 'stack']);
  assert.match(String(own.message), /^TypeError: /);
  assert(typeof own.line === 'number' && own.line > 0 && typeof own.col === 'number');
  assert.match(String(own.stack), /^\S+ app\.js:\d+:\d+/);
  assert(!String(own.stack).includes('/'), 'a stack names files, not folders');
  const json = await untilLine(
    data,
    'a JSON error',
    x => x.kind === 'page-error' && String(x.message).includes('JSON'),
  );
  assert.strictEqual(json.message, 'SyntaxError: Unexpected token \'S\', "…" is not valid JSON');
  const rejected = await untilLine(
    data,
    'a rejection',
    x => x.event === 'rejection' && String(x.message).includes('3318'),
  );
  assert.strictEqual(rejected.message, 'Error: rejected 3318');
  const bridge = await untilLine(data, 'a rejected call', x => x.event === 'rejection' && x.code === 'failed');
  assert.strictEqual(bridge.message, undefined, 'a call that failed with words from outside is logged by its code');
  // the host has written all of it once it has answered a call made after
  await page.evaluate(() => Fenmyr.caelestia());
  await untilLine(data, 'the call after them', x => x.op === 'caelestia');
  const text = fs.readFileSync(path.join(data, 'fenmyr', 'logs', 'fenmyr.log'), 'utf8');
  for (const leak of [SECRET, 'SECRET', 'Cloudberries', 'Gone.md', vault, 'My first board'])
    assert(!text.includes(leak), `the log holds ${leak}`);
  // the errors the test threw on purpose reached the test's own page too
  assert(l.errors.some(e => e.includes('page boom 7421')));
});

// A real uncaught exception brings up Electron's error box, which a headless run can't show, so the monitor that
// Electron's own handler sits beside is told of one by hand. A rejection nobody handled is real.
await c.check('an error nobody caught in the host is a line', async () => {
  await app.evaluate(() => {
    process.emit('uncaughtExceptionMonitor', new Error('host boom 9'), 'uncaughtException');
    void Promise.reject(new Error('host rejection 4'));
  });
  const uncaught = await untilLine(data, 'uncaught', x => x.kind === 'uncaught');
  assert.deepStrictEqual(Object.keys(uncaught), ['t', 'kind', 'origin', 'error', 'message', 'stack']);
  assert.strictEqual(uncaught.origin, 'uncaughtException');
  assert.strictEqual(uncaught.message, 'host boom 9');
  const unhandled = await untilLine(data, 'unhandled rejection', x => x.kind === 'unhandled-rejection');
  assert.strictEqual(unhandled.message, 'host rejection 4');
});

await c.check('a process that died and a window that stopped answering are lines', async () => {
  await app.evaluate(({ app, BrowserWindow }) => {
    app.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed', exitCode: 139, name: 'GPU' });
    BrowserWindow.getAllWindows()[0]?.emit('unresponsive');
    BrowserWindow.getAllWindows()[0]?.emit('responsive');
  });
  const child = await untilLine(data, 'a child process gone', x => x.kind === 'child-gone');
  assert.deepStrictEqual(
    { ...child, t: 0 },
    { t: 0, kind: 'child-gone', processType: 'GPU', reason: 'crashed', exitCode: 139, name: 'GPU' },
  );
  await untilLine(data, 'the window answering again', x => x.kind === 'responsive');
  const order = readLog(data)
    .map(x => x.kind)
    .filter(k => k === 'unresponsive' || k === 'responsive');
  assert.deepStrictEqual(order, ['unresponsive', 'responsive']);
});

await c.check('a page whose process died is logged, and comes back', async () => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.webContents.forcefullyCrashRenderer());
  const gone = await untilLine(data, 'the page crashed', x => x.kind === 'render-gone');
  assert(gone.reason === 'crashed' || gone.reason === 'killed', String(gone.reason));
  assert.strictEqual(gone.reloaded, true);
  // the test's own page is marked crashed for good, so the window is asked from the host. A page that was never
  // reloaded never answers, so each ask gives up after a second.
  const cardsDrawn = () =>
    Promise.race([
      app
        .evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]?.webContents.executeJavaScript(
            'document.querySelectorAll("#cards .card").length',
          ),
        )
        .catch(() => 0),
      pause(1000, 0),
    ]);
  await until('the page is drawn again', async () => (await cardsDrawn()) > 0);
});

await c.check('the app logs its quit, so a start with none after it is a crash', async () => {
  await app.close();
  // a call still on its way when the window closes can be answered after it
  const kinds = readLog(data).map(x => x.kind);
  assert(kinds.lastIndexOf('quit') > kinds.lastIndexOf('start'), 'a quit follows the start');
});

await c.check('a loop of errors fills a few lines and no more', async () => {
  const loop = await launch({
    pageErrors: {
      allow: /^loop \d+$/,
      why: 'the test throws sixty errors on the page on purpose, to see how many reach the log',
    },
  });
  await loop.page.evaluate(() => {
    for (let i = 0; i < 60; i++)
      setTimeout(() => {
        throw new Error(`loop ${i}`);
      }, 0);
    setTimeout(() => {
      Reflect.set(window, 'loopEnded', true);
    }, 0);
  });
  await loop.page.waitForFunction(() => Reflect.get(window, 'loopEnded'));
  await loop.page.evaluate(() => Fenmyr.version());
  await untilLine(loop.data, 'the call after the loop', x => x.op === 'version');
  const sent = readLog(loop.data).filter(x => x.kind === 'page-error');
  assert(sent.length >= 10 && sent.length <= 11, `${sent.length} of 60 errors reached the log`);
  await loop.close();
});

fs.rmSync(data, { recursive: true, force: true });
c.done();
console.log('HOST LOG APP OK');
