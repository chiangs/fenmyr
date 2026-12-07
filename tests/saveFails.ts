// A write the host can't finish is said in the top bar, and tried again until it lands. The board file is swapped for a
// folder, which the host can't write over whoever runs it, and swapped back once the bar has said so (#677).
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './support/launch.ts';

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
const l = await launch({ boards: [board], open: 'b' });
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
    return { word: el?.textContent, failed: el?.classList.contains('failed'), title: el?.title, inDanger };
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
  console.log('SAVE FAILS OK');
} finally {
  await l.close();
}
