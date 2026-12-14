// A link or Spotify card pasted onto a board is filled in from a page fetched while the person waits. If they open
// another board meanwhile, what came back goes to the card on the board it was pasted on, saved there, and draws nothing
// on the board they are looking at. Pictures made for image spots (src/web/cards/imageFill.ts) are placed the same way
// but no test here drives Higgsfield or the drawing step, so they are not covered.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

declare global {
  interface Window {
    __previews?: (() => void)[];
  }
}

const note = (id: string) => card(id, 'note', { x: 0, y: 0, w: 220, h: 140, r: 0 });
const l = await launch({
  boards: [board('a', { v: BOARD_FORMAT, cards: [note('na')] }), board('b', { v: BOARD_FORMAT, cards: [note('nb')] })],
  open: 'a',
  // the real Spotify page must not load: its own scripts raise errors this test would count as the app's
  flags: ['--host-resolver-rules=MAP open.spotify.com ~NOTFOUND'],
});
const { page } = l;

const fileOf = (id: string) => JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
const titlesIn = (id: string): [string, string][] =>
  fileOf(id)
    .cards.filter((c: { type: string }) => c.type === 'link' || c.type === 'spotify')
    .map((c: { type: string; title: string }) => [c.type, c.title])
    .sort();
const paste = (text: string) =>
  page.evaluate(text => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
const drawn = () =>
  page.evaluate(() => [...document.querySelectorAll('#cards .card')].map(e => e.getAttribute('data-id')));

try {
  await page.evaluate(() => {
    const held: (() => void)[] = [];
    window.__previews = held;
    window.Fenmyr.linkPreview = url =>
      new Promise(res =>
        held.push(() =>
          res({ title: url.includes('spotify') ? 'Zqsong | Spotify' : 'Zqlink', desc: 'Zq note', image: '', tags: {} }),
        ),
      );
  });
  await paste('https://example.org/held');
  await paste('https://open.spotify.com/track/abcdefghij12');
  await page.waitForFunction(() => window.__previews?.length === 2);

  await page.evaluate(() => window.__fenmyr.openBoard('b'));
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'b');
  await still(page);
  await page.evaluate(() => {
    for (const release of window.__previews ?? []) release();
  });

  // the board's file is the only place the result can show up once the board is closed. Both pages are released at
  // once but each lands in its own queued write, so the file is read again until it holds both, not until the first
  await eventually(
    () => titlesIn('a'),
    [
      ['link', 'Zqlink'],
      ['spotify', 'Zqsong'],
    ],
    { label: 'what the pages said, saved on the cards of the board they were pasted on' },
  );
  // the writes' answers reach the page after the file is there, and a card drawn on the wrong board would come with them
  await quiet(page);
  assert.deepStrictEqual(await drawn(), ['nb'], 'the board now open draws no card that belongs to the other one');
  assert.deepStrictEqual(titlesIn('b'), [], 'and the other board gained none');
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('ASYNC BOARD FILL OK');
} finally {
  await l.close();
}
