// What the app does with the label on top of a card, stored as `label` (format 4 to 5): a board of format 1 or 4 draws each
// pill, a picture's caption among them, and holds it as label; it is edited in place and added and removed from the
// selection bar, and the bar follows a change made by other means; Layers calls a picture by its caption; Find matches the
// pill; the board file keeps it; and a template and a copy of format 4 are upgraded when used or pasted. Myra's side is
// tests/boardFormatLabelMyra.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, byId, card, rec } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown>) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
// in format 1, as a board written before any of this: no v, a pill as tagText, and a colour's name as label
const onPage = board('b1', {
  cards: [
    at('n1', 'note', 60, 330, 220, 140, { name: 'Zqnote', text: 'Zqwords', tagText: 'Zqpill', color: 'butter' }),
    at('n2', 'note', 340, 330, 220, 140, { name: 'Zqbare', text: 'Zqnone', color: 'mint' }),
    at('im', 'image', 620, 330, 200, 160, { src: 'stamps/myra-happy.png', tagText: 'Zqcaption' }),
    at('sw', 'swatch', 880, 330, 120, 150, { hex: '#c0ffee', label: 'Zqcolour', tagText: 'Zqswatchpill' }),
    at('td', 'todo', 1060, 330, 240, 180, {
      text: 'Zqlist',
      items: [{ t: 'one', done: false }],
      tagText: 'Zqlistpill',
    }),
  ],
  tray: [at('tn', 'note', 0, 0, 220, 140, { text: 'Zqtray', tagText: 'Zqtraypill' })],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true });
const { page } = l;
const dir = (name: string) => path.join(l.data, 'fenmyr', name);
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards ?? [])));
const stored = async (id: string) => (await cardsOnPage()).find(c => c.id === id) ?? {};
const has = (c: Record<string, unknown>, ...keys: string[]) => keys.map(k => k in c);
const pill = (id: string) =>
  page.evaluate(id => document.querySelector(`#cards [data-id="${id}"] > .card-label`)?.textContent ?? null, id);
const select = async (id: string) => {
  await page.evaluate(id => {
    window.__fenmyr.selectOnly([id]);
    window.__fenmyr.applyToolbar();
  }, id);
  await still(page);
};
// the shared tooltip moves a button's title to data-tt once it has seen it
const barTip = () =>
  page.evaluate(() => {
    const b = document.querySelector('#selbar [data-sb="label"]');
    return b?.getAttribute('data-tt') ?? b?.getAttribute('title') ?? null;
  });
const blur = () =>
  page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
const layerNames = () =>
  page.evaluate(() => [...document.querySelectorAll('#layers .ly-n')].map(e => e.textContent ?? ''));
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
  // a format 1 board draws each pill, and holds it as label
  assert.deepStrictEqual(
    await Promise.all(['n1', 'n2', 'im', 'sw', 'td'].map(pill)),
    ['Zqpill', null, 'Zqcaption', 'Zqswatchpill', 'Zqlistpill'],
    'a note, a picture, a colour and a checklist of a format 1 board draw their pills, and a note with none draws none',
  );
  assert.deepStrictEqual(
    (await Promise.all(['n1', 'im', 'sw', 'td'].map(stored))).map(c => [c.label, has(c, 'tagText')]),
    [
      ['Zqpill', [false]],
      ['Zqcaption', [false]],
      ['Zqswatchpill', [false]],
      ['Zqlistpill', [false]],
    ],
    'and hold each as label, with no tagText',
  );
  assert.deepStrictEqual(
    [(await stored('sw')).name, has(await stored('sw'), 'text')],
    ['Zqcolour', [false]],
    'a colour with a label and a pill is named by the one and wears the other',
  );
  const inTray = await page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.tray[0] ?? null)));
  assert.deepStrictEqual([inTray?.label, 'tagText' in inTray], ['Zqtraypill', false], 'a card in the tray too');

  // Layers calls a picture by its caption
  assert.ok((await layerNames()).includes('Zqcaption'), 'Layers calls a picture by its caption');

  // the pill is edited in place: into label, and an emptied one is taken off
  await page.evaluate(() => {
    window.__fenmyr.selectOnly([]);
    window.__fenmyr.applyToolbar();
  });
  await page.dblclick('#cards [data-id="n1"] > .card-label');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Zqpill edited');
  await blur();
  await still(page);
  assert.deepStrictEqual(
    [await pill('n1'), (await stored('n1')).label, has(await stored('n1'), 'tagText')],
    ['Zqpill edited', 'Zqpill edited', [false]],
    'a pill is edited in place into label',
  );
  await page.dblclick('#cards [data-id="n1"] > .card-label');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await blur();
  await still(page);
  assert.deepStrictEqual(
    [await pill('n1'), has(await stored('n1'), 'label', 'tagText')],
    [null, [false, false]],
    'and one emptied is taken off, and leaves no label behind',
  );

  // the bar adds and removes it
  await select('n2');
  assert.strictEqual(await barTip(), 'Add a label', 'the bar of a note with none offers to add one');
  await page.click('#selbar [data-sb="label"]');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Zqadded');
  await blur();
  await still(page);
  assert.deepStrictEqual(
    [await pill('n2'), (await stored('n2')).label, has(await stored('n2'), 'tagText')],
    ['Zqadded', 'Zqadded', [false]],
    'Add a label puts the words typed in label',
  );
  await select('n2');
  assert.strictEqual(await barTip(), 'Remove the label', 'the bar then offers to remove it');
  await page.click('#selbar [data-sb="label"]');
  await still(page);
  assert.deepStrictEqual(
    [await pill('n2'), has(await stored('n2'), 'label')],
    [null, [false]],
    'and Remove the label takes the pill off the card and the key out of it',
  );
  await select('im');
  assert.strictEqual(await barTip(), 'Remove the label', 'a picture’s bar says label, as every card’s does');
  await page.click('#selbar [data-sb="label"]');
  await still(page);
  assert.deepStrictEqual(
    [await pill('im'), has(await stored('im'), 'label')],
    [null, [false]],
    'and removing it clears the same key',
  );

  // the bar follows a label set by other means, as when Myra edits one
  await select('n2');
  assert.strictEqual(await barTip(), 'Add a label', 'the bar of a note with none offers to add one');
  await page.evaluate(() => window.__fenmyr.applyMyra({ say: 'Done', edit: [{ id: 'n2', label: 'Zqother' }] }, 'q'));
  await page.evaluate(() => window.__fenmyr.applyToolbar());
  // the bar is drawn a frame after the card changes, and later still when motion starts late
  await page
    .waitForFunction(
      () => {
        const b = document.querySelector('#selbar [data-sb="label"]');
        return (b?.getAttribute('data-tt') ?? b?.getAttribute('title')) === 'Remove the label';
      },
      undefined,
      { timeout: 3000 },
    )
    .catch(() => {});
  assert.strictEqual(await barTip(), 'Remove the label', 'and says to remove it once one is set another way');
  await page.evaluate(() => window.__fenmyr.selectOnly([]));

  // what the board holds when saved: save() says saving until the write that has the last change is done
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir('boards'), 'b1.json'), 'utf8'));
  assert.deepStrictEqual(
    [
      onDisk.v,
      byId(onDisk, 'td').label,
      byId(onDisk, 'sw').label,
      byId(onDisk, 'sw').name,
      has(byId(onDisk, 'n1'), 'label'),
      has(byId(onDisk, 'im'), 'label'),
      JSON.stringify(onDisk).includes('tagText'),
    ],
    [BOARD_FORMAT, 'Zqlistpill', 'Zqswatchpill', 'Zqcolour', [false], [false], false],
    'the board file says its format and holds each pill as label, a removed one as none, and no tagText anywhere',
  );
  assert.deepStrictEqual(
    [rec(onDisk.tray[0]).label, has(rec(onDisk.tray[0]), 'tagText')],
    ['Zqtraypill', [false]],
    'a card in Unsorted too',
  );

  // a template and a copy of format 4 are upgraded, one of the current format is not
  const tpl = (v: number, more: Record<string, unknown>) => ({
    id: `t-${v}`,
    name: `Zq${v}`,
    mode: 'add',
    links: [],
    v,
    cards: [card('a', 'note', more)],
  });
  const usedAs = async (v: number, more: Record<string, unknown>) => {
    const before = (await cardsOnPage()).length;
    await page.evaluate(t => window.__fenmyr.useTemplate(t, 'add'), tpl(v, more));
    return rec((await cardsOnPage()).slice(before)[0]);
  };
  const fromFour = await usedAs(4, { tagText: 'Zqtplold' });
  assert.deepStrictEqual(
    [fromFour.label, has(fromFour, 'tagText')],
    ['Zqtplold', [false]],
    'a format 4 template is upgraded',
  );
  const fromNow = await usedAs(BOARD_FORMAT, { label: 'Zqtplnow', tagText: 'Zqstray' });
  assert.deepStrictEqual([fromNow.label, fromNow.tagText], ['Zqtplnow', 'Zqstray'], 'one of the current format is not');

  const keep = (v: number, more: Record<string, unknown>) =>
    page.evaluate(([clip]) => localStorage.setItem('fenmyr:clip', JSON.stringify(clip)), [
      { v, from: 'elsewhere', text: 'x', links: [], cards: [card('c', 'image', more)] },
    ] as const);
  const pasted = async (v: number, more: Record<string, unknown>) => {
    await keep(v, more);
    await page.reload();
    await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
    const before = (await cardsOnPage()).length;
    await page.evaluate(() => window.__fenmyr.pasteCards());
    return rec((await cardsOnPage()).slice(before)[0]);
  };
  const copyFour = await pasted(4, { tagText: 'Zqcopyold' });
  assert.deepStrictEqual(
    [copyFour.label, has(copyFour, 'tagText')],
    ['Zqcopyold', [false]],
    'a format 4 copy is upgraded when pasted',
  );
  const copyNow = await pasted(BOARD_FORMAT, { label: 'Zqcopynow' });
  assert.deepStrictEqual(
    [copyNow.label, has(copyNow, 'tagText')],
    ['Zqcopynow', [false]],
    'one of the current format is not',
  );

  // Find matches a pill as it is now, a card's caption among them
  for (const [word, id] of [
    ['zqlistpill', 'td'],
    ['zqswatchpill', 'sw'],
    ['zqother', 'n2'],
  ] as const) {
    const found = await search(word);
    assert.deepStrictEqual([found.count, found.cur], ['1 of 1', [id]], `Find matches the pill of ${id}`);
    await leaveFind();
  }
  assert.strictEqual((await search('zqcaption')).count, 'No matches', 'and not a caption that was taken off');
  await leaveFind();

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
} finally {
  await l.close();
}

// a board saved in format 4, as the build before this one wrote it, draws its pills and saves them as label
const four = board('b4', {
  v: 4,
  cards: [
    at('n', 'note', 60, 330, 220, 140, { title: 'Zqfour', text: 'Zqwords', tagText: 'Zqfourpill' }),
    at('sw', 'swatch', 340, 330, 120, 150, { hex: '#c0ffee', name: 'Zqcolour', tagText: 'Zqfourswatch' }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
const k = await launch({ boards: [four], open: 'b4' });
try {
  const seen = await k.page.evaluate(() =>
    ['n', 'sw'].map(id => document.querySelector(`#cards [data-id="${id}"] > .card-label`)?.textContent ?? null),
  );
  assert.deepStrictEqual(seen, ['Zqfourpill', 'Zqfourswatch'], 'a format 4 board draws its pills');
  await k.page.dblclick('#cards [data-id="n"] > .card-label');
  await k.page.keyboard.press('Control+A');
  await k.page.keyboard.type('Zqfourpill moved');
  await k.page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await k.page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved', undefined, {
    polling: 50,
  });
  const file = JSON.parse(fs.readFileSync(path.join(k.data, 'fenmyr', 'boards', 'b4.json'), 'utf8'));
  assert.deepStrictEqual(
    [
      file.v,
      byId(file, 'n').label,
      byId(file, 'sw').label,
      byId(file, 'sw').name,
      JSON.stringify(file).includes('tagText'),
    ],
    [BOARD_FORMAT, 'Zqfourpill moved', 'Zqfourswatch', 'Zqcolour', false],
    'and the file it saves says the current format, holds each as label, and keeps the colour’s name',
  );
  assert.deepStrictEqual(k.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT LABEL PAGE OK');
} finally {
  await k.close();
}
