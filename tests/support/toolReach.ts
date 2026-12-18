// How tests/toolPanel.ts gets to a tool in the panel when a prototype board's one column has tucked it into ···, and where
// what it opens sits when the rail beside the board leaves no room on the panel's left.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { still } from './settled.ts';

/** Opens what tool `id` opens: from its button, or through ··· when it is tucked there, where what it opens is then
 *  level with ··· (openLeftOfPanel in src/web/ui/popover.ts). Returns the selector of what it is level with. */
export async function reachTool(page: Page, id: string) {
  const sel = `#tools [data-add="${id}"]`,
    { over, name } = await page.$eval(sel, b => ({
      over: b.classList.contains('tb-over'),
      name: b.getAttribute('data-name') ?? '',
    }));
  await page.click(over ? '#tbMore' : sel);
  if (over) await page.locator('#rowMenu button', { hasText: name }).click();
  await still(page);
  return over ? '#tbMore' : sel;
}

/** The selector of the tool to right-click for the panel's own menu: Link, or the first that shows when Link is tucked. */
export const ownMenuTool = async (page: Page) =>
  `#tools [data-add="${await page.$eval('#tools', t => {
    const shown = [...t.querySelectorAll<HTMLElement>('[data-add]')].filter(b => b.checkVisibility());
    return (shown.find(b => b.dataset.add === 'link') ?? shown[0])?.dataset.add;
  })}"]`;

/** That `popup` opened wholly right of the panel and clear of it, inside the window: where a prototype board's rail leaves too
 *  little room on the panel's left for it, between the panel and the window's edge. */
export async function rightOfPanel(page: Page, popup: string, what: string) {
  const at = await page.evaluate(sel => {
    const p = document.querySelector(sel)?.getBoundingClientRect(),
      panel = document.getElementById('tools')?.getBoundingClientRect();
    return p && panel ? { l: p.left, r: p.right, panel: panel.right, w: innerWidth } : null;
  }, popup);
  assert.ok(at && at.l >= at.panel && at.r <= at.w, `${what} opens right of the panel: ${JSON.stringify(at)}`);
}
