// The item that puts a Canvas card back is in its board's row menu as the menu opens, whether or not the parent has been
// read yet, so no row moves under the pointer when it is known, and a click on it before then does nothing.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

declare global {
  interface Window {
    __readHeld?: boolean;
    __releaseRead?: () => void;
  }
}

const note = (id: string) => card(id, 'note', { x: 0, y: 0, w: 220, h: 140, r: 0, name: '', body: 'a note' });
const nested = (id: string, parent: string, name: string) => board(id, { v: BOARD_FORMAT, name, parent });
// the parents have no card for their canvas, which is what the item is for
const parentOf = (id: string, name: string) => board(id, { v: BOARD_FORMAT, name, cards: [note(`${id}-note`)] });

// words that wrap, and a run too long for the menu to hold on one line
const LONG = `Quarterly planning for the whole growth team, every region and every owner, ${'Supercalifragilistic'.repeat(3)}`;

const l = await launch({
  boards: [
    parentOf('elsewhere', 'Elsewhere'),
    parentOf('sync', 'Sync'),
    nested('yc', 'sync', 'Sync kid'),
    parentOf('held', 'Held'),
    nested('hk', 'held', 'Held kid'),
    parentOf('long', LONG),
    nested('lk', 'long', 'Long kid'),
  ],
  open: 'elsewhere',
});
const { page } = l;

const canvasesOnDisk = (id: string) =>
  JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8')).cards.filter(
    (k: { type: string }) => k.type === 'canvas',
  );
const open = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard()?.id === id, id);
  await quiet(page, { motion: false });
};
const rowOf = (name: string) => page.locator('#boards .board-row').filter({ hasText: new RegExp(`^${name}$`) });
const buttons = () =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLButtonElement>('#rowMenu button')].map(b => ({
      what: b.dataset.m ?? '',
      off: b.disabled,
      top: Math.round(b.getBoundingClientRect().top),
    })),
  );
// the menu in the task the right-click is made in, before anything the page waits for has answered
const menuAtOnce = async (name: string) => {
  await rowOf(name).first().scrollIntoViewIfNeeded();
  return page.evaluate(name => {
    const row = [...document.querySelectorAll('#boards .board-row')].find(r => r.textContent?.trim() === name);
    if (!row) throw new Error(`no row called ${name}`);
    const r = row.getBoundingClientRect();
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true };
    row.dispatchEvent(new MouseEvent('contextmenu', at));
    return [...document.querySelectorAll<HTMLButtonElement>('#rowMenu button')].map(b => ({
      what: b.dataset.m ?? '',
      off: b.disabled,
      top: Math.round(b.getBoundingClientRect().top),
    }));
  }, name);
};

const c = checks();
try {
  await quiet(page, { motion: false });

  await c.check(
    'the item is in the menu as it opens when the parent is the open board, and nothing moves',
    async () => {
      await open('sync');
      const first = await menuAtOnce('Sync kid');
      assert.deepEqual(
        first.filter(b => b.what === 'back').map(b => b.off),
        [false],
        'it is there, and can be chosen, at once',
      );
      await quiet(page, { motion: false });
      assert.deepEqual(await buttons(), first, 'no row has moved since');
    },
  );

  await c.check(
    'on a closed parent the item is there, disabled, until the parent is read, and does nothing before',
    async () => {
      await open('elsewhere');
      await page.evaluate(() => {
        const load = window.Fenmyr.load.bind(window.Fenmyr);
        const held = Promise.withResolvers<void>();
        window.__releaseRead = held.resolve;
        window.Fenmyr.load = async id => {
          if (id === 'held') {
            window.__readHeld = true;
            await held.promise;
          }
          return load(id);
        };
      });
      try {
        const first = await menuAtOnce('Held kid');
        await page.waitForFunction(() => window.__readHeld === true);
        assert.deepEqual(
          first.filter(b => b.what === 'back').map(b => b.off),
          [true],
          'it is in the menu the moment it opens, and cannot be chosen yet',
        );
        await page.locator('#rowMenu [data-m="back"]').click({ force: true });
        await quiet(page, { motion: false });
        assert.equal(canvasesOnDisk('held').length, 0, 'a click on it before the read answers puts no card back');
        assert.equal(await page.locator('#rowMenu').count(), 1, 'and leaves the menu open');
        await page.evaluate(() => window.__releaseRead?.());
        await page.waitForFunction(
          () => !document.querySelector<HTMLButtonElement>('#rowMenu [data-m="back"]')?.disabled,
        );
        assert.deepEqual(
          (await buttons()).map(b => b.top),
          first.map(b => b.top),
          'no row moves when it can be chosen',
        );
        await page.locator('#rowMenu [data-m="back"]').click();
        await quiet(page, { motion: false });
        assert.equal(canvasesOnDisk('held').length, 1, 'and then it puts the card back');
      } finally {
        await page.evaluate(() => window.__releaseRead?.());
      }
    },
  );

  await c.check('a long parent name wraps whole in the item, and does not leave the menu', async () => {
    await open('elsewhere');
    await rowOf('Long kid').first().click({ button: 'right' });
    await page.waitForFunction(
      () => document.querySelector<HTMLButtonElement>('#rowMenu [data-m="back"]')?.disabled === false,
    );
    const look = await page.evaluate(() => {
      const item = document.querySelector<HTMLElement>('#rowMenu [data-m="back"]');
      const menu = document.querySelector<HTMLElement>('#rowMenu');
      const text = item?.firstChild;
      if (!item || !menu || !text) throw new Error('no item to look at');
      const range = document.createRange();
      range.selectNodeContents(text);
      const box = item.getBoundingClientRect();
      const style = getComputedStyle(item);
      const lines = new Set([...range.getClientRects()].map(r => Math.round(r.top)));
      return {
        ratio: Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize),
        lines: lines.size,
        within: [...range.getClientRects()].every(r => r.left >= box.left - 0.5 && r.right <= box.right + 0.5),
        overflows: item.scrollWidth > item.clientWidth,
        inMenu: box.right <= menu.getBoundingClientRect().right,
      };
    });
    assert.ok(look.lines > 1, 'the name wraps rather than being cut off');
    assert.ok(look.ratio >= 1.2, `its lines have room between them, not ${look.ratio} of the type`);
    assert.ok(
      look.within && !look.overflows && look.inMenu,
      `all of it shows inside the menu: ${JSON.stringify(look)}`,
    );
  });

  assert.deepEqual(l.errors, [], 'the page raised no error');
  c.done();
  console.log('CANVAS BACK MENU OK');
} finally {
  await l.close();
}
