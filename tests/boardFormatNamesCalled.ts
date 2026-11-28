// Where the app calls a card by a part that is not its words, a name is what it calls a colour, a section, a collection and
// a screen, and an icon is called by the glyph it draws: the chip that says what Myra sees, the copy's text, the name an
// image of it is saved under, and what its place in Unsorted says. Format 4, so no key is moved on the way in.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, y: number, w: number, h: number, more: Record<string, unknown>) =>
  card(id, type, { x, y, w, h, r: 0, ...more });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  cards: [
    at('sw', 'swatch', 60, 140, 120, 150, { hex: '#c0ffee', name: 'Zqcolour' }),
    at('sec', 'section', 60, 360, 300, 180, { name: 'Zqsection' }),
    at('co', 'coll', 400, 140, 288, 200, { name: 'Zqcollection', kids: [] }),
    at('fr', 'frame', 740, 100, 240, 420, { name: 'Zqscreen', device: 'Custom' }),
    at('ic', 'icon', 1040, 140, 28, 28, { icon: 'star' }),
  ],
  tray: [
    at('tco', 'coll', 0, 0, 288, 200, { name: 'Zqtraycoll', kids: [] }),
    at('tsec', 'section', 0, 0, 300, 180, { name: 'Zqtraysec' }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true });
const { page } = l;
const IDS = ['sw', 'sec', 'co', 'fr', 'ic'] as const;
// where each card can be pointed at to open its menu
const AT: Record<(typeof IDS)[number], string> = {
  sw: '.hex',
  sec: '.sec-name',
  co: '.coll-head',
  fr: '.fr-name',
  ic: 'svg',
};
try {
  // Unsorted shows a collection and a section by their names
  assert.deepStrictEqual(
    await page.evaluate(() => [...document.querySelectorAll('#trayList .tray-item')].map(e => e.textContent)),
    ['Zqtraycoll', 'Zqtraysec'],
    'Unsorted shows a collection and a section by their names',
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
      'Colour · “Zqcolour”',
      'Section · “Zqsection”',
      'Collection · “Zqcollection”',
      'Screen · “Zqscreen”',
      'Icon · “star”',
    ],
    'the chip names a card by its name, and an icon by its glyph',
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
    ['Zqcolour', 'Zqsection', 'Zqcollection', 'Zqscreen', 'star'],
    'a copy’s text is a card’s name, or an icon’s glyph',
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
    const box = await page.locator(`#cards [data-id="${id}"] ${AT[id]}`).first().boundingBox();
    assert.ok(box, `${id} is on the board`);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await page.getByText('Export as image', { exact: true }).click();
    await page.waitForFunction(k => Reflect.get(window, 'exported').length > k, k);
    await still(page);
  }
  assert.deepStrictEqual(
    await page.evaluate(() => Reflect.get(window, 'exported')),
    ['Zqcolour', 'Zqsection', 'Zqcollection', 'Zqscreen', 'star'],
    'an image of a card is saved under its name, or an icon’s glyph',
  );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT NAMES CALLED OK');
} finally {
  await l.close();
}
