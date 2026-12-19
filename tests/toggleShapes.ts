// A group of icon toggles in the raised look (#1041) is a row of the same circles, chosen or not, pointed at or not: Bold,
// Italic, Underline and Strikethrough and the alignment on the bar of a note, a checklist and a title, and a doc's toolbar
// and its alignment choices. B I U S were once narrower than they were tall, so a chosen one's accent was an oval beside
// a round one.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const cards = [
  { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note', bold: true },
  { id: 'k', type: 'checklist', x: 0, y: 200, w: 220, h: 120, r: 0, title: 'List', items: [], align: 'center' },
  { id: 't', type: 'bigTitle', x: 0, y: 400, w: 220, h: 60, r: 0, text: 'Title', align: 'right' },
  { id: 'doc', type: 'doc', x: 400, y: 0, w: 240, h: 52, r: 0, title: 'Plan', body: '<p>Words</p>' },
];
const board = { id: 'b', name: 'B', cards, links: [], wires: [], tray: [], view: { x: 300, y: 200, z: 1 } };

type Box = { name: string; w: number; h: number; r: number };
// every visible button in each group, with its box and its corner's radius
const groupsIn = (page: Page, groups: string, buttons = ':scope > button') =>
  page.evaluate(
    ([sel, buttons]) => {
      return [...document.querySelectorAll(sel)]
        .filter(g => g.checkVisibility())
        .map(g =>
          [...g.querySelectorAll<HTMLElement>(buttons)]
            .filter(b => b.checkVisibility())
            .map(b => {
              const r = b.getBoundingClientRect();
              return {
                name: `${b.getAttribute('aria-label') ?? b.title}${b.classList.contains('on') ? ' (chosen)' : ''}`,
                w: Math.round(r.width * 10) / 10,
                h: Math.round(r.height * 10) / 10,
                r: Number.parseFloat(getComputedStyle(b).borderTopLeftRadius),
              };
            }),
        );
    },
    [groups, buttons] as const,
  );

const evenCircles = (boxes: Box[][], what: string) => {
  assert.ok(boxes.flat().length > 0, `${what}: there are buttons to look at`);
  assert.ok(
    boxes.some(g => g.some(b => b.name.endsWith('(chosen)'))),
    `${what}: one of them is chosen, so its shape is held too`,
  );
  for (const group of boxes) {
    const first = group[0];
    if (!first) continue;
    for (const b of group) {
      assert.strictEqual(b.w, b.h, `${what}: ${b.name} is as wide as it is tall (${b.w} × ${b.h})`);
      assert.ok(b.r >= b.h / 2, `${what}: ${b.name} is fully round (radius ${b.r})`);
      assert.deepStrictEqual([b.w, b.h], [first.w, first.h], `${what}: ${b.name} is the size of ${first.name}`);
    }
  }
};

// the same, then again with the pointer on a button that is not chosen
const holds = async (page: Page, groups: string, what: string) => {
  evenCircles(await groupsIn(page, groups), what);
  const other = page.locator(`${groups} > button:not(.on)`).first();
  await other.hover();
  await still(page);
  evenCircles(await groupsIn(page, groups), `${what}, pointed at`);
};

const l = await launch({ boards: [board], open: 'b', settings: { keys: false, theme: 'light' } });
const { page } = l;
const c = checks();
try {
  for (const [id, what] of [
    ['n', 'a note'],
    ['k', 'a checklist'],
    ['t', 'a title'],
  ] as const)
    await c.check(`${what}'s B I U S and alignment are circles of one size`, async () => {
      await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
      await quiet(page);
      await holds(page, '#selbar .sb-sizes.sb-style', what);
    });

  await c.check("a doc's toolbar buttons and its alignment choices are circles of one size", async () => {
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await page.locator('#cards [data-id="doc"]').dblclick({ position: { x: 12, y: 15 } });
    await page.waitForSelector('#docview.on .dv-prose p');
    await page.click('#docview .dv-prose p');
    await page.keyboard.press('End');
    await page.keyboard.press('Shift+Home');
    await page.click('#dvTools [data-c="bold"]');
    await still(page);
    // the toolbar's own buttons, not Myra's, which is an action of its own; the style, the font and the size's − and +
    // hold words, not an icon
    const tools = await groupsIn(page, '#dvTools', ':scope > .dt-b');
    const icons = tools.map(g => g.filter(b => !['Text style', 'Font', 'Smaller', 'Bigger'].includes(b.name)));
    evenCircles(icons, "the doc's toolbar");
    await page.click('#dvTools [data-pop="align"]');
    await page.waitForFunction(() => document.querySelector('#dvPop')?.checkVisibility() === true);
    await holds(page, '#dvPop .dp-icons', "the doc's alignment");
  });
} finally {
  await l.close();
}
c.done();
