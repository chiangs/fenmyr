// The selection bar's tooltips are the shared layer's, in the bar's own colours and timing: above the bar, clear of its top
// edge, or below it when the bar is at the top of the view; none on a dropdown's button while it is open; and a control
// inside an open dropdown is named beside it, not past the whole bar's edge.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import { tipKit } from './support/tipSeen.ts';

const card = { id: 'n1', type: 'note', x: 0, y: 0, w: 240, h: 140, r: 0, text: 'Words', color: 'butter' };
const l = await launch({ boards: [{ id: 'sb', name: 'Bar tips', cards: [card], links: [], tray: [] }], open: 'sb' });
const { page } = l;
const { shown } = tipKit(page);
const c = checks();

const BOLD = '#selbar [data-ts="bold"]';
const view = (v: { x: number; y: number; z: number }) =>
  page.evaluate(v => {
    Object.assign(window.__fenmyr.view, v);
    window.__fenmyr.applyView();
  }, v);
const select = async (y: number) => {
  await view({ x: 400, y, z: 1 });
  await page.evaluate(() => window.__fenmyr.selectOnly(['n1']));
  await still(page);
  await page.waitForSelector(BOLD);
};
// the layer painted as the bar's own tooltip colours: a stand-in beside it takes them, so a colour mix compares as computed
const inBarColours = () =>
  page.evaluate(() => {
    const layer = document.getElementById('tipLayer'),
      probe = document.createElement('i');
    if (!layer) return false;
    probe.style.cssText =
      'position:absolute;visibility:hidden;background-color:var(--m-sb-tipbub-bg);color:var(--m-sb-tipbub-ink)';
    document.getElementById('selbar')?.append(probe);
    const [want, has] = [getComputedStyle(probe), getComputedStyle(layer)];
    const same = want.backgroundColor === has.backgroundColor && want.color === has.color;
    probe.remove();
    return same;
  });
const barBox = () => page.$eval('#selbar', b => b.getBoundingClientRect().toJSON());

await c.check('Bold’s tooltip is above the bar, clear of its top edge, in the bar’s colours', async () => {
  await select(300);
  const tip = await shown(BOLD, 'library');
  const bar = await barBox();
  assert.strictEqual(tip.opacity, 1, 'it shows');
  assert(tip.text.startsWith('Bold'), `it reads ${tip.text}`);
  assert(await inBarColours(), 'in the bar’s tooltip colours');
  assert.strictEqual(tip.delay, '0.25s', 'after 250 ms');
  assert(
    tip.tip.y + tip.tip.height <= bar.top - 7.5,
    `${tip.tip.y + tip.tip.height} is not 8 px over the bar’s top ${bar.top}`,
  );
  assert(Math.abs(tip.tip.y + tip.tip.height - (bar.top - 8)) <= 1, 'and 8 px, not further');
  const dur = await page.$eval('#tipLayer', t => getComputedStyle(t).transitionDuration);
  assert(dur.startsWith('0.12s'), `it fades in ${dur}`);
});

await c.check('with the bar at the top of the view, the tooltip is below the bar', async () => {
  // the bar stays under the board's header, so with that out of the way a scrolled-away card leaves the bar at the top
  await page.addStyleTag({ content: '.top, #saved { display: none !important; }' });
  await page.mouse.move(5, 400); // off the bar, which holds its place while the pointer is on it
  await select(-600);
  await page.waitForFunction(() => (document.getElementById('selbar')?.getBoundingClientRect().top ?? 99) < 40);
  const bar = await barBox();
  assert(bar.top < 40, `the bar is at the top: ${bar.top}`);
  const tip = await shown(BOLD, 'library');
  assert.strictEqual(tip.opacity, 1, 'it shows');
  assert(Math.abs(tip.tip.y - (bar.bottom + 8)) <= 1, `${tip.tip.y} is not 8 px under the bar’s bottom ${bar.bottom}`);
});

await c.check('a dropdown’s button shows no tooltip while its dropdown is open, and says so', async () => {
  await select(300);
  const trigger = '#selbar [data-pop="color"]';
  await page.click(trigger);
  await quiet(page);
  assert.strictEqual(await page.getAttribute(trigger, 'aria-expanded'), 'true', 'it says it is expanded');
  const tip = await shown(trigger, 'library');
  assert.strictEqual(tip.opacity, 0, 'no tooltip on it');
});

await c.check('a control in an open dropdown is named beside it, not past the whole bar', async () => {
  const swatch = '#selbar .sb-pop-color button[data-tip]';
  const tip = await shown(swatch, 'library');
  assert.strictEqual(tip.opacity, 1, 'it shows');
  const { host } = tip;
  const above = Math.abs(tip.tip.y + tip.tip.height - (host.y - 8)),
    below = Math.abs(tip.tip.y - (host.y + host.height + 8));
  assert(Math.min(above, below) <= 1, `${JSON.stringify(tip.tip)} is not 8 px from the swatch ${JSON.stringify(host)}`);
  await page.keyboard.press('Escape');
});

await c.check('the keyboard’s focus on a bar button shows its tooltip, and a press on the bar hides it', async () => {
  await select(300);
  await page.mouse.move(5, 400);
  const tip = await shown(BOLD, 'library', true);
  assert.strictEqual(tip.opacity, 1, 'focus shows it');
  await page.mouse.move(700, 100);
  await page.mouse.down();
  await quiet(page);
  assert.strictEqual(await page.$eval('#tipLayer', t => t.classList.contains('on')), false, 'a press hides it');
  await page.mouse.up();
});

assert.deepStrictEqual(l.errors, [], 'no page errors');
await l.close();
c.done();
console.log('SELBAR TIPS OK');
