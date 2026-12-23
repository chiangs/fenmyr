// Driving Settings' search in the app, for the tests of its results (tests/settingsResults.ts) and of going to one
// (tests/settingsChoose.ts).
import type { Page } from 'playwright';
import { launch } from './launch.ts';
import { still } from './settled.ts';

export async function searchApp() {
  const note = { id: 'n', type: 'note', x: 300, y: 200, w: 220, h: 120, body: 'A card' };
  const l = await launch({
    boards: [{ id: 'b', name: 'B', cards: [note], links: [], tray: [] }],
    open: 'b',
    settings: { theme: 'light' },
  });
  const { page } = l;
  const openSettings = async (tab = 'general') => {
    if (!(await page.locator('#settings.on').count())) await page.click('#gearBtn');
    await page.fill('#setSearch', '');
    await page.click(`#setTabs [data-tab="${tab}"]`);
    await still(page);
  };
  const find = async (words: string) => {
    await page.locator('#setSearch').focus();
    await page.fill('#setSearch', words);
    await still(page);
  };
  return { ...l, openSettings, find, state: () => stateOf(page), focusedOn: () => focusedOn(page) };
}

const stateOf = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement,
      field = document.querySelector<HTMLInputElement>('#setSearch'),
      marked = [...document.querySelectorAll('.sr[aria-selected="true"] .sr-name')].map(e => e.textContent);
    return {
      words: field?.value ?? '',
      listed: document.querySelector<HTMLElement>('#setResults')?.hidden === false,
      tab: document.querySelector<HTMLElement>('#setTabs .on')?.dataset.tab ?? null,
      sections: [...document.querySelectorAll('#settings .set-body section')].filter(s => s.checkVisibility()).length,
      marked: marked.join('|'),
      focus: active?.id || active?.className || '',
    };
  });

// what has the focus, as a person would call it
const focusedOn = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    if (!(at instanceof HTMLElement)) return '';
    return at.dataset.set ?? at.dataset.col ?? at.dataset.v ?? (at.id || at.className);
  });
