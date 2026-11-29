// Myra and the name of a card (format 4): she is shown it as `name` for a colour, a section, a collection and a screen, and
// her `text` is a card's words only, so a colour's name is no longer read out of it; an edit with a `name` renames each; an
// add of a colour with one names it; and her old keys for a name, `label` on a colour and `text` on a section or a
// collection, are not read as one, so nothing keeps an alias. `label` is left to the pill on a card's edge, which she reads
// and writes as `label` (tests/boardFormatLabelMyra.ts). The prompt says which key is which.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { board, byId, card, rec } from './support/zipKit.ts';

const at = (id: string, type: string, x: number, more: Record<string, unknown>) =>
  card(id, type, { x, y: 120, w: 200, h: 120, r: 0, ...more });
const onPage = board('b1', {
  v: BOARD_FORMAT,
  cards: [
    at('sw', 'colour', 0, { hex: '#cc7722', name: 'Zqcolour', w: 120, h: 150 }),
    at('sec', 'section', 240, { name: 'Zqsection' }),
    at('co', 'collection', 480, { name: 'Zqcollection', kids: [], w: 288, h: 200 }),
    at('fr', 'screen', 800, { name: 'Zqscreen' }),
    at('ic', 'icon', 1040, { icon: 'star', w: 28, h: 28 }),
    at('n1', 'note', 0, { title: 'Zqnote', body: 'Zqnotebody', label: 'Zqpill', y: 400 }),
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
const NAMED = ['sw', 'sec', 'co', 'fr'];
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
    NAMED.map(id => seen(id).name),
    ['Zqcolour', 'Zqsection', 'Zqcollection', 'Zqscreen'],
    'she is shown the name of a colour, a section, a collection and a screen as name',
  );
  assert.deepStrictEqual(
    NAMED.map(id => seen(id).text),
    [undefined, undefined, undefined, undefined],
    'and has no text for her, where a colour’s name and a section’s and a collection’s used to be',
  );
  assert.deepStrictEqual(
    [seen('sw').label, seen('n1').label, seen('n1').name, seen('n1').title],
    [undefined, 'Zqpill', undefined, 'Zqnote'],
    'a colour has no label for her, a note’s label is its pill, and it has no name',
  );
  assert.deepStrictEqual(
    [seen('sw').hex, seen('ic').icon, seen('ic').name],
    ['#cc7722', 'star', undefined],
    'a colour keeps its hex, and an icon is shown by its glyph as icon, and has no name',
  );

  // what she changes
  for (const id of NAMED) await edit(id, { name: `${id} Myra` });
  assert.deepStrictEqual(
    (await Promise.all(NAMED.map(stored))).map(c => c.name),
    ['sw Myra', 'sec Myra', 'co Myra', 'fr Myra'],
    'an edit with a name lands in the name of a colour, a section, a collection and a screen',
  );
  assert.deepStrictEqual(
    (await Promise.all(NAMED.map(stored))).map(c => has(c, 'label', 'text', 'title')),
    NAMED.map(() => [false, false, false]),
    'and writes no label, no text and no title',
  );
  assert.strictEqual((await stored('sw')).hex, '#cc7722', 'a colour keeps its hex');
  await edit('n1', { name: 'Zqold way', title: 'Zqnote Myra' });
  assert.deepStrictEqual(
    [(await stored('n1')).title, has(await stored('n1'), 'name')],
    ['Zqnote Myra', [false]],
    'a name sent for a note, which has none, is not kept',
  );
  await edit('ic', { name: 'Zqold way' });
  assert.deepStrictEqual(
    [(await stored('ic')).icon, has(await stored('ic'), 'name')],
    ['star', [false]],
    'nor for an icon, whose glyph is its own',
  );

  // her old keys are not read: no alias
  await edit('sw', { label: 'Zqold way' });
  assert.deepStrictEqual(
    [(await stored('sw')).name, (await stored('sw')).label],
    ['sw Myra', 'Zqold way'],
    'her old label for a colour’s name is not read as its name: it is the pill, as it is on any card',
  );
  await edit('n1', { name: 'Zqold way', label: 'new pill' });
  assert.deepStrictEqual(
    [(await stored('n1')).label, has(await stored('n1'), 'name')],
    ['new pill', [false]],
    'and gives a note no name: its pill is her label',
  );
  for (const id of ['sec', 'co', 'fr']) await edit(id, { text: 'Zqold way' });
  assert.deepStrictEqual(
    (await Promise.all(['sec', 'co', 'fr'].map(stored))).map(c => [c.name, 'text' in c]),
    [
      ['sec Myra', false],
      ['co Myra', false],
      ['fr Myra', false],
    ],
    'nor is text for a section, a collection or a screen: each keeps its name and gains no text',
  );
  await edit('sw', { text: 'Zqold way' });
  assert.deepStrictEqual(
    [(await stored('sw')).name, has(await stored('sw'), 'text')],
    ['sw Myra', [false]],
    'or for a colour',
  );

  // what she adds
  await apply({
    say: 'Done',
    add: [
      { type: 'colour', hex: '#336699', name: 'Zqadded colour', x: 0, y: 700 },
      { type: 'colour', hex: '#996633', label: 'Zqold way', text: 'Zqnot a name', x: 200, y: 700 },
      { type: 'note', name: 'Zqold way', body: 'Zqkept words', x: 400, y: 700 },
    ],
    collections: [
      { name: 'Zqadded collection', x: 0, y: 900 },
      { text: 'Zqold collection way', x: 400, y: 900 },
    ],
    screens: [
      {
        name: 'Zqadded screen',
        items: [
          { piece: 'Text', text: 'Hello' },
          { piece: 'Icon', name: 'heart' },
          { piece: 'Nav bar', title: 'Zq', icon: 'bell' },
        ],
      },
    ],
  });
  const all = await cardsOnPage();
  const added = (word: string) => all.find(c => JSON.stringify(c).includes(word)) ?? {};
  assert.deepStrictEqual(
    [added('Zqadded colour').type, added('Zqadded colour').name, has(added('Zqadded colour'), 'label', 'text')],
    ['colour', 'Zqadded colour', [false, false]],
    'a colour she adds with a name has it, and no label',
  );
  const oldColour = all.find(c => c.hex === '#996633') ?? {};
  assert.deepStrictEqual(
    [oldColour.type, has(oldColour, 'name', 'text'), oldColour.label],
    ['colour', [false, false], 'Zqold way'],
    'one she adds with a label and text has no name and no text: the label is the pill, as on any card',
  );
  const oldNote = added('Zqkept words');
  assert.deepStrictEqual(
    [oldNote.type, has(oldNote, 'name')],
    ['note', [false]],
    'a note she adds with a name has none',
  );
  assert.deepStrictEqual(
    [added('Zqadded collection').type, added('Zqadded collection').name, has(added('Zqadded collection'), 'text')],
    ['collection', 'Zqadded collection', [false]],
    'a collection she adds is named by its name, and has no text',
  );
  const oldColl = all.find(c => c.type === 'collection' && c.y === 900 && c.x !== 0) ?? {};
  assert.deepStrictEqual(
    [oldColl.type, oldColl.name, has(oldColl, 'text')],
    ['collection', '', [false]],
    'and one she names with text has no name, and no text',
  );
  assert.strictEqual(added('Zqadded screen').name, 'Zqadded screen', 'a screen she adds has its name');
  const icons = all.filter(c => c.type === 'icon' && c.id !== 'ic');
  assert.deepStrictEqual(
    [icons.map(c => c.icon).sort(), icons.map(c => 'name' in c)],
    [
      ['arrow-left', 'bell', 'heart'],
      [false, false, false],
    ],
    'the icons of the pieces she adds hold their glyph as icon, and have no name',
  );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT NAMES MYRA OK');
} finally {
  await l.close();
}
