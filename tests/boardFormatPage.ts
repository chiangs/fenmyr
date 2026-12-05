// What the app reads and writes of the board format, in the real page: a link on a format 1 board shows its description and
// the board it writes says its format; a template and a copy say theirs, and an older one is upgraded when it is used or
// pasted, while one of the current format is left as it is; a link's note is edited in place and filled in from the site
// when its address is typed or pasted; and Myra is shown it as description and her edit of it is written the same way.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { board, byId, card, rec } from './support/zipKit.ts';

const link = (id: string, more: Record<string, unknown> = {}) =>
  card(id, 'link', { url: 'https://example.com/page', title: 'Example', ...more });
const trayOf = (b: Record<string, unknown>, id: string) =>
  (Array.isArray(b.tray) ? b.tray : []).map(rec).find(c => c.id === id) ?? {};

const stale = {
  id: 'lk',
  type: 'link',
  x: 100,
  y: 300,
  w: 260,
  h: 140,
  r: 0,
  url: 'https://example.com/page',
  title: 'Example',
};
const onPage = board('b1', {
  cards: [
    card('n1', 'note', { x: 100, y: 100, text: 'Delete me', r: 0 }),
    { ...stale, desc: 'Zqold description' },
    card('bl', 'link', { x: 500, y: 300, w: 260, h: 52, r: 0 }),
  ],
  tray: [{ ...stale, id: 'tk', desc: 'Zqtray description' }],
  view: { x: 0, y: 0, z: 1 },
});
// the Spotify card plays Spotify's own page in a frame; the address never resolves, so none loads
const l = await launch({
  boards: [onPage],
  open: 'b1',
  claude: true,
  flags: ['--host-resolver-rules=MAP open.spotify.com ~NOTFOUND'],
});
const { page } = l;
const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards ?? [])));
const reload = async () => {
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
};
const linkTitled = async (title: string) =>
  (await cardsOnPage()).find(c => c.type === 'link' && c.title === title) ?? {};
try {
  assert.strictEqual(
    await page.locator('#cards [data-id="lk"] .meta span').textContent(),
    'Zqold description',
    'a link on a format 1 board shows its description',
  );
  assert.strictEqual(
    await page.evaluate(() => window.__fenmyr.curBoard()?.v),
    BOARD_FORMAT,
    'and the board is open as the current format',
  );

  // the blank link card has its address field focused, which would take the key
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.evaluate(() => window.__fenmyr.selectOnly(['n1']));
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  const onDisk = read(path.join(dir('boards'), 'b1.json'));
  assert.strictEqual(onDisk.v, BOARD_FORMAT, 'the board file it writes says its format');
  assert.deepStrictEqual(
    [byId(onDisk, 'lk').description, trayOf(onDisk, 'tk').description, JSON.stringify(onDisk).includes('"desc"')],
    ['Zqold description', 'Zqtray description', false],
    'with description on the link and the one in its tray, and no desc',
  );

  // a template: the one it writes, and the ones it reads
  await page.evaluate(() => window.__fenmyr.selectOnly(['lk']));
  const made = await page.evaluate(async () => {
    const t = await window.__fenmyr.saveAsTemplate('Mine', ['lk'], { desc: '', mode: 'add' });
    return t ? JSON.parse(JSON.stringify(t)) : null;
  });
  assert.ok(made, 'a template is saved');
  const tplFile = read(path.join(dir('templates'), `${made.id}.json`));
  assert.deepStrictEqual(
    [made.v, tplFile.v, byId(tplFile, 'lk').description],
    [BOARD_FORMAT, BOARD_FORMAT, 'Zqold description'],
    'a template says its format, in the file too',
  );
  const tpl = (title: string, more: Record<string, unknown>) => ({
    id: `t-${title}`,
    name: title,
    mode: 'add',
    links: [],
    cards: [link('a', { title, ...more })],
  });
  await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), tpl('Zqtplold', { desc: 'from format 1' }));
  await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), {
    ...tpl('Zqtplnow', { desc: 'stray' }),
    v: BOARD_FORMAT,
  });
  const [fromOld, fromNow] = [await linkTitled('Zqtplold'), await linkTitled('Zqtplnow')];
  assert.deepStrictEqual(
    [fromOld.description, 'desc' in fromOld],
    ['from format 1', false],
    'a format 1 template is upgraded when it is used',
  );
  assert.deepStrictEqual(
    [fromNow.desc, 'description' in fromNow],
    ['stray', false],
    'one that says it is the current format is not',
  );

  // a copy: the one it writes, and the ones it reads back after the app is opened again
  await page.evaluate(() => {
    window.__fenmyr.selectOnly(['lk']);
    window.__fenmyr.copyCards();
  });
  const clip = await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:clip') ?? 'null'));
  assert.deepStrictEqual(
    [clip?.v, clip?.cards?.[0]?.description],
    [BOARD_FORMAT, 'Zqold description'],
    'a copy says its format',
  );
  const keep = (v: unknown, title: string, more: Record<string, unknown>) =>
    page.evaluate(([clip]) => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), [
      { v, from: 'elsewhere', text: title, links: [], cards: [link('c', { title, ...more })] },
    ] as const);
  await keep(undefined, 'Zqcopyold', { desc: 'from format 1' });
  await reload();
  await page.evaluate(() => window.__fenmyr.pasteCards());
  const pasted = await linkTitled('Zqcopyold');
  assert.deepStrictEqual(
    [pasted.description, 'desc' in pasted],
    ['from format 1', false],
    'a copy kept from format 1 is upgraded when it is pasted',
  );
  await keep(BOARD_FORMAT, 'Zqcopynow', { desc: 'stray' });
  await reload();
  await page.evaluate(() => window.__fenmyr.pasteCards());
  const same = await linkTitled('Zqcopynow');
  assert.deepStrictEqual(
    [same.desc, 'description' in same],
    ['stray', false],
    'a copy that says it is the current format is not',
  );

  // a link's note is edited in place, and filled in from the site when its address is typed or pasted
  const noteOf = async (id: string) => {
    const c = (await cardsOnPage()).find(x => x.id === id) ?? {};
    return [c.description, 'desc' in c];
  };
  await page.dblclick('#cards [data-id="lk"] .meta span');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Zq edited note');
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  assert.deepStrictEqual(await noteOf('lk'), ['Zq edited note', false], 'a link’s note is edited in place');
  await page.evaluate(() => {
    window.Fenmyr.linkPreview = async () => ({ title: 'Zqsite', desc: 'Zq site note', image: '', tags: {} });
  });
  await page.fill('#cards [data-id="bl"] .link-in input', 'example.net/page');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() =>
    window.__fenmyr.curBoard()?.cards.some(c => c.id === 'bl' && c.type === 'link' && !c.loading && !!c.title),
  );
  assert.deepStrictEqual(
    await noteOf('bl'),
    ['Zq site note', false],
    'a link typed into a blank card is filled in with its note',
  );
  const paste = (text: string) =>
    page.evaluate(text => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, text);
  await paste('https://example.org/pasted');
  await page.waitForFunction(() =>
    window.__fenmyr
      .curBoard()
      ?.cards.some(c => c.type === 'link' && c.title === 'Zqsite' && c.url === 'https://example.org/pasted'),
  );
  const pastedLink = (await cardsOnPage()).find(c => c.url === 'https://example.org/pasted') ?? {};
  assert.deepStrictEqual(
    [pastedLink.description, 'desc' in pastedLink],
    ['Zq site note', false],
    'a pasted link is filled in with its note',
  );
  await paste('https://open.spotify.com/track/abcdefghij12');
  await page.waitForFunction(() =>
    window.__fenmyr.curBoard()?.cards.some(c => c.type === 'spotify' && ('description' in c || 'desc' in c)),
  );
  const song = (await cardsOnPage()).find(c => c.type === 'spotify') ?? {};
  assert.deepStrictEqual(
    [song.description, 'desc' in song],
    ['Song on Spotify', false],
    'a pasted Spotify link has its note too',
  );

  // Myra: she is shown a link's note as description, and her edit of it is written the same way
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  const shown = await page.evaluate(async () => {
    let snap: unknown;
    window.Fenmyr.ask = async (_prompt, s) => {
      snap = s;
      return JSON.stringify({ say: 'ok' });
    };
    await window.__fenmyr.ask('what is on the link?');
    return JSON.parse(JSON.stringify(snap ?? null));
  });
  const seen = byId(rec(shown), 'lk');
  assert.deepStrictEqual(
    [seen.description, 'desc' in seen],
    ['Zq edited note', false],
    'what Myra is shown of a link has description, and no desc',
  );
  const myra = (edit: Record<string, unknown>) =>
    page.evaluate(e => window.__fenmyr.applyMyra({ say: 'Done', edit: [e] }, 'q'), { id: 'lk', ...edit });
  const note = async () => {
    const c = (await cardsOnPage()).find(x => x.id === 'lk') ?? {};
    return [c.description, 'desc' in c];
  };
  await myra({ description: 'Zq from Myra' });
  assert.deepStrictEqual(await note(), ['Zq from Myra', false], 'her edit of a link’s note is written as description');
  await myra({ desc: 'the old key' });
  assert.deepStrictEqual(
    await note(),
    ['Zq from Myra', false],
    'and the old key is not read, so nothing keeps desc as an alias',
  );
  assert.deepStrictEqual(l.errors, [], 'and the page raised no error');
  console.log('BOARD FORMAT PAGE OK');
} finally {
  await l.close();
}
