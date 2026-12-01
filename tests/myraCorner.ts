// The sharp corner of a bubble points at whoever speaks it. Hers is at the top left in the chat, where she sits above
// and to the left of the input, and yours stays at the bottom right. Her bubble by the dock keeps all four corners
// round, because under a short line she is left of it and under a long one she is below its right half.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const SHARP = 10;
const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', text: 'A note' };
const board = { id: 'b', name: 'Ideas', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };
const LONG =
  'A line long enough to reach the bubble’s widest, so that it wraps onto a second and a third line. '.repeat(3);

// which corners of the shown element are small: tl, tr, br, bl
const sharpCorners = (page: Page, selector: string) =>
  page.evaluate(
    ([selector, sharp]) => {
      const el = [...document.querySelectorAll<HTMLElement>(selector)].at(-1);
      if (!el || !el.checkVisibility({ visibilityProperty: true })) return null;
      const s = getComputedStyle(el);
      const corners: [string, string][] = [
        ['tl', s.borderTopLeftRadius],
        ['tr', s.borderTopRightRadius],
        ['br', s.borderBottomRightRadius],
        ['bl', s.borderBottomLeftRadius],
      ];
      return corners.filter(([, r]) => parseFloat(r) < Number(sharp)).map(([c]) => c);
    },
    [selector, SHARP] as const,
  );

for (const theme of ['light', 'dark']) {
  const l = await launch({ boards: [board], open: 'b', settings: { theme }, claude: true });
  const { page } = l;
  try {
    await page.evaluate(() => {
      window.Fenmyr.ask = async () => JSON.stringify({ say: 'Sure.' });
    });
    await still(page);

    // the dock bubble, at a one-line greeting and at a line that reaches its 460 px cap
    const lines: [string, string][] = [
      ['short', 'Hello there'],
      ['long', LONG],
    ];
    for (const [name, text] of lines) {
      await page.evaluate(t => window.__fenmyr.applyMyra({ say: t }, 'q'), text);
      await page.waitForFunction(() => document.getElementById('mBubble')?.classList.contains('on'));
      await still(page);
      assert.deepStrictEqual(
        await sharpCorners(page, '.dock .m-bubble.on'),
        [],
        `${theme}: ${name} bubble stays round`,
      );
    }

    await page.click('#mPill');
    await page.waitForFunction(() => !!document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
    await page.evaluate(() => {
      window.__fenmyr.applyMyra({ say: 'First line from her.' }, 'q');
      window.__fenmyr.applyMyra({ say: 'Second line from her.' }, 'q');
    });
    await page.fill('#mcInput', 'A question from me');
    await page.press('#mcInput', 'Control+Enter');
    await page.waitForFunction(() => document.querySelectorAll('#mcList .mc-msg.me').length === 1);
    await still(page);

    assert.deepStrictEqual(await sharpCorners(page, '#mcList .mc-msg.myra:not(.typing)'), ['tl'], `${theme}: hers`);
    assert.deepStrictEqual(await sharpCorners(page, '#mcList .mc-msg.me'), ['br'], `${theme}: yours`);
    assert.deepStrictEqual(l.errors, []);
  } finally {
    await l.close();
  }
}
