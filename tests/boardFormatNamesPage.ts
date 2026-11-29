// What the app does with the name of a colour, a section, a collection and a screen, stored as `name` (format 3 to 4): a
// format 1 board shows them and holds them as name, and an icon holds its glyph as icon and still draws it. Each is renamed
// from its own control, from Layers (which used to leave a collection's header as it was), and found by Find; the board
// file keeps them; and a template and a copy of format 3 are upgraded when used or pasted. Myra's side is
// tests/boardFormatNamesMyra.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, byId, card, rec, typeAt } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown>) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
// in format 1, as a board written before any of this: no v, a colour's name as label, the words of a section and a
// collection as text, and an icon's glyph as name
const onPage = board('b1', {
  cards: [
    at('sw', 'swatch', 60, 330, 120, 150, { hex: '#c0ffee', label: 'Zqcolour' }),
    at('sw2', 'swatch', 220, 330, 120, 150, { hex: '#223344', label: 'Zqhidden' }),
    at('sec', 'section', 60, 600, 300, 180, { text: 'Zqsection', color: 'white' }),
    at('co', 'coll', 400, 330, 288, 200, { text: 'Zqheader', kids: [], color: 'pink' }),
    at('co2', 'coll', 400, 600, 288, 200, { text: 'Zqshown', name: 'Zqstale', kids: [], color: 'sky' }),
    at('fr', 'frame', 740, 300, 240, 420, { name: 'Zqscreen', device: 'Custom' }),
    at('ic', 'icon', 1040, 330, 28, 28, { name: 'star', color: '#27272a' }),
    at('ic2', 'icon', 1100, 330, 28, 28, { name: 'heart', color: '#27272a' }),
  ],
  tray: [at('tsw', 'swatch', 0, 0, 120, 150, { hex: '#112233', label: 'Zqtraycolour' })],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true });
const { page } = l;
const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards ?? [])));
const stored = async (id: string) => (await cardsOnPage()).find(c => c.id === id) ?? {};
const shown = (selector: string) => page.locator(selector).first().textContent();
// where each card draws its name
const NAME_AT: Record<string, string> = {
  sw: '.hex b',
  sw2: '.hex b',
  sec: '.sec-name .text',
  co: '.collection-header .text',
  co2: '.collection-header .text',
  fr: '.screen-name',
};
const drawn = (id: string) => shown(`#cards [data-id="${id}"] ${NAME_AT[id]}`);
const blur = () =>
  page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
const layerNames = () =>
  page.evaluate(() => [...document.querySelectorAll('#layers .ly-n')].map(e => e.textContent ?? ''));
const has = (c: Record<string, unknown>, ...keys: string[]) => keys.map(k => k in c);
// double-click the words, replace them, and leave the field
async function retype(selector: string, words: string) {
  // the bar of the card picked last stands over its neighbours' names, so none is picked
  await page.evaluate(() => {
    window.__fenmyr.selectOnly([]);
    window.__fenmyr.applyToolbar();
  });
  await page.dblclick(selector);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(words);
  await blur();
  await still(page);
}
// double-click the layer's name, type another, and press Enter
async function renameLayer(id: string, words: string) {
  const name = `#layers .ly[data-key="${id}"] .ly-n`;
  await page.dblclick(name);
  await page.waitForSelector(`${name}[contenteditable="true"]`);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(words);
  await page.keyboard.press('Enter');
  await still(page);
}
async function search(q: string) {
  await page.keyboard.press('Control+f');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await page.fill('#mcInput', `/find ${q}`);
  await page.press('#mcInput', 'Enter');
  await page.waitForFunction(() => document.getElementById('findBar')?.checkVisibility());
  await still(page);
  return page.evaluate(() => ({
    count: document.getElementById('fbCount')?.textContent ?? '',
    cur: [...document.querySelectorAll('#cards .card.find-cur')].flatMap(e =>
      e instanceof HTMLElement ? e.dataset.id : [],
    ),
  }));
}
const leaveFind = async () => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('findBar')?.checkVisibility());
  await still(page);
};
try {
  // a format 1 board shows its names, and holds them as name
  assert.deepStrictEqual(
    await Promise.all(['sw', 'sec', 'co', 'co2', 'fr'].map(drawn)),
    ['Zqcolour', 'Zqsection', 'Zqheader', 'Zqshown', 'Zqscreen'],
    'a colour, a section, a collection and a screen on a format 1 board show their names',
  );
  assert.deepStrictEqual(
    (await Promise.all(['sw', 'sec', 'co', 'fr'].map(stored))).map(c => c.name),
    ['Zqcolour', 'Zqsection', 'Zqheader', 'Zqscreen'],
    'and hold them as name',
  );
  assert.deepStrictEqual(
    [has(await stored('sw'), 'label', 'text'), has(await stored('sec'), 'text'), has(await stored('co'), 'text')],
    [[false, false], [false], [false]],
    'with no label on the colour and no text on the section or the collection',
  );
  assert.strictEqual(
    (await stored('co2')).name,
    'Zqshown',
    'a collection that had both is named by its header, which is what its card showed',
  );
  const inTray = await page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.tray[0] ?? null)));
  assert.deepStrictEqual([inTray?.name, 'label' in inTray], ['Zqtraycolour', false], 'a colour in the tray too');

  // an icon holds its glyph as icon, and draws it
  const icon = await stored('ic');
  assert.deepStrictEqual([icon.icon, has(icon, 'name')], ['star', [false]], 'an icon holds its glyph as icon');
  assert.strictEqual(await page.locator('#cards [data-id="ic"] svg.ci').count(), 1, 'and still draws it');
  const glyphs = await Promise.all(
    ['ic', 'ic2'].map(id => page.locator(`#cards [data-id="${id}"] svg.ci`).innerHTML()),
  );
  assert.notStrictEqual(glyphs[0], glyphs[1], 'each icon draws the glyph it holds, not the same one');

  // the bar of a selected icon names its glyph, and follows it when it is swapped for another
  const glyphOnBar = async (want: string) => {
    const read = () => page.locator('#selbar [data-chicon]').first().getAttribute('aria-label');
    // the bar is drawn a frame after the card changes, and later still when motion starts late
    await page
      .waitForFunction(w => document.querySelector('#selbar [data-chicon]')?.getAttribute('aria-label') === w, want, {
        timeout: 3000,
      })
      .catch(() => {});
    return read();
  };
  await page.evaluate(() => {
    window.__fenmyr.selectOnly(['ic']);
    window.__fenmyr.applyToolbar();
  });
  assert.strictEqual(
    await glyphOnBar('Change icon, star'),
    'Change icon, star',
    'the bar of an icon says which glyph it is',
  );
  await page.evaluate(() => {
    const c = window.__fenmyr.curBoard().cards.find(x => x.id === 'ic');
    if (c?.type !== 'icon') return;
    c.icon = 'bell';
    window.__fenmyr.renderCard(c);
    window.__fenmyr.applyToolbar();
  });
  assert.strictEqual(
    await glyphOnBar('Change icon, bell'),
    'Change icon, bell',
    'and says so again once the glyph is swapped',
  );
  await page.evaluate(() => {
    const c = window.__fenmyr.curBoard().cards.find(x => x.id === 'ic');
    if (c?.type === 'icon') c.icon = 'star';
    window.__fenmyr.selectOnly([]);
  });

  // Layers calls each by its name, and the icon by its glyph
  const names = await layerNames();
  assert.deepStrictEqual(
    ['Zqcolour', 'Zqsection', 'Zqheader', 'Zqshown', 'Zqscreen', 'star'].map(n => names.includes(n)),
    [true, true, true, true, true, true],
    'Layers names the colour, the section, both collections and the screen by their names, and the icon by its glyph',
  );
  assert.ok(!names.includes('Zqstale'), 'and a collection by the name its card shows, not by a stale one');

  // each is renamed from its own control, and only the name changes
  await retype('#cards [data-id="co"] .collection-header .text', 'Zqheader edited');
  const coll = await stored('co');
  assert.deepStrictEqual(
    [coll.name, has(coll, 'text'), coll.kids, coll.color],
    ['Zqheader edited', [false], [], 'pink'],
    'a collection’s header is edited in place into name, and no text is written',
  );
  await retype('#cards [data-id="fr"] .screen-name', 'Zqscreen edited');
  assert.deepStrictEqual(
    [(await stored('fr')).name, has(await stored('fr'), 'text')],
    ['Zqscreen edited', [false]],
    'a screen’s name is edited in place into name',
  );
  await page.evaluate(() => {
    window.__fenmyr.selectOnly(['sec']);
    window.__fenmyr.applyToolbar();
  });
  await page.click('[data-sb="rensection"]');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Zqsection edited');
  await blur();
  await still(page);
  assert.deepStrictEqual(
    [await drawn('sec'), (await stored('sec')).name, has(await stored('sec'), 'text')],
    ['Zqsection edited', 'Zqsection edited', [false]],
    'a section is renamed from its bar into name, and no text is written',
  );
  await page.dblclick('#cards [data-id="sw"] .hex b');
  await page.fill('#cpName', 'Zqcolour edited');
  await page.keyboard.press('Escape');
  await still(page);
  assert.deepStrictEqual(
    [await drawn('sw'), (await stored('sw')).name, has(await stored('sw'), 'label'), (await stored('sw')).hex],
    ['Zqcolour edited', 'Zqcolour edited', [false], '#c0ffee'],
    'a colour is renamed from its picker into name, and keeps its hex',
  );
  await page.evaluate(() => {
    window.__fenmyr.selectOnly(['fr']);
    window.__fenmyr.applyToolbar();
  });
  await page.click('#selbar [data-pop="place"]');
  await page.fill('input[data-size="name"]', 'Zqscreen from bar');
  await page.keyboard.press('Enter');
  await still(page);
  assert.deepStrictEqual(
    [await drawn('fr'), (await stored('fr')).name],
    ['Zqscreen from bar', 'Zqscreen from bar'],
    'a screen’s name is typed into the field on its bar',
  );

  // hiding a colour's name leaves it where it is
  await page.evaluate(() => {
    window.__fenmyr.selectOnly(['sw2']);
    window.__fenmyr.applyToolbar();
  });
  await page.click('[data-sb="hidename"]');
  await still(page);
  assert.deepStrictEqual(
    [
      await page.locator('#cards [data-id="sw2"] .hex b').count(),
      (await stored('sw2')).name,
      (await stored('sw2')).hideName,
    ],
    [0, 'Zqhidden', true],
    'hiding a colour’s name draws none, and the name is kept',
  );
  await page.click('[data-sb="hidename"]');
  await still(page);
  assert.strictEqual(await drawn('sw2'), 'Zqhidden', 'and showing it draws it again');

  // Layers renames what the card draws: a collection's header used to stay as it was, as Layers wrote name and the header
  // read text. Each is renamed from the list and the board shows it
  await renameLayer('co', 'Zqheader from layers');
  assert.deepStrictEqual(
    [await drawn('co'), (await stored('co')).name, has(await stored('co'), 'ln')],
    ['Zqheader from layers', 'Zqheader from layers', [false]],
    'renaming a collection in Layers changes its header',
  );
  await renameLayer('sec', 'Zqsection from layers');
  assert.deepStrictEqual(
    [await drawn('sec'), (await stored('sec')).name],
    ['Zqsection from layers', 'Zqsection from layers'],
    'and a section’s tab',
  );
  await renameLayer('sw', 'Zqcolour from layers');
  assert.deepStrictEqual(
    [await drawn('sw'), (await stored('sw')).name],
    ['Zqcolour from layers', 'Zqcolour from layers'],
    'and a colour’s name',
  );
  await renameLayer('fr', 'Zqscreen from layers');
  assert.deepStrictEqual(
    [await drawn('fr'), (await stored('fr')).name],
    ['Zqscreen from layers', 'Zqscreen from layers'],
    'and a screen’s name',
  );
  assert.deepStrictEqual(
    (await Promise.all(['co', 'sec', 'sw', 'fr'].map(stored))).map(c => has(c, 'ln', 'text', 'label')),
    [
      [false, false, false],
      [false, false, false],
      [false, false, false],
      [false, false, false],
    ],
    'none of them is given a layer name of its own, and none a text or a label',
  );
  const after = await layerNames();
  assert.deepStrictEqual(
    ['Zqheader from layers', 'Zqsection from layers', 'Zqcolour from layers', 'Zqscreen from layers'].map(n =>
      after.includes(n),
    ),
    [true, true, true, true],
    'and the list shows each new name',
  );

  // what the board holds when saved
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir('boards'), 'b1.json'), 'utf8'));
  assert.deepStrictEqual(
    [
      onDisk.v,
      byId(onDisk, 'sw').name,
      byId(onDisk, 'sec').name,
      byId(onDisk, 'co').name,
      byId(onDisk, 'fr').name,
      byId(onDisk, 'ic').icon,
    ],
    [
      BOARD_FORMAT,
      'Zqcolour from layers',
      'Zqsection from layers',
      'Zqheader from layers',
      'Zqscreen from layers',
      'star',
    ],
    'the board file says its format and holds each name as name, and the icon as icon',
  );

  // a template and a copy of format 3 are upgraded, one of the current format is not
  const tpl = (tag: string, v: number, more: Record<string, unknown>) => ({
    id: `t-${tag}`,
    name: tag,
    mode: 'add',
    links: [],
    v,
    cards: [card('a', typeAt(v, 'coll'), { kids: [], ...more })],
  });
  const usedAs = async (v: number, more: Record<string, unknown>) => {
    const before = (await cardsOnPage()).length;
    await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), tpl(`Zq${v}`, v, more));
    return rec((await cardsOnPage()).slice(before)[0]);
  };
  const fromThree = await usedAs(3, { text: 'Zqtplold' });
  assert.deepStrictEqual(
    [fromThree.name, has(fromThree, 'text')],
    ['Zqtplold', [false]],
    'a format 3 template is upgraded',
  );
  const fromNow = await usedAs(BOARD_FORMAT, { text: 'Zqtplnow' });
  assert.deepStrictEqual(
    [fromNow.text, has(fromNow, 'name')],
    ['Zqtplnow', [false]],
    'one of the current format is not',
  );

  const keep = (v: number, more: Record<string, unknown>) =>
    page.evaluate(([clip]) => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), [
      { v, from: 'elsewhere', text: 'x', links: [], cards: [card('c', typeAt(v, 'swatch'), { hex: '#fff', ...more })] },
    ] as const);
  const pasted = async (v: number, more: Record<string, unknown>) => {
    await keep(v, more);
    await page.reload();
    await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
    const before = (await cardsOnPage()).length;
    await page.evaluate(() => window.__fenmyr.pasteCards());
    return rec((await cardsOnPage()).slice(before)[0]);
  };
  const copyThree = await pasted(3, { label: 'Zqcopyold' });
  assert.deepStrictEqual(
    [copyThree.name, has(copyThree, 'label')],
    ['Zqcopyold', [false]],
    'a format 3 copy is upgraded when pasted',
  );
  const copyNow = await pasted(BOARD_FORMAT, { label: 'Zqcopynow' });
  assert.deepStrictEqual(
    [copyNow.label, has(copyNow, 'name')],
    ['Zqcopynow', [false]],
    'one of the current format is not',
  );

  // Find matches each name, as it is now
  for (const [word, id] of [
    ['zqcolour from layers', 'sw'],
    ['zqsection from layers', 'sec'],
    ['zqheader from layers', 'co'],
    ['zqscreen from layers', 'fr'],
    ['zqshown', 'co2'],
  ] as const) {
    const found = await search(word);
    assert.deepStrictEqual([found.count, found.cur], ['1 of 1', [id]], `Find matches the name of ${id}`);
    await leaveFind();
  }
  const star = await search('star');
  assert.deepStrictEqual([star.count, star.cur], ['1 of 1', ['ic']], 'and Find still matches an icon by its glyph');
  await leaveFind();

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT NAMES PAGE OK');
} finally {
  await l.close();
}
