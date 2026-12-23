// The shared tooltip's one layer in the real app: it draws on top of the page at 11 px however far the board is zoomed,
// starts at a board list row's left edge, stays inside the window, comes with the keyboard's focus and goes with a press.
import assert from 'node:assert';
import { replyBoard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import { tipKit } from './support/tipSeen.ts';

const base = replyBoard('tl', 'Tip layer');
const video = {
  id: 'vp',
  type: 'video',
  x: -480,
  y: 150,
  w: 400,
  h: 225,
  r: 0,
  color: 'white',
  src: 'beta/welcome.mp4',
};
const l = await launch({
  boards: [{ ...base, cards: [...base.cards, { ...video, title: 'Clip', dur: 12 }] }],
  open: 'tl',
});
const { page } = l;
const { shown, seen } = tipKit(page);
const c = checks();

const layerOn = () => page.evaluate(() => document.getElementById('tipLayer')?.classList.contains('on') === true);
const view = (v: { x: number; y: number; z: number }) =>
  page.evaluate(v => {
    Object.assign(window.__fenmyr.view, v);
    window.__fenmyr.applyView();
  }, v);

await c.check('a board list row’s tooltip starts at its left edge, below it', async () => {
  await page.evaluate(() => {
    const row = document.querySelector('#boards .board-row');
    row?.setAttribute('data-tip', 'A row’s words');
    row?.setAttribute('data-tip-at', 'below-start');
  });
  await seen('the board list row', '#boards .board-row[data-tip]', {
    at: 'below-start',
    surface: 'library',
    delay: '0.25s',
  });
});

// a tooltip's size on the screen when the board is at 100%, which every zoom must match
let natural = 0;
for (const z of [1, 0.25, 2]) {
  await c.check(
    `a card’s own control shows its tooltip at 11 px, uncut, with the board at ${Math.round(z * 100)}%`,
    async () => {
      await view({ x: 900, y: 0, z });
      await still(page);
      const tip = await seen('the video’s Write it out', '.card.video .vd-txb', {
        at: 'above-end',
        surface: 'video',
        delay: '0.25s',
      });
      assert.strictEqual(tip.look.fontSize, 11, 'the words stay at 11 px');
      if (z === 1) natural = tip.tip.height;
      assert(Math.abs(tip.tip.height - natural) <= 1, `${tip.tip.height} px tall on screen, ${natural} px at 100%`);
      const drawn =
        tip.host.width / (await page.$eval('.card.video .vd-txb', b => (b instanceof HTMLElement ? b.offsetWidth : 0)));
      assert(Math.abs(drawn - z) < 0.05, `the control is drawn at ${drawn}, so the board is at ${z}`);
    },
  );
}

await c.check('a tooltip at the window’s right edge sits wholly inside the window', async () => {
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'edgeTip';
    b.textContent = 'x';
    b.dataset.tip = 'A tooltip that is wider than the button it belongs to, at the window’s right edge';
    b.setAttribute('aria-label', 'Edge');
    b.style.cssText = 'position:fixed;right:0;top:300px;z-index:50';
    document.body.append(b);
  });
  const tip = await shown('#edgeTip', 'library');
  assert.strictEqual(tip.opacity, 1, 'it shows');
  assert(tip.tip.x + tip.tip.width <= tip.window.width - 8 + 0.5, `ends at ${tip.tip.x + tip.tip.width}`);
  assert(tip.tip.x >= 8 - 0.5, 'and starts inside the window');
  await page.evaluate(() => document.getElementById('edgeTip')?.remove());
});

await c.check('the keyboard’s focus shows a toolbar button’s tooltip, and a press hides it', async () => {
  await page.mouse.move(1, 1);
  await page.keyboard.press('Shift');
  const button = '#tools button[data-tip]:not(.on)';
  await page.focus(button);
  await quiet(page);
  const text = await page.$eval(button, b => b.getAttribute('data-tip'));
  assert.strictEqual(await layerOn(), true, 'the focus shows it');
  assert.strictEqual(await page.$eval('#tipLayer', t => t.textContent), text, 'with the button’s words');
  await page.mouse.move(700, 500);
  await page.mouse.down();
  await quiet(page);
  assert.strictEqual(await layerOn(), false, 'a press hides it');
  await page.mouse.up();
});

// the old CSS tooltip showed on :focus-visible, which a key turns on for a control a click had focused
await c.check('a key pressed after a click shows the clicked button’s tooltip, as keyboard focus does', async () => {
  const button = '#tools [data-add="note"]';
  await page.hover(button);
  await page.mouse.down();
  await page.mouse.move(700, 500);
  await page.mouse.up();
  await quiet(page);
  assert.strictEqual(
    await page.evaluate(() => document.activeElement?.getAttribute('data-add')),
    'note',
    'focused by the click',
  );
  assert.strictEqual(await layerOn(), false, 'no tooltip once the pointer has left');
  await page.keyboard.press('Shift');
  await quiet(page);
  assert.strictEqual(await layerOn(), true, 'the key shows it');
  assert.strictEqual(
    await page.$eval('#tipLayer', t => t.textContent),
    await page.$eval(button, b => b.getAttribute('data-tip')),
  );
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
});

// Send becomes Stop, and Stop becomes Send again, under a pointer that hasn't moved
await c.check('a tooltip that shows follows its control’s words', async () => {
  const words = () => page.$eval('#tipLayer', t => t.textContent);
  await page.hover('#tools [data-add="note"]');
  await quiet(page);
  assert.strictEqual(await layerOn(), true, 'the button’s tooltip shows');
  const before = await page.$eval('#tools [data-add="note"]', b => b.getAttribute('data-tip'));
  assert.strictEqual(await words(), before);
  await page.$eval('#tools [data-add="note"]', b => b.setAttribute('data-tip', 'Something longer than it said before'));
  await quiet(page);
  assert.strictEqual(await words(), 'Something longer than it said before');
  await page.mouse.move(700, 500);
  await page.$eval('#tools [data-add="note"]', (b, tip) => b.setAttribute('data-tip', tip ?? ''), before);
  await quiet(page);
  assert.strictEqual(await layerOn(), false, 'and new words don’t bring back one that has gone');
});

assert.deepStrictEqual(l.errors, [], 'no page errors');
await l.close();
c.done();
console.log('TIP LAYER OK');
