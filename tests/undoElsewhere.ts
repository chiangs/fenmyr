// Undo moves only this computer's own changes (#518): another computer's edit that lands on the open board is no step of
// its own, and stepping back past it, or forward again, keeps it.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const note = (id: string, x: number, ord: string, text: string) => ({
  id,
  type: 'note' as const,
  x,
  y: 100,
  w: 200,
  h: 120,
  ord,
  text,
});
const board = {
  id: 'elsewhere',
  name: 'Two computers',
  cards: [note('n1', 100, 'a1', 'one'), note('n2', 400, 'a2', 'two')],
  wires: [],
  tray: [],
};
const l = await launch({ boards: [board], open: 'elsewhere' });
const { page } = l;

const state = () =>
  page.evaluate(() => {
    const cards = window.__fenmyr.curBoard()?.cards ?? [],
      of = (id: string) => cards.find(c => c.id === id);
    const n2 = of('n2');
    return { x: of('n1')?.x, text: n2 && 'text' in n2 ? n2.text : undefined };
  });
const press = async (keys: string) => {
  await page.keyboard.press(keys);
  await quiet(page, { motion: false });
};

try {
  await quiet(page, { motion: false });
  const at = await page.locator('#cards [data-id="n1"]').boundingBox();
  if (!at) throw new Error('n1 isn’t drawn');
  await page.mouse.move(at.x + at.width / 2, at.y + 12);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 150, at.y + 12, { steps: 8 });
  await page.mouse.up();
  await quiet(page, { motion: false });
  const moved = (await state()).x;
  assert.ok(moved !== undefined && moved > 100, 'this computer moved n1');

  await page.evaluate(() =>
    window.__fenmyr.takeEdits([{ path: ['card', 'n2', 'text'], was: 'two', now: 'two, from the other computer' }]),
  );
  await quiet(page, { motion: false });
  assert.deepStrictEqual(await state(), { x: moved, text: 'two, from the other computer' }, 'the edit landed');

  await press('Control+z');
  assert.deepStrictEqual(
    await state(),
    { x: 100, text: 'two, from the other computer' },
    'one Undo takes back this computer’s move, and keeps the other computer’s words',
  );
  await press('Control+Shift+z');
  assert.deepStrictEqual(await state(), { x: moved, text: 'two, from the other computer' }, 'Redo keeps them too');
  await press('Control+z');
  await press('Control+z');
  assert.deepStrictEqual(
    await state(),
    { x: 100, text: 'two, from the other computer' },
    'there is no step that takes the other computer’s edit back',
  );
  console.log('UNDO ELSEWHERE OK');
} finally {
  await l.close();
}
