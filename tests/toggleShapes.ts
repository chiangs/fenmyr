// A group of icon toggles in the raised look (#1041) is a row of the same circles, chosen or not, pointed at or not: Bold,
// Italic, Underline and Strikethrough on the bar of a note, a checklist and a title, and a doc's toolbar. B I U S were
// once narrower than they were tall, so a chosen one's accent was an oval beside a round one. Two chosen ones are pressed in,
// and circles that touched read as one sunken shape, so neighbours stand at least TOGGLE_GAP apart, the list formats beside
// B I U S and a doc's lists too. Alignment, one choice of a few, is the segmented control, which tests/segSelbar.ts holds.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const cards = [
  { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note', bold: true },
  { id: 'k', type: 'checklist', x: 0, y: 200, w: 220, h: 120, r: 0, title: 'List', items: [], italic: true },
  { id: 't', type: 'bigTitle', x: 0, y: 400, w: 220, h: 60, r: 0, text: 'Title', align: 'right' },
  { id: 'doc', type: 'doc', x: 400, y: 0, w: 240, h: 52, r: 0, title: 'Plan', body: '<p>Words</p>' },
];
const board = { id: 'b', name: 'B', cards, links: [], wires: [], tray: [], view: { x: 300, y: 200, z: 1 } };

// the room between two neighbouring circles of a group of toggles
const TOGGLE_GAP = 4;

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

// the room between each visible button of each group and the next, in pixels
const gapsIn = (page: Page, groups: string[]) =>
  page.evaluate(
    groups =>
      groups.map(sel => {
        const rs = [...document.querySelectorAll(sel)]
          .filter(b => b.checkVisibility())
          .map(b => ({ name: b.getAttribute('aria-label') ?? '', r: b.getBoundingClientRect() }));
        return rs.slice(1).map((b, i) => ({
          names: `${rs[i]?.name} and ${b.name}`,
          gap: Math.round((b.r.left - (rs[i]?.r.right ?? 0)) * 10) / 10,
        }));
      }),
    groups,
  );

const apart = async (page: Page, groups: string[], what: string) => {
  const gaps = (await gapsIn(page, groups)).flat();
  assert.ok(gaps.length > 0, `${what}: there are neighbours to measure`);
  for (const g of gaps) assert.ok(g.gap >= TOGGLE_GAP, `${what}: ${g.names} are ${g.gap} px apart, not ${TOGGLE_GAP}`);
};

// the room between a group's round ends and its first and last circles
const inset = async (page: Page, group: string, what: string) => {
  const ends = await page.evaluate(sel => {
    const g = [...document.querySelectorAll(sel)].find(e => e.checkVisibility());
    const bs = [...(g?.querySelectorAll(':scope > button') ?? [])].filter(b => b.checkVisibility());
    const r = g?.getBoundingClientRect(),
      first = bs[0]?.getBoundingClientRect(),
      last = bs.at(-1)?.getBoundingClientRect();
    return r && first && last ? [first.left - r.left, r.right - last.right].map(v => Math.round(v * 10) / 10) : [];
  }, group);
  assert.strictEqual(ends.length, 2, `${what}: there is a group to measure`);
  for (const e of ends)
    assert.ok(e >= TOGGLE_GAP, `${what}: its end circles stand ${e} px in from its ends, not ${TOGGLE_GAP}`);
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
    await c.check(`${what}'s B I U S are circles of one size`, async () => {
      await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
      await quiet(page);
      await holds(page, '#selbar .sb-sizes.sb-style', what);
      await apart(page, ['#selbar .sb-sizes.sb-style:not(.sb-arrange) > button'], what);
      await inset(page, '#selbar .sb-sizes.sb-style:not(.sb-arrange)', what);
    });

  await c.check("a note's list formats, while typing in it, stand apart as B I U S do", async () => {
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await page.locator('#cards [data-id="n"] .note-body').dblclick();
    await page.waitForSelector('#selbar .sb-typing .sb-style button');
    await still(page);
    await apart(page, ['#selbar .sb-typing .sb-style > button'], "a note's list formats");
    await page.keyboard.press('Escape');
    await quiet(page);
  });

  await c.check("a doc's toolbar buttons are circles of one size", async () => {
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
    await apart(
      page,
      ['#dvTools .dt-t', '#dvTools :is([data-c="bullet"], [data-c="ordered"], [data-c="task"])', '.dv-bubble .dt-t'],
      "the doc toolbar's styles and lists",
    );
  });
} finally {
  await l.close();
}
c.done();
