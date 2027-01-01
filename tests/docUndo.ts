// Every doc is shown in one editor. Undo goes back to the doc as it was opened and no further, so the words of a doc opened
// before never come into another, where they would be saved. In the real app.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const doc = (id: string, x: number, body: string) => ({ id, type: 'doc', x, y: 0, w: 220, h: 80, title: id, body });
const l = await launch({
  boards: [
    {
      id: 'p',
      name: 'Papers',
      cards: [doc('one', 0, 'The first doc.'), doc('two', 260, 'The second doc.')],
      wires: [],
      tray: [],
    },
  ],
  open: 'p',
});
const { page } = l;
page.setDefaultTimeout(10_000);
const words = () => page.locator('#dvBody .ProseMirror').innerText();
const body = (id: string) =>
  page.evaluate(id => {
    const card = window.__fenmyr.curBoard().cards.find(c => c.id === id);
    return card?.type === 'doc' ? card.body : undefined;
  }, id);
const open = async (id: string) => {
  if (await page.locator('#docview.on').count()) await page.click('#dvBack');
  await quiet(page);
  await page.locator(`#cards [data-id="${id}"]`).dblclick();
  await page.locator('#docview.on .ProseMirror').waitFor();
  await quiet(page);
  await page.locator('#dvBody .ProseMirror').focus();
};
const undo = async (times: number) => {
  for (let i = 0; i < times; i++) await page.keyboard.press('Control+z');
  await quiet(page);
};
const c = checks();

await c.check('Undo in a doc just opened changes nothing, the first time and after another doc', async () => {
  for (const [id, was] of [
    ['one', 'The first doc.'],
    ['two', 'The second doc.'],
  ] as const) {
    await open(id);
    await undo(3);
    assert.strictEqual(await words(), was);
    assert.strictEqual(await body(id), was);
  }
});
await c.check(
  'Undo takes back what was typed and stops at the doc as it was opened, and Redo brings it back',
  async () => {
    await open('one');
    await open('two');
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' More.');
    await undo(4);
    assert.strictEqual(await words(), 'The second doc.');
    await page.keyboard.press('Control+Shift+z');
    await quiet(page);
    assert.strictEqual(await words(), 'The second doc. More.');
    await undo(1);
    assert.strictEqual(await body('two'), 'The second doc.');
  },
);
c.done();
await l.close();
console.log('DOC UNDO OK');
