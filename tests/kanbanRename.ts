// Renaming a kanban column keeps every letter (#791). Each keystroke saves, and saving lays the collection out again
// with new arrays for its column names, so a rename that held the array it started with kept only its first letter.
// Three ways to start a rename, each on a kanban of its own so one starts from the name the last one left.
import assert from 'node:assert';
import { everyOfflineCard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const base = everyOfflineCard();
const proto = base.cards.find(c => c.id === 'kanban');
assert.ok(proto, 'the board has a kanban card');
const ids = { double: 'kbDouble', menu: 'kbMenu', add: 'kbAdd' };
const place = (id: string, x: number) => ({ ...proto, id, x, y: 200 });
const l = await launch({
  boards: [
    {
      ...base,
      cards: Object.values(ids).map((id, i) => place(id, 120 + i * 440)),
      links: [],
      tray: [],
      view: { x: 0, y: 0, z: 1 },
    },
  ],
  open: 'every',
});
const { page } = l;
const c = checks();

const head = (id: string, k: number) => `#cards [data-id="${id}"] .kb-h[data-k="${k}"] .text`;
const typing = (id: string, k: number) =>
  page.waitForFunction(sel => document.querySelector(sel)?.getAttribute('contenteditable') === 'true', head(id, k));
// the rename ends on Enter: the card stops being edited, and the column is drawn again from the board
const ended = async (id: string) => {
  await page.waitForFunction(id => !document.querySelector(`#cards [data-id="${id}"].editing`), id);
  await still(page);
};
const names = (id: string, k: number) =>
  page.evaluate(
    ([id, k]) => {
      const card = window.__fenmyr.board.cards.find(x => x.id === id);
      return {
        drawn: document.querySelector(`#cards [data-id="${id}"] .kb-h[data-k="${k}"] .text`)?.textContent ?? null,
        stored: card?.type === 'collection' ? (card.colNames?.[k] ?? null) : null,
      };
    },
    [id, k] as const,
  );
const typeHello = async (id: string, k: number) => {
  await typing(id, k);
  await page.keyboard.type('Hello');
  await page.keyboard.press('Enter');
  await ended(id);
  assert.deepStrictEqual(await names(id, k), { drawn: 'Hello', stored: 'Hello' });
};
const choose = (label: string) => page.locator('#rowMenu button', { hasText: label }).click();

await still(page);
try {
  await c.check('double-clicking a column name and typing keeps every letter', async () => {
    await page.locator(head(ids.double, 0)).dblclick();
    await typeHello(ids.double, 0);
  });

  await c.check('Rename column in the column’s menu keeps every letter', async () => {
    await page.locator(head(ids.menu, 0)).click({ button: 'right' });
    await choose('Rename column');
    await typeHello(ids.menu, 0);
  });

  await c.check('a column added with Add a column after keeps every letter typed over New column', async () => {
    await page.locator(head(ids.add, 0)).click({ button: 'right' });
    await choose('Add a column after');
    await typeHello(ids.add, 1);
    assert.deepStrictEqual(
      await names(ids.add, 0),
      { drawn: 'Column 1', stored: 'Column 1' },
      'the first column stays',
    );
  });
  c.done();
} finally {
  await l.close();
}
console.log('KANBAN RENAME OK');
