// A write the host can't finish is said in the top bar, and tried again until it lands. The board file is swapped for a
// folder, which the host can't write over whoever runs it, and swapped back once the bar has said so (#677).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const at = { r: 0 };
const card = (id: string, x: number) => ({ id, type: 'note', x, y: 100, w: 220, h: 120, ...at, text: id });
const board = {
  id: 'b',
  name: 'B',
  cards: [card('n1', 100), card('n2', 400), card('n3', 700)],
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
};
const other = { ...board, id: 'c', name: 'C', cards: [card('m1', 100)] };
const l = await launch({ boards: [board, other], open: 'b' });
const { page } = l;
const file = path.join(l.data, 'fenmyr', 'boards', 'b.json');
const onDisk = (): string[] => JSON.parse(fs.readFileSync(file, 'utf8')).cards.map((c: { id: string }) => c.id);
const bar = () =>
  page.evaluate(() => {
    const el = document.getElementById('saved');
    const danger = document.createElement('span');
    danger.style.color = 'var(--danger)';
    document.body.append(danger);
    const inDanger = !!el && getComputedStyle(el).color === getComputedStyle(danger).color;
    danger.remove();
    return { word: el?.textContent, failed: el?.classList.contains('failed'), title: el?.dataset.tip, inDanger };
  });
const remove = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
  await page.keyboard.press('Delete');
};

try {
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved');
  fs.rmSync(file);
  fs.mkdirSync(file);

  await remove('n1');
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === "Couldn't save");
  // the colour eases in, so it is waited for rather than read the moment the words change
  await page.waitForFunction(() => {
    const el = document.getElementById('saved');
    const danger = document.createElement('span');
    danger.style.color = 'var(--danger)';
    document.body.append(danger);
    const same = !!el && getComputedStyle(el).color === getComputedStyle(danger).color;
    danger.remove();
    return same;
  });
  const said = await bar();
  assert.strictEqual(said.failed, true, 'the bar is marked as failed');
  assert.ok(said.title, 'and its title says why');
  assert.strictEqual(said.inDanger, true, 'in the error colour');

  // a newer change while it fails takes the pending try's place and is in the one that lands
  await remove('n2');
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === "Couldn't save");

  fs.rmdirSync(file);
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved');
  const back = await bar();
  assert.strictEqual(back.failed, false, 'once it lands the mark is gone');
  assert.strictEqual(back.title, '', 'and so is the reason');
  assert.deepStrictEqual(onDisk(), ['n3'], 'the file has both changes');

  // a board deleted while its write is failing stays deleted: the retry goes with it. The write fails on its temporary
  // file, which leaves the board's own file free to be deleted.
  const tmp = `${file}.tmp`;
  fs.mkdirSync(tmp);
  await remove('n3');
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === "Couldn't save");
  await page.evaluate(() => window.__fenmyr.openBoard('c'));
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'c');
  await page.locator('#boards .board-row', { hasText: 'B' }).first().click({ button: 'right' });
  await page.locator('#rowMenu [data-m="del"]').click();
  // the menu widens as it turns into the question, and the lag run holds that back, so the press waits for it to land
  await still(page);
  await page.locator('#rowMenu [data-m="yes"]').click();
  await page.waitForFunction(() => document.getElementById('saved')?.textContent !== "Couldn't save");
  await page.waitForFunction(
    () => ![...document.querySelectorAll('#boards .board-row')].some(e => e.textContent?.trim() === 'B'),
  );
  assert.ok(!fs.existsSync(file), 'the deleted board is gone from disk');
  fs.rmdirSync(tmp);
  // sleeps on purpose: a retry it failed to cancel would come within 4 s and write the board back
  await page.waitForTimeout(4500);
  assert.ok(!fs.existsSync(file), 'and no retry wrote it back');
  console.log('SAVE FAILS OK');
} finally {
  await l.close();
}
