// A file the host kept aside because it didn't parse (src/host/util.ts) is told of once, in Myra's bubble and in plain
// words: what it was and where it went, with Show folder to reveal the boards folder. A relaunch on the same data folder
// doesn't tell of it again, and a file kept aside since then is told of alone.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowserContext, Page } from 'playwright';
import { launch } from './support/launch.ts';

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-kept-'));
const boards = path.join(data, 'fenmyr', 'boards');
fs.mkdirSync(boards, { recursive: true });
fs.writeFileSync(path.join(boards, 'x.json.bad-1700000000000'), '{');

const bubble = (page: Page) =>
  page.evaluate(() => {
    const b = document.getElementById('mBubble');
    return {
      on: !!b?.classList.contains('on'),
      text: document.getElementById('mSay')?.textContent ?? '',
      buttons: [...(document.querySelectorAll('#mActs button') ?? [])].map(x => x.textContent ?? ''),
    };
  });
// the bubble holds Myra's own lines too, so it is the notice's words that are waited for
const told = (page: Page, words: string) =>
  page.waitForFunction(
    w =>
      document.getElementById('mBubble')?.classList.contains('on') &&
      document.getElementById('mSay')?.textContent === w,
    words,
    { polling: 50 },
  );

// the page says when the start-up asked for the list, so a relaunch that stays quiet is told from one that hasn't asked yet
const watch = async (context: BrowserContext) => {
  await context.addInitScript(() => {
    let api: Window['Fenmyr'] | undefined;
    Object.defineProperty(window, 'Fenmyr', {
      configurable: true,
      get: () => api,
      set: v => {
        api = v;
        const ask = v.keptAside;
        v.keptAside = async () => {
          const files = await ask();
          Object.assign(window, { keptAsked: true });
          return files;
        };
      },
    });
  });
};
const asked = async (page: Page) => {
  await page.waitForFunction(() => 'keptAsked' in window, undefined, { polling: 50 });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
};
const opts = { data, prepare: watch };

try {
  const first = await launch(opts);
  await told(first.page, "A board file couldn't be read, so it was kept aside in the boards folder.");
  assert.deepStrictEqual(
    (await bubble(first.page)).buttons,
    ['Show folder', 'Dismiss'],
    'the notice offers Show folder',
  );
  // the stand-in answers for the file manager, and gives up after a while so a button that does nothing fails
  const revealed = first.app.evaluate(
    ({ shell }) =>
      new Promise<string>(done => {
        shell.showItemInFolder = done;
        setTimeout(() => done('nothing was revealed'), 10000);
      }),
  );
  await first.page.click('#mActs button:text-is("Show folder")');
  assert.strictEqual(await revealed, path.join(data, 'fenmyr', 'boards'), 'Show folder reveals the boards folder');
  assert.deepStrictEqual(first.errors, [], 'nothing went wrong in the page');
  await first.app.close();

  const second = await launch(opts);
  await asked(second.page);
  assert.ok(!(await bubble(second.page)).on, 'a second start does not tell of the same file again');

  // two more, one of them the library's folders: only these are told of, together
  fs.writeFileSync(path.join(boards, 'y.json.bad-1700000000001'), '{');
  fs.writeFileSync(path.join(data, 'fenmyr', 'folders.json.bad-1700000000002'), '[');
  await second.page.reload();
  await told(second.page, "2 files couldn't be read, so they were kept aside.");
  await second.app.close();

  // the vault list alone is named for what it is. The file is made once the app is up: a relaunch on this data folder
  // is onboarded already, so the load before the test's own settings would otherwise be the one told.
  fs.rmSync(path.join(boards, 'y.json.bad-1700000000001'));
  const third = await launch(opts);
  await asked(third.page);
  fs.writeFileSync(path.join(data, 'fenmyr', 'vaults.json.bad-1700000000003'), '[');
  await third.page.reload();
  await told(third.page, "The vault list couldn't be read, so the file was kept aside.");
  await third.app.close();
  console.log('kept aside OK');
} finally {
  fs.rmSync(data, { recursive: true, force: true });
}
process.exit(0);
