import { still } from '../tests/support/settled.ts';
import type { Group } from './visual-myra.ts';
import { tiles, underPanels } from './visual-panels.ts';

// A normal board with its left side folded into a rail, its right side, and both, in Default light and dark (#1092), with
// Unsorted open from the right rail when that side alone is folded and Layers from the left one when both are; then both
// folded in Clear, Lantern and Glass (light and dark), over a board of notes that reaches under every panel so the glass
// has something to blur. The right side alone and Clear end with ··· and its menu open (#1257).
const SIDES = [
  ['left', { railL: true }],
  ['right', { railR: true }],
  ['both', { railL: true, railR: true }],
] as const;

const opened = (widget: string): Group['states'][number] => [
  widget,
  async page => {
    // a base that keeps this widget in an open column has no button to press
    const button = page.locator(`.rail [data-rail="${widget}"]`);
    if (await button.isVisible()) await button.click();
    await still(page);
  },
];
const layers = opened('layers');
// ··· with its menu open is drawn pressed. The pointer rests on the board, so the button shows its pressed fill and not its hover
const more: Group['states'][number] = [
  'more',
  async page => {
    await page.click('#tbMore');
    await page.mouse.move(720, 650);
    await still(page);
  },
];
const WITH_OPEN = { left: [], right: [opened('tray'), more], both: [layers] };

const DEFAULT_GROUPS: Record<string, Group> = Object.fromEntries(
  SIDES.flatMap(([side, choice]) =>
    (['light', 'dark'] as const).map((theme): [string, Group] => [
      theme === 'light' ? `rails-${side}` : `rails-${side}-dark`,
      {
        settings: { theme, ...choice },
        states: [['board', async () => {}], ...WITH_OPEN[side]],
      },
    ]),
  ),
);

// the other looks: both sides folded, then Layers open from the rail
const LOOKS = [
  ['clear', { theme: 'light', lightTheme: 'clear' }],
  ['lantern', { theme: 'dark', darkTheme: 'lantern' }],
  ['glass', { theme: 'light', glassPanels: true }],
  ['glass-dark', { theme: 'dark', glassPanels: true }],
] as const;

const LOOK_GROUPS: Record<string, Group> = Object.fromEntries(
  LOOKS.map(([look, settings]): [string, Group] => [
    `rails-${look}`,
    {
      settings: { ...settings, railL: true, railR: true },
      board: tiles,
      states: [['board', underPanels], layers, ...(look === 'clear' ? [more] : [])],
    },
  ]),
);

export const RAIL_GROUPS: Record<string, Group> = { ...DEFAULT_GROUPS, ...LOOK_GROUPS };
