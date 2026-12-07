// A change made in the last 400 ms is in the board file when the window closes or Ctrl+Q quits: the host holds the first
// close while the page writes (#677). A write that fails, or a page that never answers, still lets the app exit within a
// few seconds, and a reload is not a close.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from './support/launch.ts';

const at = { r: 0 };
const card = (id: string, x: number) => ({ id, type: 'note', x, y: 100, w: 220, h: 120, ...at, text: id });
const board = {
  id: 'b',
  name: 'B',
  cards: [card('n1', 100), card('n2', 400), card('n3', 700)],
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
};

// the app closing is the test's own subject, so each case has a folder of its own that survives it
async function inFreshApp(run: (l: Awaited<ReturnType<typeof launch>>, file: string) => Promise<void>) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-flush-'));
  const l = await launch({ boards: [board], open: 'b', data });
  let exited = false;
  l.app.on('close', () => {
    exited = true;
  });
  try {
    await run(l, path.join(data, 'fenmyr', 'boards', 'b.json'));
  } finally {
    if (!exited) l.app.process().kill('SIGKILL');
    fs.rmSync(data, { recursive: true, force: true });
  }
}

const ids = (file: string): string[] =>
  JSON.parse(fs.readFileSync(file, 'utf8')).cards.map((c: { id: string }) => c.id);
const remove = async (l: Awaited<ReturnType<typeof launch>>, id: string) => {
  await l.page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
  await l.page.keyboard.press('Delete');
};

async function closeWindow() {
  await inFreshApp(async (l, file) => {
    await l.page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved');
    const gone = l.app.waitForEvent('close');
    await remove(l, 'n1');
    await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close()).catch(() => {});
    await gone;
    assert.deepStrictEqual(ids(file), ['n2', 'n3'], 'closing the window straight after a change: the file has it');
  });
}

async function quit() {
  await inFreshApp(async (l, file) => {
    await l.page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved');
    const gone = l.app.waitForEvent('close');
    await remove(l, 'n2');
    // Playwright's keyboard reaches the page without passing the window's before-input-event, where Ctrl+Q is taken, so the
    // key is sent the way the system sends it
    await l.app
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]?.webContents.sendInputEvent({
          type: 'keyDown',
          keyCode: 'q',
          modifiers: ['control'],
        }),
      )
      .catch(() => {});
    await gone;
    assert.deepStrictEqual(ids(file), ['n1', 'n3'], 'Ctrl+Q straight after a change: the file has it');
  });
}

async function writeFails() {
  await inFreshApp(async (l, file) => {
    await l.page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved');
    // the write goes through a temporary file, so a folder there makes every write fail
    fs.mkdirSync(`${file}.tmp`);
    const gone = l.app.waitForEvent('close');
    await remove(l, 'n3');
    const started = Date.now();
    await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close()).catch(() => {});
    await gone;
    assert.ok(
      Date.now() - started < 3000,
      `a write that fails doesn't hold the app: it exited after ${Date.now() - started} ms`,
    );
    assert.deepStrictEqual(ids(file), ['n1', 'n2', 'n3'], 'and the file is as it was');
  });
}

async function reload() {
  await inFreshApp(async l => {
    await l.page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved');
    await remove(l, 'n1');
    await l.page.reload();
    await l.page.waitForFunction(() => window.__fenmyr?.curBoard());
    assert.strictEqual(
      await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
      1,
      'a reload leaves the window open',
    );
    assert.strictEqual(await l.page.locator('#cards .card').first().isVisible(), true, 'with the board on show');
    assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  });
}

await closeWindow();
await quit();
await writeFails();
await reload();
console.log('CLOSE FLUSH OK');
