// Pictures that finish after the person has opened another board wait in the Unsorted tray of the board they were
// pasted on, and the status line, which a screen reader hears, says where they went (#808).
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

declare global {
  interface Window {
    __releaseKeep?: () => void;
    __keeps?: number;
  }
}

const note = (id: string) => ({ id, type: 'note', x: 40, y: 40, w: 220, h: 120, body: 'A card' });
const l = await launch({
  boards: [
    { id: 'a', name: 'Receipt', cards: [note('na')], links: [], tray: [] },
    { id: 'b', name: 'Other', cards: [note('nb')], links: [], tray: [] },
  ],
  open: 'a',
});
const { page } = l;
const c = checks();
const fileOf = (id: string) => JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGP4sMELjhiQOQDMWg9Rvmzn5AAAAABJRU5ErkJggg==';

try {
  await c.check(
    'two pictures that land after a board switch go to their board’s Unsorted, and the status line says so',
    async () => {
      await quiet(page);
      // the host's write of each picture as a file waits until the test lets it go
      await page.evaluate(() => {
        const keep = window.Fenmyr.mediaKeep.bind(window.Fenmyr);
        const held = Promise.withResolvers<void>();
        window.__releaseKeep = held.resolve;
        window.__keeps = 0;
        window.Fenmyr.mediaKeep = async src => {
          window.__keeps = (window.__keeps ?? 0) + 1;
          await held.promise;
          return keep(src);
        };
      });
      await page.evaluate(png => {
        const bytes = Uint8Array.from(atob(png), ch => ch.charCodeAt(0));
        const data = new DataTransfer();
        for (const name of ['one.png', 'two.png']) data.items.add(new File([bytes], name, { type: 'image/png' }));
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      }, PNG);
      await page.waitForFunction(() => window.__keeps === 1);
      await page.evaluate(() => window.__fenmyr.openBoard('b'));
      await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'b');
      await quiet(page);
      await page.evaluate(() => window.__releaseKeep?.());
      await eventually(() => fileOf('a').tray.map((x: { type: string }) => x.type), ['image', 'image'], {
        label: "board Receipt's Unsorted",
      });
      await eventually(
        () => page.evaluate(() => document.getElementById('mcStatusSay')?.textContent ?? ''),
        '2 images went to Receipt’s Unsorted',
        { label: 'the status line' },
      );
      const drawn = await page.locator('#cards .card').count();
      if (drawn !== 1) throw new Error(`the board open draws ${drawn} cards, not just its own note`);
    },
  );
  c.done();
} finally {
  await l.close();
}
