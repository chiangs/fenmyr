// What the tests of the buttons with a popup share (tests/openButtons.ts and tests/openButtonRoutes.ts): their board, how a
// button is painted, and presses that leave the pointer off the bar.
import type { Page } from 'playwright';
import type { Board } from './launch.ts';
import { still } from './settled.ts';

const note = { type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter' };
const screen = {
  id: 's',
  type: 'screen',
  x: 700,
  y: 100,
  w: 393,
  h: 500,
  r: 0,
  device: 'iPhone',
  radius: 10,
  name: 'S',
};
export const board: Board = {
  id: 'b',
  name: 'B',
  cards: [{ ...note, id: 'n', title: 'A note' }, screen],
  wires: [],
  tray: [{ ...note, id: 't', title: 'An idea' }],
  view: { x: 100, y: 100, z: 1 },
};

type Paint = { fill: string; shadow: string; tip: string; icon: string | null; filled: string | null };
export const paint = (page: Page, sel: string): Promise<Paint> =>
  page.$eval(sel, el => {
    const s = getComputedStyle(el),
      ic = el.querySelector('.ic'),
      hue = el.querySelector('.ico-h');
    return {
      fill: s.backgroundColor,
      shadow: s.boxShadow,
      tip: s.getPropertyValue('--tip-off'),
      icon: ic ? getComputedStyle(ic).color : null,
      filled: hue ? getComputedStyle(hue).opacity : null,
    };
  });
export const attr = (page: Page, sel: string, name: string) => page.$eval(sel, (el, n) => el.getAttribute(n), name);
export const menuOpen = (page: Page) => page.evaluate(() => window.__fenmyr.menuOpen());

// the pointer rests on the board, so a button under it is not drawn in its hover
export const away = (page: Page) => page.mouse.move(720, 650);
export const outside = async (page: Page) => {
  await page.mouse.click(720, 650);
  await still(page);
};
export const press = async (page: Page, sel: string) => {
  await page.click(sel);
  await away(page);
  await still(page);
};
export const key = async (page: Page, k: string) => {
  await page.keyboard.press(k);
  await still(page);
};
// everything a press may have left: a tool in hand, a drawing, a menu, a picker, a widget
export const putDown = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.getElementById('rowMenu')?.remove());
};

// the file dialog and the microphone open nothing here, so Image and Voice memo are pressed like the rest
export const stubDevices = (page: Page) =>
  page.evaluate(() => {
    const pick = document.getElementById('filePick');
    if (pick) pick.click = () => {};
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('no microphone here', 'NotAllowedError'));
  });
