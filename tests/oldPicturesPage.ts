// A board saved before pictures were files, opened in the app: its pictures show, on their cards and in a doc,
// opening it makes no undo step, and once it is changed it saves in this build's format with addresses. A template from
// then puts addresses on the board it is used on.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { png } from './support/png.ts';
import { quiet } from './support/settled.ts';

const at = (x: number) => ({ x, y: 0, w: 160, h: 120 });
const inDoc = { type: 'doc', content: [{ type: 'image', attrs: { src: png(90, 60) } }] };
const old = {
  id: 'a',
  v: 9,
  name: 'Old',
  cards: [
    { id: 'n', type: 'note', ...at(0), body: 'Words' },
    { id: 'i', type: 'image', ...at(200), src: png(640, 480) },
    { id: 'd', type: 'doc', x: 400, y: 0, w: 220, h: 80, title: 'Report', doc: inDoc, body: '' },
  ],
  wires: [],
  tray: [],
};
const start = {
  id: 'z',
  name: 'Start',
  cards: [{ id: 's', type: 'note', ...at(0), body: 'Here' }],
  wires: [],
  tray: [],
};
const l = await launch({ boards: [start, old], open: 'z' });
const { page, data } = l;
const c = checks();
const onDisk = (id: string) => fs.readFileSync(path.join(data, 'fenmyr', 'boards', `${id}.json`), 'utf8');

await c.check('its pictures show, and opening it is nothing to undo', async () => {
  await page.evaluate(() => window.__fenmyr.openBoard('a'));
  await quiet(page);
  const width = () =>
    page.evaluate(() => document.querySelector<HTMLImageElement>('#cards .card.image img')?.naturalWidth);
  await page.waitForFunction(() => document.querySelector<HTMLImageElement>('#cards .card.image img')?.complete);
  assert.equal(await width(), 640);
  assert(!onDisk('a').includes('data:image'));
  await page.keyboard.press('Control+z');
  await quiet(page);
  assert.equal(await width(), 640);
  await page.locator('#cards [data-id="d"]').dblclick();
  await page.waitForFunction(
    () => document.querySelector<HTMLImageElement>('#dvBody img:not(.ProseMirror-separator)')?.naturalWidth === 90,
  );
  await page.click('#dvClose');
});

await c.check('changed, it is saved in this format with its addresses', async () => {
  await page.evaluate(() => window.__fenmyr.changeBoard('a', b => !!b.cards.splice(0, 1)));
  const saved: { v: number; cards: { src?: string }[] } = JSON.parse(onDisk('a'));
  assert.equal(saved.v, BOARD_FORMAT);
  assert.match(saved.cards[0]?.src ?? '', /^fenmyrmedia:\/\/media\/[0-9a-f]{64}\.png$/);
  assert.equal(fs.readdirSync(path.join(data, 'fenmyr', 'media')).length, 2);
  assert.equal(fs.readdirSync(path.join(data, 'fenmyr', 'originals', 'boards')).length, 1);
});

await c.check('a template from then gives addresses', async () => {
  const cards = [{ id: 'ti', type: 'image', ...at(0), src: png(320, 200) }];
  fs.writeFileSync(
    path.join(data, 'fenmyr', 'templates', 'old.json'),
    JSON.stringify({ id: 'old', v: 9, name: 'Zqold', made: 1, cards, wires: [] }),
  );
  const read = await page.evaluate(() => window.Fenmyr.templates());
  assert.match(JSON.stringify(read), /fenmyrmedia:/);
  assert(!JSON.stringify(read).includes('data:image'));
});

await l.close();
c.done();
