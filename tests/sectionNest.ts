// A section made round cards that already sit in a section goes just in front of that section, so its name tab is sharp
// and takes the click, and Layers lists it under the outer one. Send to back on it stops in front of the section that
// holds it. One made where no section holds the cards still goes behind every section. One that would come out as big as
// the section the cards sit in isn't made: that section's name opens instead (#1170).
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

// the room makeSection leaves round what it holds (GLASS_PAD in src/web/wireframe/sectionPad.ts)
const SIDE = 36;
const TOP = 58;
const note = (id: string, x: number, y: number) => ({ id, type: 'note', x, y, w: 160, h: 100, text: id });
const section = (id: string, name: string, x: number, y: number, w: number, h: number) => ({
  id,
  type: 'section',
  x,
  y,
  w,
  h,
  r: 0,
  name,
  color: 'white',
});
// a roomy section round a and b, one exactly as makeSection would draw round c and d, and e on its own
const cards = [
  section('outer', 'Outer', 300, 100, 560, 360),
  section('same', 'Same', 1000 - SIDE, 160 - TOP, 380 + SIDE * 2, 100 + TOP + SIDE),
  note('a', 400, 220),
  note('b', 620, 260),
  note('c', 1000, 160),
  note('d', 1220, 160),
  note('e', 400, 600),
];

const l = await launch({
  boards: [{ id: 'nest', name: 'Nest', cards, links: [], tray: [], view: { x: 0, y: 0, z: 0.8 } }],
  open: 'nest',
});
const { page } = l;
await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1600, 1000));
await still(page);

const c = checks();
const order = () => page.evaluate(() => window.__fenmyr.board.cards.map(k => k.id));
const pageOrder = () =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#cards > .card')].map(el => el.dataset.id ?? ''));
const pick = async (ids: string[]) => {
  await page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
  await page.waitForFunction(() => document.getElementById('selbar')?.classList.contains('on'));
  await still(page);
};
// ⌥⌘G round these cards, then the name typed and the edit closed; the id of the section whose name was open
const wrap = async (ids: string[], name: string) => {
  await pick(ids);
  await page.keyboard.press('Control+Alt+g');
  await page.waitForFunction(() => !!document.activeElement?.matches('.card.section .sec-name .text'));
  const open = await page.evaluate(() => window.__fenmyr.editing);
  assert(open, 'a section name is open');
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
  await quiet(page, { motion: false });
  return open;
};
// the card a click at the middle of this section's name tab lands on, with nothing selected
const tabHits = async (id: string) => {
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await still(page);
  return page.evaluate(id => {
    const r = document.querySelector(`#cards [data-id="${id}"] .sec-name`)?.getBoundingClientRect();
    if (!r) return null;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit?.closest<HTMLElement>('.card')?.dataset.id ?? null;
  }, id);
};

let inner = '';

await c.check('a section round cards in a section is made just in front of that section', async () => {
  inner = await wrap(['a', 'b'], 'Inner');
  assert.notStrictEqual(inner, 'outer', 'a new section, not the outer one renamed');
  const ids = await order();
  assert.strictEqual(ids.indexOf(inner), ids.indexOf('outer') + 1, 'it follows the outer section in the cards');
  assert(ids.indexOf(inner) < ids.indexOf('a'), 'and stays behind the cards it holds');
  const shown = await pageOrder();
  assert.strictEqual(shown.indexOf(inner), shown.indexOf('outer') + 1, 'its element follows the outer one’s');
});

await c.check('its name tab takes the click, and the outer section’s still does too', async () => {
  assert.strictEqual(await tabHits(inner), inner, 'the inner tab');
  assert.strictEqual(await tabHits('outer'), 'outer', 'the outer tab');
});

await c.check('Layers lists it under the outer section', async () => {
  await pick([inner]);
  await page.waitForFunction(id => !!document.querySelector(`#layers .ly[data-key="${id}"]`), inner);
  const depths = await page.evaluate(id => {
    const depth = (key: string) =>
      document.querySelector<HTMLElement>(`#layers .ly[data-key="${key}"]`)?.style.getPropertyValue('--d');
    return [depth('outer'), depth(id)];
  }, inner);
  assert.deepStrictEqual(depths, ['0', '1'], 'one step in from the outer row');
});

await c.check('Send to back on it stops just in front of the outer section', async () => {
  await pick([inner]);
  await page.keyboard.press('Control+Shift+BracketLeft');
  await quiet(page, { motion: false });
  const ids = await order();
  assert.strictEqual(ids.indexOf(inner), ids.indexOf('outer') + 1, 'still right after the outer section');
  assert.strictEqual(await tabHits(inner), inner, 'and its tab still takes the click');
});

await c.check('Send to back on the outer section still takes it to the very back', async () => {
  await pick(['outer']);
  await page.keyboard.press('Control+Shift+BracketLeft');
  await quiet(page, { motion: false });
  assert.strictEqual((await order())[0], 'outer');
});

await c.check('a section round cards no section holds goes behind every section', async () => {
  const lone = await wrap(['e'], 'Lone');
  assert.strictEqual((await order())[0], lone);
});

await c.check('one as big as the section its cards sit in opens that section’s name instead', async () => {
  const before = await order();
  const opened = await wrap(['c', 'd'], 'Renamed');
  assert.strictEqual(opened, 'same', 'the name that opened is the outer section’s');
  assert.deepStrictEqual(await order(), before, 'no section was added and nothing moved');
  const name = await page.evaluate(() => window.__fenmyr.board.cards.find(k => k.id === 'same'));
  assert.strictEqual(name?.type === 'section' ? name.name : '', 'Renamed', 'and it takes the name typed');
});

await c.done();
await l.close();
