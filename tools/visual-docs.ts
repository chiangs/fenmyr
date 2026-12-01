import type { Page } from 'playwright';
import { longDocBoard } from '../tests/fixtures/boards.ts';
import type { Group, Step } from './visual-myra.ts';

// A doc open at half width, with its words selected and "Myra, make this…" open, so its bars, bubble and menu show in a
// look's own panel colours. Default's own doc states are the guides' (visual-guides.ts).
const openMenu: Step = async (page: Page) => {
  // on its icon, away from its title, which a double-click would edit
  await page.locator('#cards [data-id="doc"]').dblclick({ position: { x: 12, y: 15 } });
  await page.waitForSelector('.dv-prose p');
  // opening puts the caret at the end a moment later (openDoc), which scrolls the long doc there; wait for it, so it can't
  // land after the selection below. Then select the first paragraph only: selecting the whole doc scrolls to its end.
  await page.waitForFunction(() => document.activeElement?.classList.contains('dv-prose') === true);
  await page.locator('.dv-prose p').first().click({ clickCount: 3 });
  await page.waitForFunction(() => document.querySelector('.dv-bubble')?.checkVisibility() === true);
  await page.locator('.dv-tools .dt-myra').click();
  await page.waitForFunction(() => document.getElementById('dvPop')?.checkVisibility() === true);
};

const look = (settings: Record<string, unknown>): Group => ({
  board: longDocBoard,
  settings,
  states: [['menu', openMenu]],
});

export const DOC_GROUPS: Record<string, Group> = {
  'doc-midsummer': look({ theme: 'light', lightTheme: 'midsummer' }),
  'doc-polar-night': look({ theme: 'dark', darkTheme: 'polar-night' }),
  // Lantern's panels are solid until Solid panels is turned off, which is how they are here
  'doc-lantern': look({ theme: 'dark', darkTheme: 'lantern', solidPanels: true }),
};
