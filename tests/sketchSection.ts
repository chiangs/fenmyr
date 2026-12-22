// Name sketch (#564). With only pen strokes selected the selection bar offers Name sketch in place of Create section, and
// a click makes a section with look: sketch exactly 14 px around those strokes, drawn as a dashed outline with a small name
// tag and no glass in light and in dark, and opens its name for typing. Typing Sign up and Enter names the sketch, a note
// among the selection brings Create section back, and the look is still there after a reload. The same rule holds for
// Ctrl+Alt+G and the right-click menu: strokes only make a sketch section and the menu says Name sketch, anything else
// makes a glass section and the menu says Create section.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Card } from '../src/shared/model.ts';
import { sketchesOf } from '../src/shared/sketches.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';

const PAD = 14;
const stroke = (id: string, x: number, y: number): Card => ({
  id,
  type: 'drawing',
  x,
  y,
  w: 60,
  h: 40,
  ow: 60,
  oh: 40,
  pts: [
    [5, 5, 0],
    [55, 35, 120],
  ],
});
const cards: Card[] = [
  stroke('a1', 100, 100),
  stroke('a2', 180, 130),
  stroke('a3', 260, 100),
  // far from the three, and so not part of their sketch
  stroke('far', 1000, 100),
  { id: 'n1', type: 'note', x: 100, y: 500, w: 220, h: 140, body: 'A note' },
  // three more trios, one for the keys and one for the menu, each apart from the rest so they sketch alone, and a note
  // with a stroke beside it that nothing else is near
  stroke('k1', 100, 250),
  stroke('k2', 180, 280),
  stroke('k3', 260, 250),
  stroke('m1', 500, 250),
  stroke('m2', 580, 280),
  stroke('m3', 660, 250),
  { id: 'n2', type: 'note', x: 1400, y: 250, w: 220, h: 140, body: 'Another note' },
  stroke('c1', 1660, 280),
  { id: 'glass', type: 'section', x: 700, y: 400, w: 400, h: 240, name: 'Glass' },
];
const MINE = ['a1', 'a2', 'a3'];
const BY_KEY = ['k1', 'k2', 'k3'];
const BY_MENU = ['m1', 'm2', 'm3'];
const MIXED = ['n2', 'c1'];

const l = await launch({
  boards: [{ id: 'sk', name: 'Sketch', cards, links: [], tray: [] }],
  open: 'sk',
});
const { page } = l;
// wide enough that no group tucks into ···, so the buttons are on the bar to be found
await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(2600, 900));
await still(page);

async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}

const SKETCH_BTN = '#selbar [data-sb="sketch"]';
const SECTION_BTN = '#selbar [data-sb="section"]';
const pick = async (ids: string[]) => {
  await page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
  await page.waitForFunction(() => document.getElementById('selbar')?.classList.contains('on'));
  await still(page);
};
const count = (sel: string) => page.locator(sel).count();
const sections = () => page.evaluate(() => window.__fenmyr.board.cards.filter(c => c.type === 'section'));
const made = async () => (await sections()).find(c => c.id !== 'glass');

await check('three strokes offer Name sketch, not Create section', async () => {
  await pick(MINE);
  await page.waitForSelector(SKETCH_BTN);
  assert.strictEqual((await page.locator(SKETCH_BTN).textContent())?.trim(), 'Name sketch');
  assert.strictEqual(
    await page.locator(SKETCH_BTN).getAttribute('data-tip'),
    'Name these strokes as one sketch',
    'with its tip',
  );
  assert.strictEqual(await count(SECTION_BTN), 0, 'and Create section is not');
});

await check('a note and a stroke offer Create section, not Name sketch', async () => {
  await pick(['n1', 'a1']);
  await page.waitForSelector(SECTION_BTN);
  assert.strictEqual((await page.locator(SECTION_BTN).textContent())?.trim(), 'Create section');
  assert.strictEqual(await count(SKETCH_BTN), 0, 'and Name sketch is not');
});

await check('a click makes a sketch section 14 px around exactly those strokes, open for its name', async () => {
  await pick(MINE);
  await page.click(SKETCH_BTN);
  await page.waitForFunction(() => window.__fenmyr.board.cards.some(c => c.type === 'section' && c.id !== 'glass'));
  const s = await made();
  assert(s && s.type === 'section', 'a section was made');
  assert.strictEqual(s.look, 'sketch', 'its look is a sketch');
  assert.strictEqual(s.name, '', 'with no name yet');
  const mine = cards.filter(c => MINE.includes(c.id));
  const [x0, y0] = [Math.min(...mine.map(c => c.x)), Math.min(...mine.map(c => c.y))];
  const [x1, y1] = [Math.max(...mine.map(c => c.x + c.w)), Math.max(...mine.map(c => c.y + c.h))];
  assert.deepStrictEqual(
    [s.x, s.y, s.w, s.h],
    [x0 - PAD, y0 - PAD, x1 - x0 + PAD * 2, y1 - y0 + PAD * 2],
    '14 px of room on every side of the three strokes, and none for the far one',
  );
  assert.strictEqual(await count(`#cards .card.section.look-sketch[data-id="${s.id}"]`), 1, 'it wears look-sketch');
  assert.strictEqual(await count('#cards .card.section.look-sketch'), 1, 'and the glass section does not');
  await page.waitForFunction(
    id => window.__fenmyr.editing === id && !!document.activeElement?.matches('.card.section .sec-name .text'),
    s.id,
  );
  assert.strictEqual(
    await page.evaluate(() => getComputedStyle(document.activeElement ?? document.body, '::before').content),
    '"Name"',
    'rename is focused, with the Name placeholder showing',
  );
});

await check('typing Sign up and Enter names the sketch', async () => {
  await page.keyboard.type('Sign up');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
  const s = await made();
  assert(s && s.type === 'section', 'the section is still there');
  assert.strictEqual(s.name, 'Sign up', 'named Sign up');
  assert.strictEqual(await page.locator('#cards .card.look-sketch .sec-name .text').textContent(), 'Sign up');
  const sketch = sketchesOf(await page.evaluate(() => window.__fenmyr.board.cards)).find(k => k.in?.id === s.id);
  assert.deepStrictEqual(
    [sketch?.in?.name, sketch?.strokes],
    ['Sign up', MINE],
    'the sketch of those three strokes is named by its section, and the far stroke is not in it',
  );
});

// a rule that sets the same background and shadow in dark, as the glass has: the sketch section must beat it in both
// modes, and the glass section is the proof that the dark rule applies here
for (const mode of ['light', 'dark'] as const) {
  await check(`in ${mode} the sketch section is a dashed outline with a small tag and no glass`, async () => {
    await page.evaluate(m => document.body.classList.toggle('dark', m === 'dark'), mode);
    await still(page);
    const s = await made();
    assert(s);
    const look = (id: string) =>
      page.evaluate(id => {
        const el = document.querySelector(`#cards [data-id="${id}"]`),
          glass = el && getComputedStyle(el.querySelector('.sec-glass') ?? el),
          tag = el && getComputedStyle(el.querySelector('.sec-name') ?? el);
        return {
          background: glass?.backgroundImage,
          fill: glass?.backgroundColor,
          shadow: glass?.boxShadow,
          blur: glass?.backdropFilter,
          edge: glass?.borderTopStyle,
          radius: glass?.borderTopLeftRadius,
          tagSize: tag?.fontSize,
          tagWeight: tag?.fontWeight,
          tagShadow: tag?.boxShadow,
          tagBorder: tag?.borderTopWidth,
        };
      }, id);
    const sketch = await look(s.id);
    assert.deepStrictEqual(
      sketch,
      {
        background: 'none',
        fill: 'rgba(0, 0, 0, 0)',
        shadow: 'none',
        blur: 'none',
        edge: 'dashed',
        radius: '14px',
        tagSize: '12px',
        tagWeight: '600',
        tagShadow: 'none',
        tagBorder: '1px',
      },
      `the outline and tag, with nothing behind them in ${mode}`,
    );
    const glass = await look('glass');
    // glass is a gradient where the panels are solid or glass, and a well (the panel's colour with the inset shadow) in a raised look
    assert.ok(
      glass.background !== 'none' || (glass.fill !== 'rgba(0, 0, 0, 0)' && glass.shadow !== 'none'),
      `a section that is not a sketch still has its gradient or its well in ${mode}`,
    );
    assert.strictEqual(glass.edge, 'none', 'and no dashed outline');
  });
}

await check('the tag sits on the top edge at the left, and selecting it outlines with the same corners', async () => {
  await page.evaluate(() => document.body.classList.remove('dark'));
  const s = await made();
  assert(s);
  await page.evaluate(id => window.__fenmyr.selectOnly([id]), s.id);
  await still(page);
  const box = await rect(page, `#cards [data-id="${s.id}"]`),
    tag = await rect(page, `#cards [data-id="${s.id}"] .sec-name`);
  const zoom = box.width / s.w;
  assert(Math.abs(tag.x - box.x - 10 * zoom) <= 1.5, 'the tag starts 10 px in');
  assert(tag.y < box.y && tag.y + tag.height > box.y, 'and straddles the top edge');
  const ring = await page.evaluate(id => {
    const el = document.querySelector(`#cards [data-id="${id}"]`);
    return el ? getComputedStyle(el, '::after').borderTopLeftRadius : null;
  }, s.id);
  assert.strictEqual(ring, '14px', 'the selection outline follows the 14 px corners');
});

await check('after a save and a reload the section is still a sketch', async () => {
  await page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
  const file = JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', 'sk.json'), 'utf8'));
  const named = file.cards.find((c: Card) => c.type === 'section' && c.name === 'Sign up');
  assert.strictEqual(named?.look, 'sketch', 'the file keeps its look');
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await still(page);
  const s = await made();
  assert(s && s.type === 'section');
  assert.deepStrictEqual([s.look, s.name], ['sketch', 'Sign up'], 'it reads back as a sketch named Sign up');
  assert.strictEqual(await count(`#cards .card.section.look-sketch[data-id="${s.id}"]`), 1, 'and is drawn as one');
});

// the same choice from the keys and the menu: the new section is the one id that was not there before
const sectionIds = async () => (await sections()).map(c => c.id);
const madeSince = async (before: string[]) => {
  await page.waitForFunction(
    n => window.__fenmyr.board.cards.filter(c => c.type === 'section').length > n,
    before.length,
  );
  const s = (await sections()).find(c => !before.includes(c.id));
  assert(s && s.type === 'section', 'a section was made');
  return s;
};
const around = (ids: string[], pad: { side: number; top: number; bottom: number }) => {
  const mine = cards.filter(c => ids.includes(c.id)),
    [x0, y0] = [Math.min(...mine.map(c => c.x)), Math.min(...mine.map(c => c.y))],
    [x1, y1] = [Math.max(...mine.map(c => c.x + c.w)), Math.max(...mine.map(c => c.y + c.h))];
  return [x0 - pad.side, y0 - pad.top, x1 - x0 + pad.side * 2, y1 - y0 + pad.top + pad.bottom];
};
const SKETCH_PADS = { side: PAD, top: PAD, bottom: PAD };
// a glass section leaves 36 px at the sides and the bottom and 58 above for its name
const GLASS_PADS = { side: 36, top: 58, bottom: 36 };
const nameOpen = (id: string) =>
  page.waitForFunction(
    id => window.__fenmyr.editing === id && !!document.activeElement?.matches('.card.section .sec-name .text'),
    id,
  );
const finishName = async (name: string) => {
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
};
const menuFor = async (id: string) => {
  const box = await rect(page, `#cards [data-id="${id}"]`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await page.waitForSelector('#rowMenu button');
  return (await page.locator('#rowMenu button').allTextContents()).map(t => t.trim());
};
// the key is written in Mac symbols and the app spells it out for the computer it runs on
const WRAP_ITEM = /^(Name sketch|Create section)\s+(⌥⌘G|Ctrl\+Alt\+G)$/;
const wrapItem = (items: string[]) => items.filter(t => WRAP_ITEM.test(t));

await check('Ctrl+Alt+G on three strokes makes a sketch section round exactly them, open for its name', async () => {
  const before = await sectionIds();
  await pick(BY_KEY);
  await page.keyboard.press('Control+Alt+g');
  const s = await madeSince(before);
  assert.strictEqual(s.look, 'sketch', 'its look is a sketch, not glass');
  assert.deepStrictEqual([s.x, s.y, s.w, s.h], around(BY_KEY, SKETCH_PADS), '14 px round the three strokes');
  await nameOpen(s.id);
  const sketch = sketchesOf(await page.evaluate(() => window.__fenmyr.board.cards)).find(k => k.in?.id === s.id);
  assert.deepStrictEqual(sketch?.strokes, BY_KEY, 'and it holds those three strokes and no others');
  await finishName('By key');
});

await check('the right-click menu on three selected strokes says Name sketch and makes a sketch section', async () => {
  const before = await sectionIds();
  await pick(BY_MENU);
  const items = await menuFor('m1');
  assert.strictEqual(wrapItem(items).length, 1, `one item wraps the selection: ${items.join(' | ')}`);
  assert.match(wrapItem(items)[0] ?? '', /^Name sketch\s+(⌥⌘G|Ctrl\+Alt\+G)$/, 'and it says Name sketch');
  await page.locator('#rowMenu button', { hasText: 'Name sketch' }).click();
  const s = await madeSince(before);
  assert.strictEqual(s.look, 'sketch', 'its look is a sketch, not glass');
  assert.deepStrictEqual([s.x, s.y, s.w, s.h], around(BY_MENU, SKETCH_PADS), '14 px round the three strokes');
  await nameOpen(s.id);
  await finishName('By menu');
});

await check('a note and a stroke say Create section in the menu, and Ctrl+Alt+G makes glass', async () => {
  const before = await sectionIds();
  await pick(MIXED);
  const items = await menuFor('n2');
  assert.strictEqual(wrapItem(items).length, 1, `one item wraps the selection: ${items.join(' | ')}`);
  assert.match(wrapItem(items)[0] ?? '', /^Create section\s+(⌥⌘G|Ctrl\+Alt\+G)$/, 'and it says Create section');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('rowMenu'));
  await pick(MIXED);
  await page.keyboard.press('Control+Alt+g');
  const s = await madeSince(before);
  assert.strictEqual(s.look, undefined, 'it has no look, so it is glass');
  assert.strictEqual(s.name, 'Section', 'named Section until it is renamed');
  assert.deepStrictEqual([s.x, s.y, s.w, s.h], around(MIXED, GLASS_PADS), 'with the glass section’s room round both');
  await nameOpen(s.id);
  await finishName('Both');
});

assert.deepStrictEqual(l.errors, [], 'the page logged no error');
await l.close();
console.log('SKETCH SECTION OK');
