import type { Page } from 'playwright';
import { still } from '../tests/support/settled.ts';
import type { Group, Step } from './visual-myra.ts';

// A tool under the pointer, pressed, and reached with the keyboard (#607). The base draws the hover as a pale pill only
// and has no fill, so each state differs from it on purpose; the pointer tool is lit in every state and stays filled.
const NOTE = '#tools > [data-add="note"]';
const away = (page: Page) => page.mouse.move(700, 500);
const centre = async (page: Page) => {
  const box = await page.locator(NOTE).boundingBox();
  if (!box) throw new Error('the Note tool is not on screen');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const hover: Step = async page => {
  const at = await centre(page);
  await page.mouse.move(at.x, at.y);
  await still(page);
};
const press: Step = async page => {
  await hover(page);
  await page.mouse.down();
  await still(page);
};
// the pointer leaves before the button comes up, so the press picks no tool
const focus: Step = async page => {
  await away(page);
  await page.mouse.up();
  await page.keyboard.press('Shift');
  // from no focus, so the button hears focusin, as a Tab onto it does
  await page.evaluate(sel => {
    const b = document.querySelector<HTMLElement>(sel);
    b?.blur();
    b?.focus();
  }, NOTE);
  await still(page);
};

const states: Group['states'] = [
  ['hover', hover],
  ['press', press],
  ['focus', focus],
];

export const TOOL_GROUPS: Record<string, Group> = {
  tool: { states },
  'tool-dark': { settings: { theme: 'dark' }, states },
};
