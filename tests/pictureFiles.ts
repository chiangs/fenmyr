// A picture put on a board goes to a file of its own, and the board holds its address: pasted twice it is one file, and it
// still draws after a redraw, an undo, a copy to another board and a restart. Myra is sent the picture itself, at what it
// costs. A zip takes it with the videos left out, and coming in again it is the same file. When the file can't be kept the
// board holds the picture, as it used to.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { pictureTokens } from '../src/shared/contextFit.ts';
import { openZip } from '../src/shared/fenmyrZip.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { png } from './support/png.ts';
import { quiet, still } from './support/settled.ts';
import { dialogsAnswer } from './support/zipKit.ts';
import { exportRow, importFromHome, readBoards, saidSaved } from './support/zipUi.ts';

// the launcher waits for a card, so each board starts with a note
const note = { id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 120, body: 'Grey things' };
const spot = { id: 'spot', type: 'box', x: 300, y: 0, w: 200, h: 150, img: 'a teal square' };
const board = (id: string, name: string) => ({ id, name, cards: [note], wires: [], tray: [] });
const l = await launch({
  boards: [board('a', 'Mood'), { ...board('b', 'Plan'), cards: [note, spot] }],
  open: 'a',
  claude: true,
});
const { page, app, data } = l;
const c = checks();
const media = path.join(data, 'fenmyr', 'media'),
  files = () => fs.readdirSync(media).sort(),
  onDisk = (id: string) => fs.readFileSync(path.join(data, 'fenmyr', 'boards', `${id}.json`), 'utf8'),
  ADDRESS = /^fenmyrmedia:\/\/media\/[0-9a-f]{64}\.(png|jpg)$/;

const images = () =>
  page.evaluate(() =>
    window.__fenmyr.curBoard().cards.flatMap(k => (k.type === 'image' ? [{ id: k.id, src: k.src ?? '' }] : [])),
  );
const paste = async (src: string) => {
  const before = (await images()).length;
  await page.evaluate(async src => {
    const data = new DataTransfer();
    data.items.add(new File([await (await fetch(src)).blob()], 'pasted.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, src);
  await page.waitForFunction(
    n => window.__fenmyr.curBoard().cards.filter(k => k.type === 'image').length === n,
    before + 1,
  );
  await quiet(page);
};
// every picture on the board, by the size it was drawn from; a broken one is 0
const drawn = async () => {
  await page.waitForFunction(() =>
    [...document.querySelectorAll<HTMLImageElement>('#cards .card.image img')].every(i => i.complete),
  );
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLImageElement>('#cards .card.image img')].map(i => i.naturalWidth),
  );
};

await c.check('a pasted picture is a file, and the board holds its address', async () => {
  await paste(png(640, 480));
  const [first] = await images();
  assert.match(first?.src ?? '', ADDRESS);
  assert.deepEqual(files(), [path.basename(first?.src ?? '')]);
  assert(!onDisk('a').includes('data:image'));
  assert.deepEqual(await drawn(), [640]);
});

await c.check('the same picture again is the same file', async () => {
  await paste(png(640, 480));
  const [first, second] = await images();
  assert.equal(second?.src, first?.src);
  assert.equal(files().length, 1);
});

await c.check('undo takes a picture away and redo brings it back', async () => {
  await page.keyboard.press('Control+z');
  await quiet(page);
  assert.deepEqual(await drawn(), [640]);
  await page.keyboard.press('Control+Shift+z');
  await quiet(page);
  assert.deepEqual(await drawn(), [640, 640]);
});

await c.check('a copy on another board shows the same file', async () => {
  await page.evaluate(async () => {
    const id = window.__fenmyr.curBoard().cards.find(k => k.type === 'image')?.id ?? '';
    window.__fenmyr.selectOnly([id]);
    window.__fenmyr.copyCards();
    await window.__fenmyr.openBoard('b');
    window.__fenmyr.pasteCards();
  });
  await quiet(page);
  assert.deepEqual(await drawn(), [640]);
  assert.equal(files().length, 1);
  await page.evaluate(() => window.__fenmyr.openBoard('a'));
  await quiet(page);
});

await c.check('its colours can be pulled, and it can be saved as a file', async () => {
  // the last one is on top
  const id = (await images()).at(-1)?.id ?? '';
  const before = await page.evaluate(() => window.__fenmyr.curBoard().cards.length);
  await page.evaluate(id => {
    window.Fenmyr.saveFile = async (b64, _name, ext) => {
      Reflect.set(window, 'savedFile', [ext, b64]);
      return 'x';
    };
    document.querySelector<HTMLElement>(`#cards [data-id="${id}"] [data-act="colors"]`)?.click();
  }, id);
  await page.waitForFunction(n => window.__fenmyr.curBoard().cards.length > n, before);
  await page.locator(`#cards [data-id="${id}"]`).click({ button: 'right' });
  await page.getByText('Download image…').click();
  await page.waitForFunction(() => Reflect.get(window, 'savedFile'));
  const [ext, b64] = await page.evaluate((): [string, string] => Reflect.get(window, 'savedFile'));
  assert.equal(ext, 'png');
  assert(Buffer.from(b64, 'base64').equals(fs.readFileSync(path.join(media, files()[0] ?? ''))));
});

await c.check('a picture far from the view is priced at its own size', async () => {
  const id = (await images())[0]?.id ?? '';
  const price = () =>
    page.evaluate(id => window.__fenmyr.buildUse([id], 200_000).parts.find(p => p.kind === 'pictures')?.tokens, id);
  const pan = (by: number) =>
    page.evaluate(by => {
      window.__fenmyr.view.x += by;
      window.__fenmyr.applyView();
    }, by);
  const near = await price();
  await pan(60_000);
  await page.locator(`#cards [data-id="${id}"][data-offview]`).waitFor({ state: 'attached' });
  const far = [near, await price()];
  await pan(-60_000);
  await page.locator(`#cards [data-id="${id}"]:not([data-offview])`).waitFor();
  assert.deepEqual(far, [pictureTokens(640, 480), pictureTokens(640, 480)]);
});

await c.check('Myra is sent the picture itself', async () => {
  await page.evaluate(() => {
    window.Fenmyr.ask = async (_prompt, _board, _confirmed, opts) => {
      Reflect.set(
        window,
        'sent',
        (opts?.cardPictures ?? []).map(p => p.data.slice(0, 22)),
      );
      return JSON.stringify({ say: 'A grey picture.' });
    };
    window.__fenmyr.selectOnly([window.__fenmyr.curBoard().cards.find(k => k.type === 'image')?.id ?? '']);
  });
  await page.click('#mPill');
  await page.locator('#mcSees', { hasText: '1 picture' }).waitFor();
  await page.fill('#mcInput', 'What is this?');
  await page.press('#mcInput', 'Control+Enter');
  await page.locator('#mcList .mc-msg', { hasText: 'A grey picture.' }).waitFor();
  assert.deepEqual(await page.evaluate(() => Reflect.get(window, 'sent')), ['data:image/png;base64,']);
});

await c.check('a zip takes the pictures with the videos left out, and brings back the same file', async () => {
  const out = path.join(data, 'mood.zip');
  await dialogsAnswer(app, out, null);
  const dialog = await exportRow(page, 'Mood');
  assert(!/video/i.test(dialog.text), 'a picture is not counted as a video');
  await dialog.ok();
  await saidSaved(page, 'Mood');
  const zip = openZip(new Uint8Array(fs.readFileSync(out)), true);
  assert.deepEqual(Object.keys(zip.media), files());
  await importFromHome(app, page, out, 'Mood 2');
  assert(!['a', 'b'].includes(await page.evaluate(() => window.__fenmyr.curBoard().id)));
  await quiet(page);
  assert.deepEqual(await drawn(), [640, 640]);
  assert.equal(files().length, 1, files().join());
});

await c.check('a picture drawn for a spot is a file, and its box shows it', async () => {
  const drawing =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4" fill="teal"/></svg>';
  await page.evaluate(async svg => {
    await window.__fenmyr.openBoard('b');
    window.Fenmyr.drawFill = async () => JSON.stringify({ images: [{ id: 'spot', svg }] });
    window.__fenmyr.selectOnly(['spot']);
  }, drawing);
  // pressed without the pointer: Myra's chat window can lie over that part of the bar
  await page.locator('#selbar [data-fill]').evaluate(b => b instanceof HTMLElement && b.click());
  await page.getByText('Draw simple illustrations (free)').click();
  const src = await page.waitForFunction(() => {
    const k = window.__fenmyr.curBoard().cards.find(k => k.id === 'spot');
    return k?.type === 'box' && k.src;
  });
  const name = path.basename(String(await src.jsonValue()));
  assert.match(name, /^[0-9a-f]{64}\.svg$/);
  assert.equal(fs.readFileSync(path.join(media, name), 'utf8'), drawing);
  await page.waitForFunction(n => document.querySelector('#cards [data-id="spot"]')?.outerHTML.includes(n), name);
  fs.rmSync(path.join(media, name));
});

await c.check('a picture whose file can’t be kept stays in the board', async () => {
  await page.evaluate(async () => {
    await window.__fenmyr.openBoard('b');
    window.Fenmyr.mediaKeep = async () => {
      throw new Error('disk full');
    };
  });
  await quiet(page);
  await paste(png(320, 200));
  assert.match((await images()).at(-1)?.src ?? '', /^data:image\/png;base64,/);
  assert.deepEqual(await drawn(), [640, 320]);
  assert.equal(files().length, 1);
});

await still(page);
assert(readBoards(data).length >= 3);
await l.close();
c.done();
