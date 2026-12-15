// A picture put in a doc goes to a file of its own once the doc is saved, and the doc holds its address: pasted as a file,
// inside copied text, or with the doc closed at once. Undo still takes it out. A Word file, a PDF and what is copied for
// another app hold the picture itself, and a zip takes its file and brings it back.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { openZip } from '../src/shared/fenmyrZip.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { png } from './support/png.ts';
import { quiet } from './support/settled.ts';
import { dialogsAnswer } from './support/zipKit.ts';
import { exportRow, importFromHome, saidSaved } from './support/zipUi.ts';

const doc = (id: string, title: string, x: number) => ({
  id,
  type: 'doc',
  x,
  y: 0,
  w: 220,
  h: 80,
  title,
  body: 'Words',
});
const l = await launch({
  boards: [{ id: 'a', name: 'Papers', cards: [doc('d1', 'Report', 0), doc('d2', 'Letter', 300)], wires: [], tray: [] }],
  open: 'a',
});
const { page, app, data } = l;
const c = checks();
const media = path.join(data, 'fenmyr', 'media'),
  files = () => fs.readdirSync(media).sort(),
  onDisk = () => fs.readFileSync(path.join(data, 'fenmyr', 'boards', 'a.json'), 'utf8'),
  GREY = png(640, 480),
  bytesOf = (url: string) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

const held = (id: string) =>
  page.evaluate(id => {
    const k = window.__fenmyr.curBoard().cards.find(k => k.id === id);
    return [...JSON.stringify(k).matchAll(/"src":"([^"]+)"/g)].map(m => m[1] ?? '');
  }, id);
const open = async (id: string) => {
  await page.locator(`#cards [data-id="${id}"]`).dblclick();
  await page.locator('#docview.on .ProseMirror').waitFor();
  // the doc puts the cursor at its end a moment after it opens, which selects a picture there, and a paste would take its
  // place
  await quiet(page);
  await page.keyboard.press('Control+Home');
};
const close = async () => {
  await page.click('#dvClose');
  await page.locator('#docview:not(.on)').waitFor({ state: 'attached' });
};
const paste = (src: string, html = '') =>
  page.evaluate(
    async ([src, html]) => {
      const data = new DataTransfer();
      if (html) data.setData('text/html', html);
      else data.items.add(new File([await (await fetch(src)).blob()], 'p.png', { type: 'image/png' }));
      document
        .querySelector('#dvBody .ProseMirror')
        ?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    },
    [src, html] as const,
  );
const kept = (id: string, n: number) =>
  page.waitForFunction(
    ([id, n]) => {
      const k = window.__fenmyr.curBoard().cards.find(k => k.id === id);
      return (JSON.stringify(k).match(/"src":"fenmyrmedia:/g) ?? []).length === n;
    },
    [id, n] as const,
  );
const shown = () =>
  page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll<HTMLImageElement>('#dvBody img:not(.ProseMirror-separator)')].map(i =>
        i.decode().then(
          () => i.naturalWidth,
          () => 0,
        ),
      ),
    ),
  );

await c.check('a pasted picture becomes a file, and the doc holds its address', async () => {
  await open('d1');
  await paste(GREY);
  await kept('d1', 1);
  await quiet(page);
  assert.deepEqual(files(), [path.basename((await held('d1'))[0] ?? '')]);
  assert(fs.readFileSync(path.join(media, files()[0] ?? '')).equals(bytesOf(GREY)));
  assert(!onDisk().includes('data:image'), 'the board file holds no picture');
  assert.deepEqual(await shown(), [640]);
});

await c.check('undo in the doc takes the picture out, and redo brings it back', async () => {
  await page.keyboard.press('Control+z');
  await kept('d1', 0);
  assert.deepEqual(await shown(), []);
  await page.keyboard.press('Control+Shift+z');
  await kept('d1', 1);
  assert.deepEqual(await shown(), [640]);
  assert.equal(files().length, 1);
});

await c.check('what is copied holds the picture, and pasted in another doc it is the same file', async () => {
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  const copied = () =>
    page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      return item?.types.includes('text/html') ? (await item.getType('text/html')).text() : '';
    });
  let html = await copied();
  for (let i = 0; i < 50 && !html.includes('data:image/png'); i++) {
    await page.evaluate(() => new Promise(requestAnimationFrame));
    html = await copied();
  }
  assert(html.includes(GREY), html.slice(0, 300));
  assert(!html.includes('fenmyrmedia:'));
  await close();
  await open('d2');
  await paste('', html);
  await kept('d2', 1);
  assert.deepEqual(await shown(), [640]);
  assert.deepEqual(await held('d2'), await held('d1'));
  await close();
});

await c.check('a doc closed at once still gets the address', async () => {
  await open('d2');
  const small = png(200, 100);
  await paste('', `<p>More</p><img src="${small}">`);
  await close();
  await kept('d2', 2);
  await quiet(page);
  assert.equal(files().length, 2);
  assert(!onDisk().includes('data:image'));
  await open('d2');
  assert.deepEqual((await shown()).sort(), [200, 640]);
  await close();
});

await c.check('a Word file and a PDF hold the picture', async () => {
  await open('d1');
  const word = path.join(data, 'report.docx'),
    pdf = path.join(data, 'report.pdf');
  for (const [out, button] of [
    [word, '[data-word]'],
    [pdf, '[data-pdf]'],
  ] as const) {
    await dialogsAnswer(app, out, null);
    await page.click('#dvExport');
    await page.click(button);
    await page.waitForFunction(() => document.getElementById('dvSaved')?.textContent === '');
  }
  const pictures = Object.entries(unzipSync(fs.readFileSync(word))).filter(([name]) => name.startsWith('word/media/'));
  assert.equal(pictures.length, 1);
  assert(Buffer.from(pictures[0]?.[1] ?? []).equals(bytesOf(GREY)));
  assert.match(fs.readFileSync(pdf, 'latin1'), /\/Width 640/);
  await close();
});

await c.check('a zip takes the picture, and the doc that comes in shows it', async () => {
  const out = path.join(data, 'papers.zip');
  await dialogsAnswer(app, out, null);
  const dialog = await exportRow(page, 'Papers');
  await dialog.ok();
  await saidSaved(page, 'Papers');
  const zip = openZip(new Uint8Array(fs.readFileSync(out)), true);
  assert.deepEqual(Object.keys(zip.media).sort(), files());
  await importFromHome(app, page, out, 'Papers 2');
  await quiet(page);
  await page.locator('#cards .card.doc', { hasText: 'Report' }).dblclick();
  await page.locator('#docview.on .ProseMirror').waitFor();
  assert.deepEqual(await shown(), [640]);
  assert.equal(files().length, 2);
});

await l.close();
c.done();
