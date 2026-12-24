// Where the app calls a card by its words, a title is what it calls a note, a checklist, a doc and a canvas that has one:
// the chip that says what Myra sees, the copy's text, the name an image of it is saved under, the name a reminder gives
// it, and what its place in Unsorted says. A card is called by its title first, a recording too (its transcript comes
// first only in a copy's text and in Unsorted, which show a card's words), and a note with none by its body. Format 3, so
// no key is moved on the way in.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, y: number, more: Record<string, unknown>) =>
  card(id, type, { x, y, w: 200, h: 120, r: 0, ...more });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  cards: [
    at('n1', 'note', 60, 140, { title: 'Zqnote', body: 'Zqnotebody', due: '2099-12-31' }),
    at('t1', 'checklist', 300, 140, { title: 'Zqlist', items: [{ t: 'Zqitem' }], due: '2099-12-30' }),
    at('d1', 'doc', 540, 140, { title: 'Zqdoc', body: 'Zqdocbody' }),
    at('c1', 'canvas', 780, 140, { title: 'Zqcanvas' }),
    at('au', 'voiceMemo', 1020, 140, { title: 'Zqmemo', transcript: 'Zqtranscript' }),
    at('lk', 'link', 60, 380, { url: 'https://example.com/page', title: 'Zqlink' }),
    at('n2', 'note', 300, 380, { body: 'Zqwordsonly', due: '2099-12-29' }),
  ],
  tray: [
    at('tn', 'note', 0, 0, { title: 'Zqtraynote', body: 'Zqtraybody' }),
    at('tt', 'checklist', 0, 0, { title: 'Zqtraylist' }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true });
const { page } = l;
const IDS = ['n1', 't1', 'd1', 'c1', 'au', 'lk', 'n2'] as const;
try {
  // Unsorted shows a note's words, a link's title, and the heading of a checklist
  assert.deepStrictEqual(
    await page.evaluate(() => [...document.querySelectorAll('#trayList .tray-item')].map(e => e.textContent)),
    ['Zqtraybody', 'Zqtraylist'],
    'Unsorted shows a note by its words and a checklist by its title',
  );

  // the chip for the one card Myra sees
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  const chips: string[] = [];
  for (const id of IDS) {
    await page.evaluate(id => {
      window.__fenmyr.selectOnly([id]);
      window.__fenmyr.applyToolbar();
    }, id);
    await still(page);
    chips.push((await page.locator('#mcSees [data-chip="sel"] .mcs-t').first().textContent()) ?? '');
  }
  assert.deepStrictEqual(
    chips,
    [
      'Note · “Zqnote”',
      'Checklist · “Zqlist”',
      'Doc · “Zqdoc”',
      'Canvas · “Zqcanvas”',
      'Voice memo · “Zqmemo”',
      'Link · “Zqlink”',
      'Note · “Zqwordsonly”',
    ],
    'the chip names a card by its title, a recording too, and a note with none by its body',
  );

  // what a copy puts on the clipboard as text
  const copied = await page.evaluate(ids => {
    const texts: unknown[] = [];
    for (const id of ids) {
      window.__fenmyr.selectOnly([id]);
      texts.push(window.__fenmyr.copyCards()?.text);
    }
    return texts;
  }, IDS);
  assert.deepStrictEqual(
    copied,
    ['Zqnotebody', 'Zqlist', 'Zqdoc', 'Zqcanvas', 'Zqtranscript', 'Zqlink', 'Zqwordsonly'],
    'a copy’s text is a card’s words, else its title',
  );

  // the name an image of a card is saved under
  await page.evaluate(() => {
    Reflect.set(window, 'exported', []);
    window.Fenmyr.exportRect = async o => {
      const seen = Reflect.get(window, 'exported');
      if (Array.isArray(seen)) seen.push(o.name);
      return o.name;
    };
  });
  await page.click('#mcClose');
  await page.waitForFunction(() => !document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  for (const [k, id] of IDS.entries()) {
    await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
    await quiet(page, { motion: false });
    const box = await page.locator(`#cards [data-id="${id}"]`).boundingBox();
    assert.ok(box, `${id} is on the board`);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await page.getByText('Export as image', { exact: true }).click();
    await page.waitForFunction(k => Reflect.get(window, 'exported').length > k, k);
    await still(page);
  }
  assert.deepStrictEqual(
    await page.evaluate(() => Reflect.get(window, 'exported')),
    ['Zqnote', 'Zqlist', 'Zqdoc', 'Zqcanvas', 'Zqmemo', 'Zqlink', 'Zqwordsonly'],
    'an image of a card is saved under its title, a recording too, and a note with none under its body',
  );

  // what a reminder calls a card that is due
  const reminders = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('fenmyr:due') ?? '{}')));
  assert.deepStrictEqual(
    reminders.map(r => (typeof r === 'object' && r !== null && 'n' in r ? r.n : null)).sort(),
    ['Zqlist', 'Zqnote', 'Zqwordsonly'],
    'a reminder for a note or a checklist is named by its title, and for a note with none by its body',
  );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT TITLES NAMES OK');
} finally {
  await l.close();
}
