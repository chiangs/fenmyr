// Myra's line about unnamed sketches keeps its Show me button when her chat is drawn again, as it is when the board
// opens again, and the button still shows the sketch. Once no sketch is left unnamed, the line comes back without it
// (#614).
import type { Card } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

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
const SKETCH = ['a1', 'a2'];
const l = await launch({
  boards: [
    { id: 'sk', name: 'Sketches', cards: [stroke('a1', 100, 100), stroke('a2', 130, 100)], links: [], tray: [] },
    { id: 'other', name: 'Other', cards: [], links: [], tray: [] },
  ],
  open: 'sk',
  claude: true,
});
const { page } = l;
const c = checks({ progress: true });

const LINE = "I can see 1 sketch without a name. Name it and I'll know what it is for ✦";
const line = () => page.locator('#mcList .mc-msg', { hasText: LINE });
const showMe = () => line().getByRole('button', { name: 'Show me' });
async function reopen() {
  await page.evaluate(() => window.__fenmyr.openBoard('other'));
  await quiet(page);
  await page.evaluate(() => window.__fenmyr.openBoard('sk'));
  await quiet(page);
}

try {
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await still(page);
  await page.evaluate(ids => window.__fenmyr.selectOnly(ids), SKETCH);
  await page.evaluate(() => window.__fenmyr.ask('What is this?'));
  await quiet(page);

  await c.check('her line has Show me when she says it', async () => {
    if ((await showMe().count()) !== 1) throw new Error('no Show me under her line');
  });

  await c.check('after the board opens again, the line still has Show me, and it shows the sketch', async () => {
    await reopen();
    if ((await line().count()) !== 1) throw new Error('her line is gone');
    if ((await showMe().count()) !== 1) throw new Error('her line came back without Show me');
    await showMe().click();
    await page.waitForSelector('#sketchNudge .sn-box', { timeout: 5000 });
  });

  await c.check('with the sketch gone, the line comes back without a button', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(ids => window.__fenmyr.selectOnly(ids), SKETCH);
    await page.locator('#stage').focus();
    await page.keyboard.press('Delete');
    await quiet(page);
    const left = await page.evaluate(() => window.__fenmyr.board.cards.length);
    if (left !== 0) throw new Error(`${left} strokes are still on the board`);
    await reopen();
    if ((await line().count()) !== 1) throw new Error('her line is gone');
    if ((await showMe().count()) !== 0) throw new Error('the line still has Show me with nothing to show');
  });
  c.done();
} finally {
  await l.close();
}
