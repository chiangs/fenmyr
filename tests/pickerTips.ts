// The Shapes and Containers pickers name their buttons with the shared tooltip, as the toolbar beside them does: below
// each button, at once, in the toolbar's colours and seen whole, in light and dark. No button keeps a title, which would
// draw the browser's own tooltip instead.
//   TIPS_SHOTS=<folder> node tests/pickerTips.ts    also saves a picture of the Section button's tooltip
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { tipKit } from './support/tipSeen.ts';

const l = await launch({
  boards: [
    {
      id: 'pick',
      name: 'Pick',
      cards: [{ id: 'n', type: 'note', x: 600, y: 400, w: 160, h: 100, text: 'n' }],
      links: [],
      tray: [],
      view: { x: 0, y: 0, z: 1 },
    },
  ],
  open: 'pick',
});
const { page } = l;
const { seen } = tipKit(page);
const c = checks();

const PICKERS = [
  { tool: 'shape', pick: 'shapePick', key: 'shape' },
  { tool: 'coll', pick: 'collPick', key: 'place' },
] as const;

for (const mode of ['light', 'dark'] as const) {
  await page.evaluate(on => document.body.classList.toggle('dark', on), mode === 'dark');
  await still(page);
  for (const { tool, pick, key } of PICKERS)
    await c.check(`${mode}: ${pick}'s tooltips are below their buttons, at once, and whole`, async () => {
      await page.click(`#tools [data-add="${tool}"]`);
      await page.waitForFunction(id => !!document.getElementById(id)?.classList.contains('on'), pick);
      await still(page);
      const buttons = await page.evaluate(
        ([id, key]) =>
          [...document.querySelectorAll<HTMLElement>(`#${id} button`)].map(b => ({
            v: b.getAttribute(`data-${key}`) ?? '',
            title: b.hasAttribute('title'),
          })),
        [pick, key],
      );
      assert(buttons.length > 1, `${pick} has its buttons`);
      assert(!buttons.some(b => b.title), `no ${pick} button keeps a title`);
      for (const { v } of buttons)
        await seen(`${mode}: ${pick} ${v}`, `#${pick} [data-${key}="${v}"]`, {
          at: 'below',
          surface: 'toolbar',
          delay: '0s',
          shot: v === 'section' ? `${mode}-containers-pick` : undefined,
        });
      await page.click(`#tools [data-add="${tool}"]`);
      await page.waitForFunction(id => !document.getElementById(id)?.classList.contains('on'), pick);
    });
}

await c.check('the Containers button names no key, and the picker’s Collection names G', async () => {
  const tips = await page.evaluate(() =>
    ['#tools [data-add="coll"]', '#collPick [data-place="coll"]'].map(q =>
      document.querySelector(q)?.getAttribute('data-tip'),
    ),
  );
  assert.deepStrictEqual(tips, ['Containers', 'Collection · G']);
});

c.done();
await l.close();
