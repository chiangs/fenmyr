// Myra and the label on top of a card (format 5): she is shown it as `label`, an add and an edit with a `label` put it on a
// card, an empty or null one takes it off, and her old key for it, `tag`, is not read, so nothing keeps an alias. A card
// she adds with a `tag` has no pill, and one she edits keeps the one it had. The prompt says which key is which
// (tests/myraPrompt.ts).
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { board, byId, card, rec } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, more: Record<string, unknown>) =>
  card(id, type, { x, y: 120, w: 200, h: 120, r: 0, ...more });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  cards: [
    at('n1', 'note', 0, { title: 'Zqnote', body: 'Zqnotebody', label: 'Zqpill' }),
    at('n2', 'note', 240, { title: 'Zqbare', body: 'Zqbarebody' }),
    at('im', 'image', 480, { src: 'stamps/myra-happy.png', label: 'Zqcaption' }),
    at('td', 'checklist', 720, { title: 'Zqlist', items: [{ t: 'one', done: false }] }),
    at('sw', 'colour', 960, { hex: '#cc7722', name: 'Zqcolour', w: 120, h: 150 }),
  ],
  view: { x: 0, y: 0, z: 1 },
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true });
const { page } = l;
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard()?.cards ?? [])));
const stored = async (id: string) => (await cardsOnPage()).find(c => c.id === id) ?? {};
const apply = (reply: Record<string, unknown>) => page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), reply);
const edit = (id: string, more: Record<string, unknown>) => apply({ say: 'Done', edit: [{ id, ...more }] });
const has = (c: Record<string, unknown>, ...keys: string[]) => keys.map(k => k in c);
try {
  // what she is shown
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  const shown = await page.evaluate(async () => {
    let snap: unknown;
    window.Fenmyr.ask = async (_prompt, s) => {
      snap = s;
      return JSON.stringify({ say: 'ok' });
    };
    await window.__fenmyr.ask('what is on the board?');
    return JSON.parse(JSON.stringify(snap ?? null));
  });
  const seen = (id: string) => byId(rec(shown), id);
  assert.deepStrictEqual(
    ['n1', 'n2', 'im', 'td', 'sw'].map(id => seen(id).label),
    ['Zqpill', undefined, 'Zqcaption', undefined, undefined],
    'she is shown the label on a note and the caption of a picture as label, and none on a card without one',
  );
  assert.deepStrictEqual(
    ['n1', 'im'].map(id => has(seen(id), 'tag', 'tagText')),
    [
      [false, false],
      [false, false],
    ],
    'and never as tag or tagText',
  );

  // what she changes
  await edit('n2', { label: 'Zqnew' });
  assert.deepStrictEqual(
    [(await stored('n2')).label, has(await stored('n2'), 'tag', 'tagText'), (await stored('n2')).body],
    ['Zqnew', [false, false], 'Zqbarebody'],
    'an edit with a label puts it on a card, in label, and touches no words',
  );
  await edit('n1', { label: 'Zqpill again', body: 'Zqnotebody again' });
  assert.deepStrictEqual(
    [(await stored('n1')).label, (await stored('n1')).body],
    ['Zqpill again', 'Zqnotebody again'],
    'and changes the one a card has, with its words in the same edit',
  );
  await edit('im', { label: 'Zqcaption again' });
  assert.strictEqual((await stored('im')).label, 'Zqcaption again', 'and a picture’s caption');
  await edit('td', { label: 'Zqlistpill' });
  assert.strictEqual((await stored('td')).label, 'Zqlistpill', 'and a checklist’s');
  await edit('n1', { label: '' });
  assert.deepStrictEqual(has(await stored('n1'), 'label'), [false], 'an empty label takes it off, and leaves no key');
  await edit('n2', { label: null });
  assert.deepStrictEqual(has(await stored('n2'), 'label'), [false], 'and so does a null one');
  await edit('im', { color: 'pink' });
  assert.strictEqual((await stored('im')).label, 'Zqcaption again', 'an edit that does not name it leaves it as it is');

  // her old key is not read: no alias
  await edit('n2', { tag: 'Zqold way' });
  assert.deepStrictEqual(
    has(await stored('n2'), 'label', 'tag', 'tagText'),
    [false, false, false],
    'her old tag puts no pill on a card, and is stored nowhere',
  );
  await edit('im', { tag: 'Zqold way' });
  assert.deepStrictEqual(
    [(await stored('im')).label, has(await stored('im'), 'tag', 'tagText')],
    ['Zqcaption again', [false, false]],
    'and does not change the one a card has',
  );
  await edit('im', { tag: '' });
  assert.strictEqual((await stored('im')).label, 'Zqcaption again', 'nor does an empty one take it off');

  // what she adds
  await apply({
    say: 'Done',
    add: [
      { type: 'note', title: 'Zqadded', body: 'Zqaddedbody', label: '#24', x: 0, y: 700 },
      { type: 'note', title: 'Zqold', body: 'Zqoldbody', tag: '#25', x: 300, y: 700 },
      { type: 'font', font: 'Figtree', sample: 'Zqsample', label: 'Zqwhy it fits', x: 600, y: 700 },
      { type: 'checklist', title: 'Zqtodo', items: ['one'], label: '', x: 900, y: 700 },
    ],
  });
  const all = await cardsOnPage();
  const added = (word: string) => all.find(c => JSON.stringify(c).includes(word)) ?? {};
  assert.deepStrictEqual(
    [added('Zqaddedbody').label, has(added('Zqaddedbody'), 'tag', 'tagText')],
    ['#24', [false, false]],
    'a note she adds with a label has it in label',
  );
  assert.deepStrictEqual(
    has(added('Zqoldbody'), 'label', 'tag', 'tagText'),
    [false, false, false],
    'one she adds with her old tag has no pill, and no tag',
  );
  assert.deepStrictEqual(
    [added('Zqsample').type, added('Zqsample').label],
    ['font', 'Zqwhy it fits'],
    'a font card she adds says why it fits in label',
  );
  assert.ok(!added('Zqtodo').label, 'an empty label on an add is no pill');
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT LABEL MYRA OK');
} finally {
  await l.close();
}
