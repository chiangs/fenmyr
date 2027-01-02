// A doc can be typed in while Myra rewrites some of its words. Her answer replaces those words wherever they are by then,
// never others, and the person who is typing keeps their place. In the real app, with her answer held back.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const FIRST = 'First line here.';
const WORDS = 'The quick brown fox jumps.';
const LAST = 'Last line here.';
const papers = {
  id: 'papers',
  name: 'Papers',
  cards: [1, 2, 3, 4, 5, 6].map(n => ({
    id: `d${n}`,
    type: 'doc',
    x: (n % 3) * 260,
    y: n > 3 ? 140 : 0,
    w: 220,
    h: 80,
    title: `Report ${n}`,
    body: [FIRST, WORDS, LAST].join('\n\n'),
  })),
  wires: [],
  tray: [],
};
const l = await launch({ boards: [papers], open: 'papers' });
const { page } = l;
page.setDefaultTimeout(10_000);
await page.evaluate(() => {
  window.Fenmyr.rewrite = () => new Promise(done => Reflect.set(window, '__answer', done));
});
const answer = async (words: string) => {
  await page.evaluate(w => Reflect.get(window, '__answer')(w), words);
  await page.waitForFunction(() => !document.getElementById('docview')?.classList.contains('myra-busy'));
  await quiet(page);
};
const lines = () => page.locator('#dvBody .ProseMirror > p').allTextContents();
const selected = () => page.evaluate(() => getSelection()?.toString() ?? '');
const press = async (...keys: string[]) => {
  for (const k of keys) await page.keyboard.press(k);
};
// A click and then Home, not Ctrl+Home: for 200 ms after the doc gets the focus, ProseMirror takes a cursor that jumps to
// its very start for a browser's slip and puts it back, unless there was a click.
const toLine = async (nth: number) => {
  await page.locator('#dvBody .ProseMirror > p').nth(nth).click();
  await press('Home');
};
const c = checks();
let n = 0;
// opens the next doc, selects its second line and asks for it shorter
const asked = (name: string, run: () => Promise<void>) =>
  c.check(name, async () => {
    n++;
    if (await page.locator('#docview.on').count()) await page.click('#dvBack');
    await quiet(page);
    await page.locator(`#cards [data-id="d${n}"]`).dblclick();
    await page.locator('#docview.on .ProseMirror').waitFor();
    await quiet(page);
    await toLine(1);
    await press('Shift+End');
    assert.strictEqual(await selected(), WORDS);
    await page.locator('#dvTools .dt-myra').click();
    await page.locator('#dvPop [data-how]').first().click();
    await page.waitForFunction(() => document.getElementById('docview')?.classList.contains('myra-busy'));
    await page.locator('#dvBody .ProseMirror').focus();
    await run();
  });

await asked('nothing typed: the words are replaced and her answer is selected', async () => {
  await answer('A fox jumps.');
  assert.deepStrictEqual(await lines(), [FIRST, 'A fox jumps.', LAST]);
  assert.strictEqual(await selected(), 'A fox jumps.');
});
await asked('typed above: the same words are replaced, and the next key goes where the person was', async () => {
  await toLine(0);
  await page.keyboard.type('Typed above. ');
  await answer('A fox jumps.');
  assert.deepStrictEqual(await lines(), [`Typed above. ${FIRST}`, 'A fox jumps.', LAST]);
  await page.keyboard.type('More. ');
  assert.deepStrictEqual(await lines(), [`Typed above. More. ${FIRST}`, 'A fox jumps.', LAST]);
});
await asked('typed below, and an answer of two paragraphs', async () => {
  await press('Control+End');
  await page.keyboard.type(' Typed below.');
  await answer('A fox.\n\nIt jumps.');
  assert.deepStrictEqual((await lines()).filter(Boolean), [FIRST, 'A fox.', 'It jumps.', `${LAST} Typed below.`]);
  await page.keyboard.type(' More.');
  assert.strictEqual((await lines()).at(-1), `${LAST} Typed below. More.`);
});
await asked('typed right before and right after them: both stay', async () => {
  await press('ArrowLeft');
  await page.keyboard.type('Before ');
  await press('End');
  await page.keyboard.type(' after');
  await answer('A fox jumps.');
  assert.deepStrictEqual(await lines(), [FIRST, 'Before A fox jumps. after', LAST]);
});
await asked('typed in the words themselves: the doc stays as it is, and she says so', async () => {
  await press('ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowRight');
  await page.keyboard.type('!');
  await answer('A fox jumps.');
  assert.deepStrictEqual(await lines(), [FIRST, 'The! quick brown fox jumps.', LAST]);
  const said = await page.evaluate(() => window.__fenmyr.said().at(-1)?.text);
  assert.strictEqual(said, 'Those words changed while I was working, so I left the doc as it is.');
});
await asked('typing in the title goes on there, and Undo brings back only her change', async () => {
  await page.locator('#dvTitle').focus();
  await page.keyboard.type('x');
  await answer('A fox jumps.');
  assert.strictEqual(await page.evaluate(() => document.activeElement?.id), 'dvTitle');
  assert.deepStrictEqual(await lines(), [FIRST, 'A fox jumps.', LAST]);
  await page.locator('#mActs').getByRole('button', { name: 'Undo' }).click();
  assert.deepStrictEqual(await lines(), [FIRST, WORDS, LAST]);
});
c.done();
assert.deepStrictEqual(l.errors, [], 'no page errors');
await l.close();
console.log('REWRITE TYPING OK');
