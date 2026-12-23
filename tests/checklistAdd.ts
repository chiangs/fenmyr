// + add on a checklist puts an empty item straight into editing, so the next key typed is its first letter. Adding it and
// typing it undo as one step, an item left empty leaves no step, and a change from elsewhere meanwhile keeps a step of its
// own. The board has a checklist that must grow for a new item, one with room to spare, and one in a collection.
import assert from 'node:assert';
import fs from 'node:fs';
import { askStandIn } from './support/askStandIn.ts';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const list = { type: 'checklist', w: 220, r: 0, color: 'white', title: 'Packing', items: [{ t: 'Tent', done: false }] };
const note = { type: 'note', w: 200, h: 120, r: 0, color: 'butter' };
const board: Board = {
  id: 'b',
  name: 'B',
  cards: [
    { ...list, id: 'c', x: 300, y: 100, h: 106 },
    { ...list, id: 'roomy', x: 560, y: 100, h: 300 },
    { id: 'group', type: 'collection', name: 'Trip', x: 820, y: 100, w: 260, h: 300, r: 0, kids: ['kid'] },
    { ...list, id: 'kid', x: 832, y: 150, h: 106 },
    { ...note, id: 'n', x: 300, y: 450, title: 'A note' },
  ],
  wires: [{ id: 'w', a: 'c', b: 'n' }],
  view: { x: 0, y: 0, z: 1 },
};
const l = await launch({ boards: [board], open: 'b', claude: true, settings: { keys: false } });
const { page } = l;
const { hold, reply, started } = askStandIn(l);
reply({ say: 'Done', edit: [{ id: 'n', title: 'Theirs' }] });
const calm = () => quiet(page, { motion: false });

const items = (id = 'c') =>
  page.evaluate(id => {
    const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === id);
    return c?.type === 'checklist' ? (c.items ?? []).map(i => i.t) : null;
  }, id);
const cards = () => page.evaluate(() => JSON.stringify(window.__fenmyr.curBoard()?.cards));
// the item being edited: its place in the list and its words, and whether the caret is in it
const editing = () =>
  page.evaluate(() => {
    const s = document.querySelector<HTMLElement>('#cards li span[contenteditable="true"]');
    return s && { i: Number(s.closest('li')?.dataset.i), t: s.innerText, caret: document.activeElement === s };
  });
const add = async (id = 'c') => {
  await page.click(`#cards [data-id="${id}"] .add-item`);
  await page.waitForFunction(() => document.activeElement?.matches('#cards li span'), null, { timeout: 3000 });
};
const away = async () => {
  await page.mouse.click(600, 620);
  await calm();
};
const travel = async (key: string) => {
  await page.keyboard.press(key);
  await calm();
};
const undo = () => travel('Control+z');
const redo = () => travel('Control+Shift+z');

const c = checks({
  progress: true,
  before: async () => {
    await page.evaluate(() => window.__fenmyr.openBoard('b'));
    await calm();
  },
  // every check starts from the board as it was saved
  after: async () => {
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await calm();
    for (let i = 0; i < 12; i++) await page.keyboard.press('Control+z');
    await calm();
  },
});

await c.check('+ add leaves the new last item being edited, empty, with the caret in it', async () => {
  await add();
  assert.deepStrictEqual(await editing(), { i: 1, t: '', caret: true });
  assert.deepStrictEqual(await items(), ['Tent', '']);
});

await c.check('a word of shortcut letters typed straight after goes in the item and nothing else happens', async () => {
  const tool = () => page.evaluate(() => document.querySelector('#tools .on')?.getAttribute('data-add'));
  const [n, was] = [await page.locator('#cards .card').count(), await tool()];
  await add();
  await page.keyboard.type('nvtdmp');
  await calm();
  assert.deepStrictEqual(await items(), ['Tent', 'nvtdmp']);
  assert.strictEqual(await page.locator('#cards .card').count(), n, 'no card is added or removed');
  assert.strictEqual(await tool(), was, 'and the tool in hand stays');
});

await c.check('Enter after the word adds the next item, being edited too', async () => {
  await add();
  await page.keyboard.type('Stove');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.closest('li')?.dataset.i === '2');
  await page.keyboard.type('Gas');
  await away();
  assert.deepStrictEqual(await items(), ['Tent', 'Stove', 'Gas']);
});

for (const [id, what] of [
  ['c', 'a card that grew for it'],
  ['roomy', 'a card with room'],
  ['kid', 'a card in a collection'],
] as const) {
  await c.check(`an item left empty leaves the board as it was and no step: ${what}`, async () => {
    // a step from before, which the first undo must take back
    await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
    await page.keyboard.press('Delete');
    await calm();
    const was = await cards();
    await add(id);
    await calm();
    await away();
    assert.strictEqual(await cards(), was, 'the board is as it was');
    await undo();
    assert.ok((await cards()).includes('"id":"n"'), 'one undo takes back the change before it');
  });

  await c.check(`the item and its words undo as one step, and come back as one: ${what}`, async () => {
    const was = await cards();
    await add(id);
    // the wait for a step to be taken, before, between and after the words
    await calm();
    await page.keyboard.type('Sto');
    await calm();
    await page.keyboard.type('ve');
    await away();
    assert.deepStrictEqual(await items(id), ['Tent', 'Stove']);
    await undo();
    assert.strictEqual(await cards(), was, 'one undo leaves the board as it was');
    await redo();
    assert.deepStrictEqual(await items(id), ['Tent', 'Stove'], 'and one redo brings it back with its words');
  });
}

await c.check('words typed and then taken out again leave no step', async () => {
  const was = await cards();
  await add();
  await page.keyboard.type('St');
  await calm();
  for (const _ of 'St') await page.keyboard.press('Backspace');
  await calm();
  await away();
  assert.strictEqual(await cards(), was);
  await redo();
  assert.strictEqual(await cards(), was, 'nothing to redo');
});

await c.check('Esc or Backspace in an empty new item takes it away', async () => {
  for (const key of ['Escape', 'Backspace']) {
    await add();
    await page.keyboard.press(key);
    await away();
    assert.deepStrictEqual(await items(), ['Tent'], key);
  }
});

await c.check('+ add while another item is edited keeps its words, or takes it away when it is empty', async () => {
  await add();
  await page.keyboard.type('Stove');
  await add();
  assert.deepStrictEqual(await items(), ['Tent', 'Stove', '']);
  await add();
  assert.deepStrictEqual(await items(), ['Tent', 'Stove', ''], 'the empty one is gone and a new one is there');
  assert.deepStrictEqual(await editing(), { i: 2, t: '', caret: true });
  await page.keyboard.type('Gas');
  await add('roomy');
  assert.deepStrictEqual(
    [await items(), await items('roomy')],
    [
      ['Tent', 'Stove', 'Gas'],
      ['Tent', ''],
    ],
  );
  await away();
  await undo();
  assert.deepStrictEqual(await items(), ['Tent', 'Stove'], 'each item undoes on its own');
});

const words = (id: string, i: number) => page.locator(`#cards [data-id="${id}"] li[data-i="${i}"] span`);
await c.check('once the typing is over, the next change is a step of its own', async () => {
  await add();
  await page.keyboard.type('Stove');
  await away();
  await words('c', 0).dblclick();
  await page.waitForFunction(() => document.activeElement?.matches('#cards li span'));
  await page.keyboard.press('End');
  await page.keyboard.type('s');
  await away();
  assert.deepStrictEqual(await items(), ['Tents', 'Stove']);
  await undo();
  assert.deepStrictEqual(await items(), ['Tent', 'Stove']);
  await undo();
  assert.deepStrictEqual(await items(), ['Tent']);
});

await c.check('an item added with Enter after it keeps steps of its own', async () => {
  await add();
  await page.keyboard.type('Stove');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.closest('li')?.dataset.i === '2');
  await page.keyboard.type('Gas');
  await away();
  await undo();
  assert.strictEqual((await items())?.[1], 'Stove', 'the first undo leaves the item before it');
  for (let i = 0; i < 3 && (await items())?.length !== 2; i++) await undo();
  assert.deepStrictEqual(await items(), ['Tent', 'Stove']);
  await undo();
  assert.deepStrictEqual(await items(), ['Tent']);
});

await c.check('a wire on the card follows it back when an item is left empty', async () => {
  const ends = () => page.evaluate(() => document.querySelector('[data-wire="w"]')?.getAttribute('d'));
  const was = await ends();
  assert.ok(was, 'the wire is drawn');
  await add();
  await calm();
  assert.notStrictEqual(await ends(), was, 'the card grew and took the wire with it');
  await away();
  assert.strictEqual(await ends(), was);
});

// Another computer's edits wait for typing on the board to end, and the press on + add ends it, so they land between the
// click and the edit. They put new objects on the board.
const addAsTheyTick = async (h?: number) => {
  await page.evaluate(h => {
    const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === 'c'),
      id = c?.type === 'checklist' ? c.items?.[0]?.id : undefined;
    if (!id) throw new Error('the first item has no id');
    document.querySelector<HTMLElement>('#cards [data-id="c"] .add-item')?.click();
    const edits: { path: string[]; was: unknown; now: unknown }[] = [
      { path: ['item', 'c', id, 'done'], was: false, now: true },
    ];
    if (h) edits.push({ path: ['card', 'c', 'h'], was: 106, now: h });
    window.__fenmyr.takeEdits(edits);
  }, h);
  await page.waitForFunction(() => document.activeElement?.matches('#cards li span'), null, { timeout: 3000 });
};
const ticked = () =>
  page.evaluate(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === 'c');
    return c?.type === 'checklist' && !!c.items?.[0]?.done;
  });
const height = () => page.evaluate(() => window.__fenmyr.curBoard()?.cards.find(k => k.id === 'c')?.h);

await c.check('undo keeps an edit from another computer that landed with the item', async () => {
  const was = await height();
  await addAsTheyTick();
  await page.keyboard.type('Stove');
  await calm();
  const grown = await height();
  await away();
  assert.deepStrictEqual([await items(), await ticked()], [['Tent', 'Stove'], true]);
  assert.strictEqual(await height(), grown, 'the card keeps its room for the item');
  assert.notStrictEqual(grown, was, 'and had grown for it');
  await undo();
  assert.deepStrictEqual([await items(), await ticked(), await height()], [['Tent'], true, was]);
  await redo();
  assert.deepStrictEqual([await items(), await ticked()], [['Tent', 'Stove'], true]);
});

await c.check('an item left empty leaves no step beside an edit from another computer', async () => {
  await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
  await page.keyboard.press('Delete');
  await calm();
  await addAsTheyTick(240);
  await away();
  assert.deepStrictEqual([await items(), await ticked(), await height()], [['Tent'], true, 240], 'theirs, height too');
  await undo();
  assert.ok((await cards()).includes('"id":"n"'), 'one undo takes back the change before it');
  assert.ok(await ticked(), 'and not theirs');
});

// two changes that land while an item is typed, with no press on the board: a tick, which only saves, as a picture that
// finishes loading does, and a reply from Myra, which takes steps of its own
const tick = async () => {
  await page.evaluate(() => document.querySelector<HTMLElement>('#cards [data-id="roomy"] li input')?.click());
  await calm();
};
// she is asked before the item is added, and answers once `hold` is gone
const ask = async () => {
  fs.writeFileSync(hold, '');
  const before = started().length;
  await page.evaluate(() => void window.__fenmyr.ask('Rename the note, slow'));
  while (started().length === before) await calm();
};
const myra = async () => {
  fs.rmSync(hold);
  await page.waitForFunction(
    () => document.querySelector('#cards [data-id="n"] .note-title')?.textContent === 'Theirs',
  );
  await calm();
};
const theirs = () =>
  page.evaluate(() => {
    const cs = window.__fenmyr.curBoard()?.cards ?? [],
      [n, roomy] = ['n', 'roomy'].map(id => cs.find(k => k.id === id));
    return (n?.type === 'note' && n.title === 'Theirs') || (roomy?.type === 'checklist' && !!roomy.items?.[0]?.done);
  });
for (const [what, first, change] of [
  ['a tick on another card', calm, tick],
  ['a reply from Myra', ask, myra],
] as const) {
  const at = async () => [(await items())?.slice(1), await theirs()];

  await c.check(`a change while the item is typed keeps a step of its own: ${what}`, async () => {
    await first();
    await add();
    await page.keyboard.type('Sto');
    await calm();
    await change();
    await page.keyboard.type('v');
    await calm();
    await page.keyboard.type('e');
    await away();
    assert.deepStrictEqual(await at(), [['Stove'], true]);
    await undo();
    assert.deepStrictEqual(await at(), [['Sto'], true], 'the letters typed after it, as one step');
    await undo();
    assert.deepStrictEqual(await at(), [['Sto'], false], 'then the change');
    await undo();
    assert.deepStrictEqual(await at(), [[], false], 'then the item');
  });

  await c.check(`a change while the item is empty has no empty item in its step: ${what}`, async () => {
    await first();
    await add();
    await change();
    await page.keyboard.type('Stove');
    await away();
    await undo();
    assert.deepStrictEqual(await at(), [[], true], 'the item goes first');
    await undo();
    assert.deepStrictEqual(await at(), [[], false], 'then the change');
  });
}

assert.deepStrictEqual(l.errors, [], 'no page errors');
await l.close();
c.done();
console.log('checklistAdd: ok');
