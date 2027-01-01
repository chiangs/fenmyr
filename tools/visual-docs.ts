import type { Page } from 'playwright';
import type { Card } from '../src/shared/model.ts';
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

// Myra at work on the words picked in a doc: her two buttons are Stop, and the foot says what she is doing
const rewriting: Step = async (page: Page) => {
  await page.evaluate(() => {
    window.Fenmyr.rewrite = () => new Promise(() => {});
  });
  await openMenu(page);
  await page.locator('#dvPop [data-how]').first().click();
  await page.locator('.dv-prose').focus();
  await page.waitForFunction(() => document.querySelector('.dv-bubble')?.checkVisibility() === true);
};
const atWork = (settings: Record<string, unknown>): Group => ({
  board: longDocBoard,
  settings,
  states: [['stop', rewriting]],
});

// Docs with no tag, one tag and three, and a note with one, for the chips that hang from a Doc's bottom edge
const doc = (id: string, x: number, title: string, tags?: string[]): Card => ({
  id,
  type: 'doc',
  x,
  y: 0,
  w: 240,
  h: 52,
  r: 0,
  title,
  body: '<p>Reference</p>',
  ...(tags ? { tags } : {}),
});
const taggedDocsBoard = () => ({
  id: 'taggeddocs',
  name: 'Tagged docs',
  cards: [
    doc('plain', -420, 'Background reading'),
    doc('one', -120, 'Meeting notes', ['ignore']),
    doc('three', 180, 'How the sign-in works', ['ignore', 'reference', 'meeting']),
    {
      id: 'note',
      type: 'note' as const,
      x: 480,
      y: -44,
      w: 220,
      h: 140,
      r: 0,
      title: 'A note',
      body: 'Beside them',
      color: 'butter',
      tags: ['ignore'],
    },
  ],
  tags: ['ignore', 'reference', 'meeting'],
  links: [],
  tray: [],
});

// Docs with tags, as a board shows them and with the one that has three selected, so the chips that hang from a Doc's bottom
// edge show their × and the + tag chip on the card's own fill
const taggedDocs = (settings: Record<string, unknown>): Group => ({
  board: taggedDocsBoard,
  settings,
  states: [
    ['board', async () => {}],
    [
      'selected',
      async (page: Page) => {
        await page.evaluate(() => window.__fenmyr.selectOnly(['three']));
      },
    ],
  ],
});

export const DOC_GROUPS: Record<string, Group> = {
  'doc-tags': taggedDocs({ theme: 'light' }),
  'doc-tags-dark': taggedDocs({ theme: 'dark' }),
  'doc-rewriting': atWork({ theme: 'light' }),
  'doc-rewriting-dark': atWork({ theme: 'dark' }),
  'doc-midsummer': look({ theme: 'light', lightTheme: 'midsummer' }),
  'doc-polar-night': look({ theme: 'dark', darkTheme: 'polar-night' }),
  // Lantern's panels are solid until Panels is set to Glass, which is how they are here
  'doc-lantern': look({ theme: 'dark', darkTheme: 'lantern' }),
};
