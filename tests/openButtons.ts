// A button on the toolbar or on a rail with a popup open is drawn as a tool in hand is, for as long as the popup shows, by one
// rule that reads aria-expanded in every look (web/style.css, DESIGN.md's Tools). The test keeps no list of such buttons: it
// presses every button that shows in .tools and .rail, and wherever the app counts a popup as open (menuOpen in
// src/web/ui/popover.ts) that button is an opener. Each opener must say aria-expanded="true" while its popup shows and be
// painted as the Select arrow is, and say "false" and be flat again after a second press, Escape and a press outside, so a
// button added later can't fall through as ··· did. The routes only some openers have are in
// tests/openButtonRoutes.ts. A dialog over the whole window, as Vault note's, is no popup, so it is not looked for.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { attr, board, key, menuOpen, outside, paint, press, putDown, stubDevices } from './support/openers.ts';
import { still } from './support/settled.ts';

const LOOKS = [
  ['Fog light', { theme: 'light', lightTheme: 'fog' }],
  ['Default dark', { theme: 'dark' }],
  ['Clear', { theme: 'light', lightTheme: 'clear' }],
  ['Lantern', { theme: 'dark', darkTheme: 'lantern' }],
  ['Glass', { theme: 'light', glassPanels: true }],
] as const;
// the toolbar as a panel, and folded into a column beside a rail on each side
const LAYOUTS = [
  ['a panel', {}],
  ['folded', { railL: true, railR: true }],
] as const;

// a selector for each button that shows in .tools and .rail
const shown = (page: Page) =>
  page.$$eval('.tools button, .rail button', bs =>
    bs.flatMap(b => {
      // a tool that is inactive (Vault note with no vault) answers no press
      if (!(b instanceof HTMLElement) || !b.checkVisibility() || b.getAttribute('aria-disabled') === 'true') return [];
      if (b.dataset.add) return [`#tools > [data-add="${b.dataset.add}"]`];
      if (b.dataset.rail) return [`.rail [data-rail="${b.dataset.rail}"]`];
      return b.id ? [`#${b.id}`] : [];
    }),
  );
// the buttons whose press leaves a popup open
const findOpeners = async (page: Page) => {
  const found: string[] = [];
  for (const sel of await shown(page)) {
    await press(page, sel);
    if (await menuOpen(page)) found.push(sel);
    await putDown(page);
  }
  return found;
};

// what a check leaves open, put down before the next, so one that fails does not fail the ones after it
let current: Page | null = null;
const c = checks({ after: () => (current ? putDown(current) : undefined) });
// the openers each layout of the toolbar has, found by pressing its buttons in the first look: what opens a popup does not
// change with the look
const known: Record<string, string[]> = {};

const on = async (look: string, settings: object, layout: string, more: object, closing: boolean) => {
  const l = await launch({
    boards: [board],
    open: 'b',
    settings: { keys: false, ...settings, ...more },
  });
  const { page } = l;
  current = page;
  const at = `${look}, toolbar ${layout}`;
  try {
    await still(page);
    await stubDevices(page);
    // the Select arrow is the tool in hand, and what an opener is drawn as
    const hand = await paint(page, '#tools > [data-add="pointer"]');
    assert.ok(
      await page.$eval('#tools > [data-add="pointer"]', el => el.classList.contains('on')),
      'Select is the tool in hand',
    );
    known[layout] ??= await findOpeners(page);
    const openers = known[layout] ?? [];

    await c.check(
      `${at}: each opener says it is expanded while its popup shows, and is drawn as the tool in hand`,
      async () => {
        for (const o of openers) {
          await press(page, o);
          assert.strictEqual(await attr(page, o, 'aria-expanded'), 'true', `${o} says it is expanded`);
          const p = await paint(page, o);
          assert.strictEqual(p.fill, hand.fill, `${o} has the fill of the tool in hand`);
          assert.strictEqual(p.shadow, hand.shadow, `${o} has its shadow`);
          assert.strictEqual(p.tip, hand.tip, `${o} shows no name, as it does not`);
          if (p.filled !== null) assert.strictEqual(p.filled, hand.filled, `${o} has its icon filled`);
          if (p.icon !== null) assert.strictEqual(p.icon, hand.icon, `${o} has its icon colour`);
          await putDown(page);
        }
      },
    );

    for (const [route, close] of closing
      ? ([
          ['a second press', (o: string) => press(page, o)],
          ['Escape', () => key(page, 'Escape')],
          ['a press outside', () => outside(page)],
        ] as const)
      : [])
      await c.check(`${at}: each opener says it is not expanded and is flat after ${route}`, async () => {
        for (const o of openers) {
          await press(page, o);
          assert.strictEqual(await attr(page, o, 'aria-expanded'), 'true', `${o} opens`);
          await close(o);
          assert.ok(!(await menuOpen(page)), `${o}: its popup is gone`);
          assert.strictEqual(await attr(page, o, 'aria-expanded'), 'false', `${o} says it is not expanded`);
          assert.notStrictEqual((await paint(page, o)).fill, hand.fill, `${o} is drawn flat again`);
          await putDown(page);
        }
      });
    await c.check(`${at}: under the pointer an open one is drawn as the tool in hand is there`, async () => {
      const under = async (o: string) => {
        await page.hover(o);
        await still(page);
        return (await paint(page, o)).fill;
      };
      const lit = await under('#tools > [data-add="pointer"]');
      await press(page, '#tools > [data-add="coll"]');
      assert.strictEqual(await under('#tools > [data-add="coll"]'), lit, 'Containers has its fill');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    current = null;
    await l.close();
  }
};

for (const [i, [look, settings]] of LOOKS.entries())
  for (const [layout, more] of LAYOUTS) await on(look, settings, layout, more, i === 0);

await c.check('the search finds ···, the four tools and the five rail buttons', () => {
  const found = Object.values(known).flat().sort();
  const want = [
    '#tbMore',
    ...['coll', 'tpl', 'shape', 'stamp'].map(k => `#tools > [data-add="${k}"]`),
    ...['boards', 'layers', 'colors', 'tray', 'zoom'].map(k => `.rail [data-rail="${k}"]`),
  ].sort();
  assert.deepStrictEqual(
    want.filter(w => !found.includes(w)),
    [],
    `these were not found among ${found.join(', ')}`,
  );
});

c.done();
console.log('openButtons: ok');
