// The library is read again after every board write, and a read asked before Myra renames a folder can be answered
// after: drawing it put the old name back, and her tidy then wrote the old name to disk. A read asked before the library
// was written is older than what memory holds and must not draw: the library is read again instead, so a board saved
// meanwhile is still listed. The test holds that older answer until the board moves into its folder, which is after the
// rename and before the library is written the last time.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const note = card('n', 'note', { x: 0, y: 0, w: 220, h: 140, r: 0 });
const l = await launch({ boards: [board('home', { v: BOARD_FORMAT, name: 'Home', cards: [note] })], open: 'home' });
const { page } = l;
const c = checks();

const namesOf = (text: string) => [...text.matchAll(/"name":"([^"]*)"/g)].map(m => m[1]);
const inMemory = () => page.evaluate(() => window.__fenmyr.lib().foldersNotInAProject);
const onDisk = () => page.evaluate(async () => JSON.stringify(await window.Fenmyr.folders()));

try {
  await page.evaluate(() =>
    window.__fenmyr.applyMyra({ say: 'Made.', folders: { create: ['Plans', 'Loose'] } }, 'make my folders'),
  );
  await quiet(page);

  await c.check('a read of the library asked before she renames a folder cannot put the old name back', async () => {
    await page.evaluate(() => {
      const { folders: read, save } = window.Fenmyr;
      const older = Promise.withResolvers<void>();
      let held = false;
      // the first read from here is the page's own, asked before her reply and answered with the names it has now
      window.Fenmyr.folders = async () => {
        const mine = !held;
        held = true;
        const answer = await read();
        if (mine) await older.promise;
        return answer;
      };
      // the board is written when it moves into its folder, which her reply does after the rename; the older answer
      // lands first, and a frame is every step it takes
      window.Fenmyr.save = async b => {
        if (b.folder) {
          older.resolve();
          await new Promise(done => requestAnimationFrame(done));
        }
        return save(b);
      };
      void window.__boardsChanged?.();
    });
    await page.evaluate(() =>
      window.__fenmyr.applyMyra(
        {
          say: 'Tidied.',
          folders: {
            rename: [{ from: 'Loose', to: 'Odds' }],
            move: [{ board: 'home', folder: 'Plans' }],
          },
        },
        'tidy my folders',
      ),
    );
    await quiet(page, { motion: false });
    assert.deepStrictEqual((await inMemory()).sort(), ['Odds', 'Plans'], 'on the page');
    assert.deepStrictEqual(namesOf(await onDisk()).sort(), ['Odds', 'Plans'], 'and on disk');
  });

  await c.check('and a board made meanwhile is listed, though the read that had it was overtaken', async () => {
    await page.evaluate(async () => {
      const { folders: read } = window.Fenmyr;
      const overtaken = Promise.withResolvers<void>();
      let reads = 0;
      window.Fenmyr.folders = async () => {
        reads++;
        const answer = await read();
        if (reads === 1) await overtaken.promise;
        return answer;
      };
      const made = { ...window.__fenmyr.curBoard(), id: 'made', name: 'Made meanwhile' };
      await window.Fenmyr.save(made);
      const drawn = window.__fenmyr.refreshBoards();
      // opening or closing a folder writes the library, with no read of its own that would list the board
      const folder = document.querySelector<HTMLElement>('#boards .node.folder .node-head');
      if (!folder) throw new Error('no folder to open or close');
      folder.click();
      overtaken.resolve();
      await drawn;
    });
    const names = await page.evaluate(() => window.__fenmyr.lib().boards.map(b => b.name));
    assert.ok(names.includes('Made meanwhile'), `the boards listed: ${names.join(', ')}`);
  });

  c.done();
} finally {
  await l.close();
}
