// A section can be made with nothing selected (#1164): ⌥⌘G on its own places one, and the Collection tool opens a picker
// of Collection and Section. A placed section drops empty with its name open, can be resized, goes in front of a section
// that holds it and behind one it covers. ⌥⌘G with cards selected still wraps them, and G still places a collection.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, rect, still } from './support/settled.ts';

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
// a big section with room for a placed one inside, a small one apart that a placed one can cover, and two loose notes
const cards = [
  section('big', 'Big', 100, 100, 900, 600),
  section('small', 'Small', 1200, 200, 160, 120),
  note('a', 1150, 600),
  note('b', 1350, 600),
];

const l = await launch({
  boards: [{ id: 'tool', name: 'Tool', cards, links: [], tray: [], view: { x: 0, y: 0, z: 0.7 } }],
  open: 'tool',
});
const { page } = l;
await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1600, 1000));
await still(page);

const c = checks();
const board = () => page.evaluate(() => window.__fenmyr.board.cards);
const ids = async () => (await board()).map(k => k.id);
const ghostOn = () => page.waitForFunction(() => !!document.querySelector('#ghost.on.section'));
// a click at this fraction of a card's element on the page
const clickIn = async (id: string, fx: number, fy: number) => {
  const r = await rect(page, `#cards [data-id="${id}"]`);
  await page.mouse.click(r.x + r.width * fx, r.y + r.height * fy);
};
// the section that was just dropped: its name is open, it is typed over and closed, and its id comes back
const nameDropped = async (name: string) => {
  await page.waitForFunction(() => !!document.activeElement?.matches('.card.section .sec-name .text'));
  const open = await page.evaluate(() => window.__fenmyr.editing);
  assert(open, 'a section name is open');
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
  await quiet(page, { motion: false });
  return open;
};
const clear = async () => {
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await still(page);
};

let inside = '';

await c.check('⌥⌘G with nothing selected places a section that drops empty with its name open', async () => {
  await clear();
  const before = (await board()).length;
  await page.keyboard.press('Control+Alt+g');
  await ghostOn();
  await clickIn('big', 0.3, 0.3);
  inside = await nameDropped('Inside');
  const all = await board(),
    made = all.find(k => k.id === inside);
  assert.strictEqual(all.length, before + 1, 'one card added');
  assert.strictEqual(made?.type, 'section', 'a section');
  // the size its ghost showed, read off the page so the test follows the ghost and not a number of its own
  const ghost = await page.evaluate(() => {
    const g = document.getElementById('ghost');
    return g ? [Number.parseFloat(g.style.width), Number.parseFloat(g.style.height)] : [];
  });
  assert.deepStrictEqual([made?.w, made?.h], ghost, 'as big as the ghost that followed the pointer');
  assert.strictEqual(made?.type === 'section' ? made.name : '', 'Inside', 'with the name typed');
});

await c.check('dropped inside a bigger section, it goes just in front of it', async () => {
  const order = await ids();
  assert.strictEqual(order.indexOf(inside), order.indexOf('big') + 1);
});

await c.check('it can be resized from its corner', async () => {
  await page.evaluate(id => window.__fenmyr.selectOnly([id]), inside);
  await page.waitForFunction(() => !!document.getElementById('rh')?.classList.contains('on'));
  const was = (await board()).find(k => k.id === inside),
    rh = await rect(page, '#rh');
  await page.mouse.move(rh.x + rh.width / 2, rh.y + rh.height / 2);
  await page.mouse.down();
  await page.mouse.move(rh.x + rh.width / 2 + 80, rh.y + rh.height / 2 + 50, { steps: 6 });
  await page.mouse.up();
  await quiet(page, { motion: false });
  const now = (await board()).find(k => k.id === inside);
  assert(was && now && now.w > was.w && now.h > was.h, 'wider and taller');
});

await c.check('the Collection tool opens a picker whose Section places a section', async () => {
  await clear();
  await page.click('#tools [data-add="coll"]');
  await page.waitForFunction(() => !!document.getElementById('collPick')?.classList.contains('on'));
  await page.click('#collPick [data-place="section"]');
  await ghostOn();
  // over the small section, which it covers
  await clickIn('small', 0.1, 0.1);
  const over = await nameDropped('Over');
  const order = await ids();
  assert(order.indexOf(over) < order.indexOf('small'), 'behind the section it covers, so that one’s tab shows');
});

await c.check('and whose Collection places a collection', async () => {
  await clear();
  const before = (await board()).filter(k => k.type === 'collection').length;
  await page.click('#tools [data-add="coll"]');
  await page.waitForFunction(() => !!document.getElementById('collPick')?.classList.contains('on'));
  await page.click('#collPick [data-place="coll"]');
  await page.waitForFunction(() => !!document.querySelector('#ghost.on.coll'));
  await clickIn('big', 0.7, 0.7);
  await page.waitForFunction(
    n => window.__fenmyr.board.cards.filter(k => k.type === 'collection').length === n,
    before + 1,
  );
  await clear();
});

await c.check('G still places a collection straight away', async () => {
  await clear();
  await page.keyboard.press('g');
  await page.waitForFunction(() => !!document.querySelector('#ghost.on.coll'));
  assert.strictEqual(await page.evaluate(() => document.getElementById('collPick')?.classList.contains('on')), false);
  await clear();
});

await c.check('⌥⌘G with cards selected still wraps them', async () => {
  await page.evaluate(() => window.__fenmyr.selectOnly(['a', 'b']));
  await page.waitForFunction(() => document.getElementById('selbar')?.classList.contains('on'));
  await still(page);
  await page.keyboard.press('Control+Alt+g');
  const wrapped = await nameDropped('Wrapped');
  const s = (await board()).find(k => k.id === wrapped),
    held = (await board()).filter(k => ['a', 'b'].includes(k.id));
  assert(
    s && held.every(k => k.x > s.x && k.y > s.y && k.x + k.w < s.x + s.w && k.y + k.h < s.y + s.h),
    'round both notes',
  );
});

await c.done();
await l.close();
