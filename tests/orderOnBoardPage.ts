// Order keys on a board worked on in the app (#518): a save gives every list its keys, and then bringing a card to the
// front, moving a kanban column and Myra rewriting a checklist each change only the keys of what moved, a column's id
// goes with its name, an item she kept keeps its id, and a pasted copy gets a place of its own.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

type Item = { id?: string; t: string; ord?: string };
type Stored = {
  id: string;
  type: string;
  ord?: string;
  colNames?: string[];
  colIds?: string[];
  colOrd?: Record<string, string>;
  items?: Item[];
};
const at = (x: number, y: number) => ({ x, y, w: 200, h: 120 });
const kanban = { id: 'k', type: 'collection', ...at(0, 200), w: 700, h: 300, kids: [], kanban: true, cols: 3 };
const start = {
  id: 'b',
  name: 'Order',
  cards: [
    { id: 'n1', type: 'note', ...at(0, 0), body: 'One' },
    { id: 'n2', type: 'note', ...at(240, 0), body: 'Two' },
    { id: 'n3', type: 'note', ...at(480, 0), body: 'Three' },
    { ...kanban, colNames: ['To do', 'Doing', 'Done'], colLimit: [0, 0, 0], colOf: {} },
    { id: 'l', type: 'checklist', ...at(760, 0), items: [{ t: 'eggs' }, { t: 'milk' }, { t: 'tea' }] },
  ],
};
const l = await launch({ boards: [start], open: 'b' });
const { page, data } = l;
const c = checks();
const file = (): { cards: Stored[] } =>
  JSON.parse(fs.readFileSync(path.join(data, 'fenmyr', 'boards', 'b.json'), 'utf8'));
const card = (id: string) => file().cards.find(x => x.id === id);
const keys = () => Object.fromEntries(file().cards.map(x => [x.id, x.ord]));
const moved = (now: Record<string, unknown>, then: Record<string, unknown>) =>
  Object.keys(now).filter(k => now[k] !== then[k]);

await c.check('a save gives every list its keys, and columns and items their ids', async () => {
  const box = await page.locator('#cards [data-id="n3"]').boundingBox();
  assert(box);
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 30, { steps: 4 });
  await page.mouse.up();
  await quiet(page);
  const k = card('k'),
    items = card('l')?.items ?? [];
  assert(
    file().cards.every(x => typeof x.ord === 'string'),
    'every card',
  );
  assert.strictEqual(new Set(k?.colIds).size, 3, 'each column an id');
  assert.strictEqual(Object.keys(k?.colOrd ?? {}).length, 3, 'and a key');
  assert(
    items.every(i => i.id && i.ord),
    'each item an id and a key',
  );
});

await c.check('bringing a card to the front changes its key and no other', async () => {
  const was = keys();
  await page.locator('#cards [data-id="n1"]').click();
  await page.keyboard.press('Control+Shift+BracketRight');
  await quiet(page);
  assert.deepStrictEqual(moved(keys(), was), ['n1']);
  assert.strictEqual(file().cards.at(-1)?.id, 'n1', 'it is on top');
});

await c.check('a kanban column moved takes its id with it, and only its key changes', async () => {
  const was = card('k');
  const idOf = (k: Stored | undefined, name: string) => k?.colIds?.[k.colNames?.indexOf(name) ?? -1];
  await page.locator('#cards [data-id="k"] .kb-h[data-k="0"]').click({ button: 'right' });
  await page.locator('#rowMenu button', { hasText: 'Move right' }).click();
  await quiet(page);
  const now = card('k');
  assert.deepStrictEqual(now?.colNames, ['Doing', 'To do', 'Done']);
  for (const name of ['To do', 'Doing', 'Done'])
    assert.strictEqual(idOf(now, name), idOf(was, name), `${name} keeps its id`);
  assert.strictEqual(moved(now?.colOrd ?? {}, was?.colOrd ?? {}).length, 1, 'one column’s key');
});

await c.check('Myra rewriting a checklist keeps the ids of the items she kept', async () => {
  const was = card('l')?.items ?? [];
  await page.evaluate(() =>
    window.__fenmyr.applyMyra({ say: 'Done', edit: [{ id: 'l', items: ['tea', 'eggs', 'bread'] }] }, 'q'),
  );
  await quiet(page);
  const now = card('l')?.items ?? [];
  const idOf = (items: Item[], t: string) => items.find(i => i.t === t)?.id;
  assert.deepStrictEqual(
    ['tea', 'eggs'].map(t => idOf(now, t)),
    ['tea', 'eggs'].map(t => idOf(was, t)),
  );
  assert(!was.some(i => i.id === idOf(now, 'bread')), 'and a new one gets its own');
});

await c.check('a pasted copy gets a place of its own, and the rest keep theirs', async () => {
  const was = keys();
  await page.locator('#cards [data-id="n2"]').click();
  await page.evaluate(() => {
    window.__fenmyr.copyCards();
    window.__fenmyr.pasteCards();
  });
  await quiet(page);
  const now = keys(),
    copy = file().cards.at(-1);
  assert.deepStrictEqual(moved(now, was), [copy?.id], 'only the copy is new');
  assert.notStrictEqual(copy?.ord, was.n2, 'with a key of its own');
});

await l.close();
c.done();
