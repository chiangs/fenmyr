// What the lock tests share: a card on a grid, and finding, selecting, pressing and right-clicking cards on the board.
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { isRecord } from '../../src/shared/model.ts';
import { rect, still } from './settled.ts';
import { card } from './zipKit.ts';

const W = 200,
  H = 110;
const COL = [-450, -220, 10, 240, 470],
  ROW = [-250, -110, 30, 170, 310];
export const at = (col: number, row: number) => ({ x: COL[col] ?? 0, y: ROW[row] ?? 0 });
export const note = (id: string, col: number, row: number, more: Record<string, unknown> = {}) =>
  card(id, 'note', { ...at(col, row), w: W, h: H, r: 0, color: 'white', title: id, ...more });
export const VIEW = { x: 700, y: 380, z: 1 };
export const LOCK = 'Control+Shift+L';

export function lockKit(page: Page, data: string) {
  const file = path.join(data, 'fenmyr', 'boards', 'b1.json');
  const mid = async (id: string) => {
    const r = await rect(page, `#cards .card[data-id="${id}"]`);
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const spot = (id: string) =>
    page.evaluate(i => {
      const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === i);
      return c ? { x: c.x, y: c.y, locked: c.locked } : null;
    }, id);
  const lockedIds = () =>
    page.evaluate(() =>
      (window.__fenmyr.curBoard()?.cards ?? [])
        .filter(c => c.locked)
        .map(c => c.id)
        .sort(),
    );
  const ids = () => page.evaluate(() => (window.__fenmyr.curBoard()?.cards ?? []).map(c => c.id));
  const sel = async () => (await page.evaluate(() => window.__fenmyr.sel)).sort();
  const select = async (...picked: string[]) => {
    await page.evaluate(p => window.__fenmyr.selectOnly(p), picked);
    await still(page);
  };
  // the cards the file holds, once the app has written what it was told to
  const saved = async () => {
    await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved');
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isRecord(parsed) || !Array.isArray(parsed.cards)) throw new Error('the saved board has no cards');
    return parsed.cards.flatMap(c => (isRecord(c) && typeof c.id === 'string' ? [c.id] : []));
  };
  const openMenu = async (id: string) => {
    const p = await mid(id);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.waitForSelector('#rowMenu');
    await still(page);
    return page.evaluate(() => [...document.querySelectorAll('#rowMenu button')].map(b => b.textContent ?? ''));
  };
  const choose = async (label: RegExp) => {
    await page.locator('#rowMenu button').filter({ hasText: label }).click();
    await still(page);
  };
  const press = async (keys: string) => {
    await page.keyboard.press(keys);
    await still(page);
  };
  // what Myra says in her bubble, one entry each time she says it
  const listen = () =>
    page.evaluate(() => {
      const said: string[] = [];
      Reflect.set(window, 'said', said);
      const line = document.getElementById('mSay');
      if (line)
        new MutationObserver(records => {
          for (const _ of records) said.push(line.textContent ?? '');
        }).observe(line, {
          childList: true,
          characterData: true,
          subtree: true,
        });
    });
  const said = () => page.evaluate((): string[] => Reflect.get(window, 'said'));
  return { mid, spot, lockedIds, ids, sel, select, saved, openMenu, choose, press, listen, said };
}
