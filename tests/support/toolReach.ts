// How tests/toolPanel.ts gets to a tool in the panel when a prototype board's one column has tucked it into ···.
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
