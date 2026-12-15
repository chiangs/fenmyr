// Opens a capture in the prototype preview, and waits until its page is there. The banner over a capture shows before the
// capture's page replaces the one in the frame, so a test that waits only for the banner can lose the frame while it is
// talking to it ("Execution context was destroyed").
import type { Page } from 'playwright';

/** Resolves once the preview has loaded a new page. Call it before what makes it load, and await both together. */
export const previewLoads = (page: Page) =>
  page.waitForEvent('framenavigated', f => f.url().startsWith('fenmyrpreview:'));

/** Presses a capture's picture on the board, the first one unless `card` says which. */
export async function openCapture(page: Page, card = '.card.image') {
  await Promise.all([
    previewLoads(page),
    page
      .locator(card)
      .first()
      .evaluate(el => {
        const r = el.getBoundingClientRect(),
          at = { bubbles: true, clientX: r.x + 20, clientY: r.y + 20, pointerId: 1 };
        el.dispatchEvent(new PointerEvent('pointerdown', at));
        el.dispatchEvent(new PointerEvent('pointerup', at));
      }),
  ]);
  await page.waitForFunction(() => !document.querySelector('.pv-then')?.hasAttribute('hidden'));
}
