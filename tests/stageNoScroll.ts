// The board area never scrolls, not even for a frame. Playwright's fourth try at a click on something that was still
// moving scrolls the target to the start of every scroller it sits in, and a stage that took the scroll put it back
// only at the next frame, so a click aimed after the scroll landed on the bare stage, closed the bar's dropdown and
// rebuilt the bar under the test (pieceBarFit and colourGlyphs failed that way in CI). With the stage clipped there is
// nothing to scroll: the button stays where it is and the click lands on it.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const board = {
  id: 'sns',
  name: 'Stage never scrolls',
  cards: [{ id: 'bx', type: 'box', x: 300, y: 300, w: 120, h: 120, r: 0, fill: '#e4e4e7', stroke: '#27272a', sw: 2 }],
  links: [],
  tray: [],
  view: { x: 100, y: 200, z: 1 },
};
const l = await launch({ boards: [board], open: 'sns' });
const { page } = l;

const c = checks({
  before: async () => {
    await page.evaluate(() => window.__fenmyr.selectOnly(['bx']));
    await still(page);
    await page.click('#selbar [data-pop="stroke"]');
    await still(page);
  },
  after: async () => {
    await page.keyboard.press('Escape');
  },
});
const noStroke = page.locator('#selbar .sb-pop-stroke button[data-tip="No stroke"]');

try {
  await c.check('a scroll into view moves neither the board nor the button', async () => {
    const before = await noStroke.evaluate(b => b.getBoundingClientRect().toJSON());
    const after = await noStroke.evaluate(b => {
      b.scrollIntoView({ block: 'start', inline: 'start' });
      const stage = document.getElementById('stage');
      return { scroll: [stage?.scrollTop, stage?.scrollLeft], box: b.getBoundingClientRect().toJSON() };
    });
    assert.deepStrictEqual(after.scroll, [0, 0], 'the stage did not scroll, even before the next frame');
    assert.deepStrictEqual(after.box, before, 'the button is where it was');
  });

  await c.check('a click aimed after a scroll into view, a frame later, still lands on the button', async () => {
    const at = await noStroke.evaluate(b => {
      b.scrollIntoView({ block: 'start', inline: 'start' });
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    // the frame in which a scroll event, and with it the page's own undoing of the scroll, would run
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.mouse.click(at.x, at.y);
    await still(page);
    const sw = await page.evaluate(() => {
      const card = window.__fenmyr.curBoard()?.cards.find(k => k.id === 'bx');
      return Reflect.get(card ?? {}, 'sw') ?? 0;
    });
    assert.ok(!sw, 'No stroke took the stroke off, so the click reached it');
  });

  c.done();
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('stageNoScroll: ok');
} finally {
  await l.close();
}
