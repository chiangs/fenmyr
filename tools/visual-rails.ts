import { still } from '../tests/support/settled.ts';
import type { Group } from './visual-myra.ts';

// A normal board with its left column folded into a rail, its toolbar into one column, and both, in Default light and
// dark (#1092), and with both folded the Layers widget open from the rail. A base before the rails ignores the choice
// and draws the columns, so each state differs from it on purpose.
const SIDES = [
  ['left', { railL: true }],
  ['right', { railR: true }],
  ['both', { railL: true, railR: true }],
] as const;

const layers: Group['states'][number] = [
  'layers',
  async page => {
    // a base without the rail shows the columns, with no button to press
    const button = page.locator('#rail [data-rail="layers"]');
    if (await button.isVisible()) await button.click();
    await still(page);
  },
];

export const RAIL_GROUPS: Record<string, Group> = Object.fromEntries(
  SIDES.flatMap(([side, choice]) =>
    (['light', 'dark'] as const).map((theme): [string, Group] => [
      theme === 'light' ? `rails-${side}` : `rails-${side}-dark`,
      {
        settings: { theme, ...choice },
        states: [['board', async () => {}], ...(side === 'both' ? [layers] : [])],
      },
    ]),
  ),
);
