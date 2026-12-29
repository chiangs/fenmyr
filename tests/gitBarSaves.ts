// The git bar and the project's mark notice a board that was saved (#1177), with no focus event to make them look: a card
// that is moved, and a board that goes to another folder. A run of saves is read as one or two, not one each.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { barSays, countCalls, linkedRepo, NOTE, openLinked } from './support/linkedProject.ts';
import { quiet, rect } from './support/settled.ts';

const { repo, commitAll } = linkedRepo('fenmyr-bar-saves-');
const l = await launch();
const { page } = l;
const mark = (words: string) =>
  page
    .locator(`#boards .repo-mark[aria-label="Waiting in this project’s repo: ${words}. Click to open the git bar."]`)
    .waitFor({ state: 'attached' });
const c = checks();

try {
  await openLinked(page, repo);
  await quiet(page);
  commitAll();
  // git was changed outside Fenmyr, so this once it is told to look
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await barSays(page, /^Project: everything committed/);
  await quiet(page);
  // from here the window neither loses focus nor comes back
  await page.evaluate(() => addEventListener('focus', e => e.stopImmediatePropagation(), { capture: true }));

  await c.check('a card that is dragged is counted by the bar and the mark', async () => {
    const box = await rect(page, '#cards [data-id="n"]');
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 90, box.y + 70, { steps: 6 });
    await page.mouse.up();
    await barSays(page, /^Project: 1 board not committed/);
    await mark('1 board to commit');
  });

  await c.check('ten quick saves are read once or twice', async () => {
    await quiet(page);
    const reads = await countCalls(page, 'gitStatus');
    for (let i = 0; i < 10; i++)
      await page.evaluate(
        async ({ note, i }) => {
          await window.Fenmyr.save({
            id: 'second',
            name: `Second ${i}`,
            folder: 'kept',
            cards: [note],
            wires: [],
            tray: [],
          });
          await window.__fenmyr.refreshBoards();
        },
        { note: NOTE, i },
      );
    await barSays(page, /2 boards not committed/);
    await quiet(page);
    const n = await reads();
    assert.ok(n >= 1 && n <= 2, `git was read ${n} times`);
  });

  await c.check('a save that lands while git is being read gets a read of its own after it', async () => {
    await quiet(page);
    await page.evaluate(() => {
      const real = window.Fenmyr.gitStatus,
        seen = { now: 0, most: 0, all: 0 };
      Reflect.set(window, '__slow', seen);
      Reflect.set(window, '__realStatus', real);
      window.Fenmyr.gitStatus = async path => {
        seen.all++;
        seen.most = Math.max(seen.most, ++seen.now);
        const s = await real(path);
        // sleeps on purpose: git looked first and answers 1.6 s later, as in a repo with very many files
        await new Promise(done => setTimeout(done, 1600));
        seen.now--;
        return s;
      };
    });
    const slow = () => page.evaluate(() => Reflect.get(window, '__slow'));
    const save = (id: string) =>
      page.evaluate(async id => {
        await window.Fenmyr.save({ id, name: id, folder: 'kept', cards: [], wires: [], tray: [] });
        await window.__fenmyr.refreshBoards();
      }, id);
    await save('third');
    await eventually(async () => (await slow()).now, 1, { label: 'reads under way' });
    // the last save there is, and it comes too late for the read under way
    await save('fourth');
    await barSays(page, /4 boards not committed/);
    await eventually(async () => (await slow()).now, 0, { label: 'reads under way' });
    const seen = await page.evaluate(() => {
      window.Fenmyr.gitStatus = Reflect.get(window, '__realStatus');
      return Reflect.get(window, '__slow');
    });
    assert.deepEqual(seen, { now: 0, most: 1, all: 2 }, 'two reads, one at a time');
  });

  await c.check('saves that never pause don’t put the read off for ever', async () => {
    await quiet(page);
    const reads = await countCalls(page, 'gitStatus');
    for (const end = Date.now() + 5000; Date.now() < end; ) {
      await page.evaluate(() => window.__fenmyr.refreshBoards());
      // sleeps on purpose: less than the pause the read waits for
      await page.waitForTimeout(250);
    }
    const n = await reads();
    assert.ok(n >= 1 && n <= 3, `git was read ${n} times`);
  });

  await c.check('with nothing saved, git is not read again', async () => {
    await quiet(page);
    const reads = await countCalls(page, 'gitStatus');
    // sleeps on purpose: twice the wait after a save, in which a read that set off the next would show
    await page.waitForTimeout(1200);
    assert.equal(await reads(), 0);
  });

  c.done();
} finally {
  await l.close();
}
