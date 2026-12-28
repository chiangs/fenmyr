// On Windows the whole top of the window drags it, and a click there never reaches the page. So this works out what is
// left to drag by, as Electron does (each element in the page's order adds its box or takes it away), and looks for
// anything a person can click that is still under it. On Linux the short strip stays, with a bar that shows where it is.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Page } from 'playwright';
import { everyOfflineCard, longDocBoard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { rect, still } from './support/settled.ts';

const c = checks();

const onSystem = async (page: Page, system: 'linux' | 'windows') => {
  await page.evaluate(now => {
    const html = document.documentElement;
    html.classList.remove('linux', 'windows');
    html.classList.add(now);
  }, system);
  await still(page);
};

// what a click in the strip can't reach, the share of the strip that drags, what
// cuts it unseen, and whether all of the space beside the dots drags
const top = (page: Page) =>
  page.evaluate(() => {
    const regions = [...document.querySelectorAll('body *')].flatMap(e => {
      const css = getComputedStyle(e),
        does = css.getPropertyValue('-webkit-app-region');
      if ((does !== 'drag' && does !== 'no-drag') || css.visibility !== 'visible') return [];
      const { left, right, top, bottom } = e.getBoundingClientRect();
      // a pixel that is partly in a box counts as in it: a click there can go either way
      const box = { left: Math.floor(left), right: Math.ceil(right), top: Math.floor(top), bottom: Math.ceil(bottom) };
      return right > left && bottom > top ? [{ box, drags: does === 'drag' }] : [];
    });
    const drags = (x: number, y: number) =>
      regions.findLast(({ box: b }) => x >= b.left && x < b.right && y >= b.top && y < b.bottom)?.drags ?? false;
    const deep = document.querySelector('#winDrag')?.getBoundingClientRect().height ?? 0,
      lost = new Set<string>();
    let points = 0,
      dragged = 0;
    // from 9 px in, since Windows keeps the edge itself for sizing the window
    for (let y = 9; y < deep; y += 3)
      for (let x = 9; x < innerWidth - 9; x += 4) {
        points++;
        if (!drags(x, y)) continue;
        dragged++;
        const hit = document.elementsFromPoint(x, y).find(e => e.id !== 'winDrag');
        if (!hit || hit.closest('#cards')) continue;
        const control = hit.closest('button, a, input, textarea, select, [contenteditable="true"], [tabindex]'),
          shows = getComputedStyle(hit).cursor;
        if (control || !['auto', 'default', 'none'].includes(shows))
          lost.add(`${(control ?? hit).outerHTML.slice(0, 90)} (${shows}) at ${x},${y}`);
      }
    // what cuts a hole in the strip without being seen, such as a closed popup that only has no opacity
    const unseen = [...document.querySelectorAll('body *')]
      .filter(e => {
        const box = e.getBoundingClientRect(),
          cuts = (el: Element | null) =>
            el !== null && getComputedStyle(el).getPropertyValue('-webkit-app-region') === 'no-drag';
        // what is inside something seen that cuts the strip, such as a dot's sign, inherits it and cuts nothing more
        return (
          cuts(e) &&
          !cuts(e.parentElement) &&
          box.top < deep &&
          box.bottom > 0 &&
          box.width > 0 &&
          e.checkVisibility({ visibilityProperty: true }) &&
          !e.checkVisibility({ opacityProperty: true })
        );
      })
      .map(e => e.outerHTML.slice(0, 90));
    // the space beside the dots, where people first try
    let beside = true;
    for (let x = 80; x < 230; x += 5) for (let y = 9; y < 36; y += 3) beside &&= drags(x, y);
    return { lost: [...lost], share: dragged / points, unseen, beside };
  });

// how far down the middle of the bar in the strip is, or null with no bar
const barMiddle = (page: Page) =>
  page.evaluate(() => {
    const css = getComputedStyle(document.querySelector('#winDrag') ?? document.body, '::before');
    return css.content === 'none' ? null : parseFloat(css.top) + parseFloat(css.height) / 2;
  });

const reachable = (page: Page, where: string, least: number) =>
  c.check(`Windows, ${where}: the top drags the window, and nothing to click is under it`, async () => {
    await still(page);
    const { lost, share, unseen } = await top(page);
    assert.deepStrictEqual(lost, []);
    assert.deepStrictEqual(unseen, [], 'nothing unseen cuts it');
    assert.ok(share >= least, `${Math.round(share * 100)}% of the top drags the window`);
  });

for (const [look, theme] of [
  ['the raised look', 'default'],
  ['a flat look', 'clear'],
] as const) {
  const l = await launch({
    boards: [everyOfflineCard()],
    open: 'every',
    settings: { winButtons: true, theme: 'light', lightTheme: theme },
  });
  const { page } = l;
  try {
    await c.check(`${look}: Linux keeps the short strip, with a bar in it beside the dots`, async () => {
      await onSystem(page, 'linux');
      const strip = await rect(page, '#winDrag'),
        dots = await rect(page, '#winCtl');
      assert.deepStrictEqual([strip.x, strip.width, strip.height], [76, 156, 36]);
      assert.strictEqual(await barMiddle(page), dots.y + dots.height / 2, 'level with the dots');
      await page.evaluate(() => document.documentElement.classList.add('no-win-buttons'));
      assert.strictEqual(await barMiddle(page), null, 'with no dots there is no bar');
      await page.evaluate(() => document.documentElement.classList.remove('no-win-buttons'));
    });
    await onSystem(page, 'windows');
    await reachable(page, `${look}, a board`, 0.6);
    await c.check(`${look}: Windows, all the space beside the dots drags the window`, async () =>
      assert.ok((await top(page)).beside),
    );
    await page.evaluate(() => document.documentElement.classList.add('no-win-buttons'));
    await reachable(page, `${look}, a board with the dots off`, 0.4);
    await page.evaluate(() => document.documentElement.classList.remove('no-win-buttons'));
    await page.locator('#cards [data-id="note"]').click({ button: 'right' });
    await reachable(page, `${look}, a card's menu`, 0.5);
    await page.keyboard.press('Escape');
    await page.click('#gearBtn');
    await page.waitForSelector('#settings.on');
    await reachable(page, `${look}, Settings`, 0.5);
    await page.keyboard.press('Escape');
    await page.click('#homeBtn');
    await page.waitForSelector('#home.on');
    await reachable(page, `${look}, Home`, 0.5);
    await page.evaluate(() => document.querySelector('#home')?.scrollBy(0, 160));
    await reachable(page, `${look}, Home scrolled`, 0.4);
  } finally {
    await l.close();
  }
}

{
  const l = await launch({
    boards: [longDocBoard()],
    open: longDocBoard().id,
    settings: { winButtons: true, railL: true, railR: true },
  });
  const { page } = l;
  try {
    await onSystem(page, 'windows');
    await reachable(page, 'both sides folded', 0.6);
    await page.locator('#cards [data-id="doc"]').dblclick({ position: { x: 12, y: 15 } });
    await page.waitForSelector('.dv-prose p');
    await reachable(page, 'a doc open', 0.3);
  } finally {
    await l.close();
  }
}

const { work, repo } = freshRepo('fenmyr-window-drag-');
const l = await launch({ settings: { winButtons: true } });
try {
  await onSystem(l.page, 'windows');
  await openPrototype(l.page, repo);
  await l.page.waitForSelector('#proto .pr-head');
  await reachable(l.page, 'a prototype', 0.3);
  await onSystem(l.page, 'linux');
  await c.check('Linux, a prototype: the bar is level with the dots there too', async () => {
    const dots = await rect(l.page, '#winCtl');
    assert.strictEqual(await barMiddle(l.page), dots.y + dots.height / 2);
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
