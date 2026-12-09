// An edit, or what an await brings back, lands on the board it was made for, never on the board that happens to be open
// when a timer fires or the await returns. Opening another board while the first one's edit waits to be written, or while
// a link's preview is on its way, leaves the board now open as it was, and the board left keeps what was meant for it.
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { savesQuiet } from './support/saves.ts';
import { quiet } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

declare global {
  interface Window {
    __releaseLoad?: () => void;
    __loadHeld?: boolean;
    __releasePreview?: () => void;
  }
}

const note = (id: string, body: string, x = 0) => card(id, 'note', { x, y: 0, w: 220, h: 140, r: 0, body });
const link = (id: string) => card(id, 'link', { x: 300, y: 0, w: 260, h: 52, r: 0, url: '' });
const l = await launch({
  boards: [
    board('a', { v: BOARD_FORMAT, cards: [note('na', 'Before'), link('la')] }),
    board('b', { v: BOARD_FORMAT, cards: [note('nb', 'Other board')] }),
  ],
  open: 'a',
});
const { page } = l;
const c = checks();

const fileOf = (id: string) => path.join(l.data, 'fenmyr', 'boards', `${id}.json`);
const read = (id: string) => JSON.parse(fs.readFileSync(fileOf(id), 'utf8'));
const cardIn = (id: string, cid: string) => read(id).cards.find((x: { id: string }) => x.id === cid);
const open = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await quiet(page);
};
const drawn = () =>
  page.evaluate(() => [...document.querySelectorAll('#cards .card')].map(e => e.getAttribute('data-id')));

try {
  await c.check(
    'an edit made while another board loads is written to its own board, and the new one is not written',
    async () => {
      await savesQuiet(page);
      const bBefore = fs.readFileSync(fileOf('b'), 'utf8');
      await page.evaluate(() => window.__fenmyr.startEdit('na', '.note-body'));
      await page.keyboard.press('End');
      await page.keyboard.type(' first');
      await page.evaluate(() => {
        const load = window.Fenmyr.load.bind(window.Fenmyr);
        const held = Promise.withResolvers<void>();
        window.__releaseLoad = held.resolve;
        window.Fenmyr.load = async id => {
          if (id === 'b') {
            window.__loadHeld = true;
            await held.promise;
          }
          return load(id);
        };
        void window.__fenmyr.openBoard('b');
      });
      await page.waitForFunction(() => window.__loadHeld === true);
      // board a is still the one drawn while b loads, and the person goes on typing in it
      await page.keyboard.type(' second');
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.__releaseLoad?.());
      await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'b');
      await savesQuiet(page);
      await quiet(page);
      const body = cardIn('a', 'na')?.body;
      if (body !== 'Before first second') throw new Error(`board a's file holds the note as ${JSON.stringify(body)}`);
      const bAfter = fs.readFileSync(fileOf('b'), 'utf8');
      if (bAfter !== bBefore) throw new Error(`board b's file was written: ${bAfter}`);
      if (JSON.stringify(await drawn()) !== '["nb"]') throw new Error(`board b draws ${JSON.stringify(await drawn())}`);
    },
  );

  await c.check(
    'a link preview that comes back after its board is left fills the card there, not on the board open',
    async () => {
      await open('a');
      await savesQuiet(page);
      await page.evaluate(() => {
        const held = Promise.withResolvers<void>();
        window.__releasePreview = held.resolve;
        window.Fenmyr.linkPreview = async () => {
          await held.promise;
          return { title: 'Zqtyped', desc: 'Zq page', image: '', tags: {} };
        };
      });
      const field = '#cards [data-id="la"] .link-in input';
      await page.fill(field, 'example.org/typed');
      await page.press(field, 'Enter');
      await page.locator('#cards [data-id="la"] .link-in.loading').waitFor();
      await open('b');
      await savesQuiet(page);
      const bBefore = fs.readFileSync(fileOf('b'), 'utf8');
      await page.evaluate(() => window.__releasePreview?.());
      await eventually(() => cardIn('a', 'la')?.title, 'Zqtyped', { label: "board a's file, the link card's title" });
      await savesQuiet(page);
      await quiet(page);
      if (JSON.stringify(await drawn()) !== '["nb"]')
        throw new Error(`the board open draws ${JSON.stringify(await drawn())}, a card of the board left among them`);
      const bAfter = fs.readFileSync(fileOf('b'), 'utf8');
      if (bAfter !== bBefore) throw new Error(`board b's file was written: ${bAfter}`);
      const la = cardIn('a', 'la');
      if (la.url !== 'https://example.org/typed' || la.loading)
        throw new Error(`board a's link card is ${JSON.stringify(la)}`);
    },
  );

  c.done();
} finally {
  await l.close();
}
