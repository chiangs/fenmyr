import type { Board } from '../tests/support/launch.ts';
import { settle } from '../tests/support/launch.ts';
import type { Group, Step } from './visual-myra.ts';

// Panels set to Glass in Default (light and dark) and Clear, over a board of notes that reaches under every panel so the glass
// has something to blur, with Myra's chat open and Settings on its Panels row. A reference with no Panels choice ignores the
// setting and draws the theme's own panels, and has no row to scroll to, so each state differs there.
const COLOURS = ['butter', 'pink', 'mint', 'sky'];
export const tiles = (): Board => ({
  id: 'tiles',
  name: 'Colours',
  cards: Array.from({ length: 72 }, (_, i) => ({
    id: `n${i}`,
    type: 'note',
    x: (i % 9) * 170 + 10,
    y: Math.floor(i / 9) * 125 + 10,
    w: 150,
    h: 105,
    r: 0,
    color: COLOURS[(i + Math.floor(i / 9)) % COLOURS.length],
    text: `Note ${i + 1}`,
  })),
  links: [],
  tray: [],
  view: { x: 0, y: 0, z: 1 },
});

// the app fits a board to the window when it opens, which leaves the panels clear of the notes
export const underPanels: Step = async page => {
  await page.evaluate(() => {
    const view = window.__fenmyr.view;
    view.x = 0;
    view.y = 0;
    view.z = 1;
    window.__fenmyr.applyView(0);
  });
  await settle(page);
};

const panelsRow: Step = async page => {
  await page.click('#gearBtn');
  const tab = page.locator('#setTabs [data-tab="appearance"]');
  if (await tab.count()) await tab.click();
  // a reference that has no Panels choice has no row to bring into view
  const row = page.locator('#panelsSeg');
  if (await row.count()) await row.scrollIntoViewIfNeeded();
};

const glass = (settings: Record<string, unknown>): Group => ({
  settings: { ...settings, glassPanels: true },
  board: tiles,
  states: [
    ['board', underPanels],
    [
      'chat',
      async page => {
        await page.click('#mPill');
      },
    ],
    ['settings', panelsRow],
  ],
});

export const PANELS_GROUPS: Record<string, Group> = {
  glass: glass({ theme: 'light' }),
  'glass-dark': glass({ theme: 'dark' }),
  'glass-clear': glass({ theme: 'light', lightTheme: 'clear' }),
};
