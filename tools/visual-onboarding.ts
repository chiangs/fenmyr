import type { Page } from 'playwright';
import { still } from '../tests/support/settled.ts';
import type { Group, Step } from './visual-myra.ts';

// First-run setup and the tour, as Settings → About opens them again: setup's first, look, thinking and last steps,
// then the tour's first step and its capture step. The steps move by the buttons and the tour's own words, which the
// base has too.
const note = (id: string, x: number, body: string) => ({
  id,
  type: 'note',
  x,
  y: 0,
  w: 220,
  h: 140,
  r: 0,
  color: 'butter',
  body,
});
const board = () => ({
  id: 'onb',
  name: 'Onboarding',
  cards: [note('a', 0, 'Pack boots'), note('b', 260, 'Scout the east bog')],
  wires: [],
  tray: [
    { id: 't1', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', body: 'call Sam' },
    { id: 't2', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', body: 'a name for the app?' },
  ],
  view: { x: 300, y: 300, z: 1 },
});

// setup's step, counted from 0; -1 is its last, wherever that is
const setup =
  (at: number): Step =>
  async page => {
    await page.evaluate(() => window.__fenmyr.openSetup());
    const there = () =>
      at < 0 ? page.locator('#onboard.last').count() : page.locator(`.ob-step.on[data-step="${at}"]`).count();
    while (!(await there())) await page.click('#obNext');
    await still(page);
  };
const coachSays = (page: Page) => page.evaluate(() => document.getElementById('coachText')?.textContent ?? '');
const tour =
  (words: RegExp): Step =>
  async page => {
    if (await page.locator('#onboard.on').count()) await page.click('#obExplore');
    await page.evaluate(() => window.__fenmyr.startTour());
    for (let i = 0; i < 8 && !words.test(await coachSays(page)); i++) await page.click('#coachNext');
    await still(page);
  };
const states: [string, Step][] = [
  ['setup-first', setup(0)],
  ['setup-look', setup(1)],
  ['setup-thinking', setup(2)],
  ['setup-last', setup(-1)],
  ['tour-first', tour(/your tools/)],
  ['tour-capture', tour(/^Got an idea/)],
];

export const ONBOARDING_GROUPS: Record<string, Group> = {
  onboarding: { board, states },
  'onboarding-dark': { board, settings: { theme: 'dark' }, states },
};
