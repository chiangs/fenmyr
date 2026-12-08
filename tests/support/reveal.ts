// Pans the board until a card's part is clear of the panels before a test presses it, as a person would. The stage is
// clipped, so Playwright's scroll into view can't uncover a card that sits under the dock, Myra's chat or a side panel.
import type { Page } from 'playwright';
import { still } from './settled.ts';

// the window's middle first, then the middles of its quarters, since an open chat or panel covers one side
const SPOTS = [
  { x: 0.5, y: 0.5 },
  { x: 0.3, y: 0.3 },
  { x: 0.3, y: 0.6 },
  { x: 0.6, y: 0.3 },
  { x: 0.6, y: 0.6 },
];

const isClear = (page: Page, selector: string) =>
  page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`reveal: nothing matches ${sel}`);
    const r = el.getBoundingClientRect(),
      hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit);
  }, selector);

export async function reveal(page: Page, selector: string): Promise<void> {
  await still(page);
  if (await isClear(page, selector)) return;
  for (const spot of SPOTS) {
    await page.evaluate(
      ({ sel, spot }) => {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        if (!r) return;
        const v = window.__fenmyr.view;
        v.x += innerWidth * spot.x - (r.left + r.width / 2);
        v.y += innerHeight * spot.y - (r.top + r.height / 2);
        window.__fenmyr.applyView();
      },
      { sel: selector, spot },
    );
    // the lag run delays the view's move too, so it is measured once it has landed
    await still(page);
    if (await isClear(page, selector)) return;
  }
  throw new Error(`reveal: ${selector} stays under something wherever the board is panned`);
}
