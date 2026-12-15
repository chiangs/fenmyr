// Myra and the ids of the four kinds of card (format 9): she is told them in her instructions and shown them in the board,
// she adds them by them, and an add that names an old id makes a note, as nothing maps an old id to a new one; her edits land
// in the checklist, the big title, the collection and the screen; a collection she makes is a collection; Undo gives back
// a card it took with its new id; and the change set an older chat kept under a button still shows the cards it names. The
// step on its own is tests/boardFormatTypes.ts.
import assert from 'node:assert';
import { ask } from '../src/host/prompts.ts';
import { MYRA_ADDS } from '../src/web/myra/applyTypes.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, byId, card, itemsSay, rec } from './support/zipKit.ts';

// what she is told
const prompt = ask({
  request: 'plan a trip',
  boardJSON: '{}',
  style: { name: 'Myra', chat: 'normal', emoji: true },
  commands: [],
  confirmed: false,
  mobbin: false,
  higgs: false,
  web: false,
  vaultNotes: [],
  vaultTasks: undefined,
  canVault: false,
  prototype: false,
  files: [],
  plan: undefined,
});
for (const says of [
  '"type": "note" | "checklist" | "bigTitle" | "colour" | "doc" | "font"',
  '"items": ["for checklist (or {"t": "...", "done": true} for one already done)"]',
  '"items": ["the full new list, for a checklist"]',
  'A "collection" card is a COLLECTION',
  'a "bigTitle" is one line of big text',
])
  assert.ok(prompt.includes(says), `she is told: ${says}`);
assert.ok(
  !/"todo"|"coll"|"frame"|\| "title"/.test(prompt),
  'and no old id is left in her instructions: not todo, coll or frame as a type, nor title as the type of a big title',
);
assert.deepStrictEqual(
  [...MYRA_ADDS],
  ['checklist', 'bigTitle', 'colour', 'doc', 'font'],
  'the kinds she may add are named by the new ids',
);

const at = (id: string, type: string, x: number, more: Record<string, unknown> = {}) =>
  card(id, type, { x, y: 120, w: 200, h: 140, r: 0, ...more });
// in format 8, as the last build wrote it: the new part names and the old ids, and a chat whose reply changed two of them
const onPage = board('b1', {
  v: 8,
  name: 'Typed',
  cards: [
    at('td', 'todo', 0, { title: 'Zqlist', items: [{ t: 'Zqitem', done: false }] }),
    at('bt', 'title', 260, { text: 'Zqbig', w: 320, h: 50 }),
    at('co', 'coll', 640, { name: 'Zqcoll', kids: [], color: 'pink', w: 288, h: 200 }),
    at('fr', 'frame', 1000, { name: 'Zqscreen', device: 'Custom', w: 240, h: 420 }),
    at('n', 'note', 1300, { title: 'Zqnote', body: 'Zqbody' }),
  ],
  tray: [at('tt', 'todo', 0, { title: 'Zqtray', items: [] })],
  view: { x: 0, y: 0, z: 1 },
  chat: [
    { who: 'me', text: 'Start a list', t: 1 },
    {
      who: 'myra',
      text: 'Started it.',
      t: 2,
      acts: [{ kind: 'changes', reply: 'r0', set: { added: ['td'], edited: ['co'], relaid: { co: ['n'] } } }],
    },
  ],
});
const l = await launch({ boards: [onPage], open: 'b1', claude: true, settings: { chatKeep: 'board' } });
const { page } = l;
const cardsOnPage = (): Promise<Record<string, unknown>[]> =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard().cards)));
const stored = async (id: string) => byId({ cards: await cardsOnPage() }, id);
const kinds = async () => (await cardsOnPage()).map(c => [c.id, c.type]);
const apply = (reply: Record<string, unknown>) => page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), reply);
const made = async (before: Set<unknown>) => (await cardsOnPage()).filter(c => !before.has(c.id));
const ids = async () => new Set((await cardsOnPage()).map(c => c.id));
const tap = (text: string, label: string) =>
  page.locator('#mcList .mc-msg', { hasText: text }).locator('.m-acts button', { hasText: label }).click();
try {
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));

  // what she is shown
  const shown = await page.evaluate(async () => {
    let snap: unknown;
    window.Fenmyr.ask = async (_prompt, s) => {
      snap = s;
      return JSON.stringify({ say: 'ok' });
    };
    await window.__fenmyr.ask('what is on the board?');
    return JSON.parse(JSON.stringify(snap ?? null));
  });
  const seen = rec(shown);
  const list = (x: unknown) => (Array.isArray(x) ? x.map(rec) : []);
  assert.deepStrictEqual(
    list(seen.cards).map(c => [c.id, c.type]),
    [
      ['td', 'checklist'],
      ['bt', 'bigTitle'],
      ['co', 'collection'],
      ['fr', 'screen'],
      ['n', 'note'],
    ],
    'she is shown a checklist, a big title, a collection and a screen by their new ids',
  );
  assert.deepStrictEqual(
    list(seen.unsorted).map(c => [c.id, c.type]),
    [['tt', 'checklist']],
    'and the card in Unsorted',
  );
  assert.deepStrictEqual(
    [byId(seen, 'td').title, byId(seen, 'bt').text, byId(seen, 'co').name, byId(seen, 'fr').name],
    ['Zqlist', 'Zqbig', 'Zqcoll', 'Zqscreen'],
    'with the part each keeps its words in',
  );

  // what the chat kept of an older reply still names the cards it changed, which are the new kinds now
  await tap('Started it.', 'Show on board');
  await still(page);
  assert.deepStrictEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('#cards .card.sel')].map(c => (c instanceof HTMLElement ? c.dataset.id : '')),
    ),
    ['co', 'td'],
    'Show on board under a reply made before this step selects the checklist and the collection it named',
  );
  assert.strictEqual(
    await page
      .locator('#mcList .mc-msg', { hasText: 'Started it.' })
      .locator('.m-acts button', { hasText: 'Undo' })
      .count(),
    0,
    'and no Undo: what a reply changed is kept in memory only, and this one was made by a build before',
  );

  // what she adds: the new ids make the cards, in the style of their kind
  const before = await ids();
  await apply({
    say: 'Added.',
    add: [
      { type: 'checklist', title: 'Zqnewlist', items: ['a', { t: 'b', done: true }], x: 0, y: 600 },
      { type: 'bigTitle', text: 'Zqnewbig', x: 300, y: 600 },
      { type: 'checklist', title: 'Zqinside', items: ['c'], in: 'co' },
    ],
    titles: [{ text: 'Zqtitles', x: 600, y: 600 }],
    collections: [{ name: 'Zqnewcoll', x: 900, y: 600 }],
    screens: [{ name: 'Zqnewscreen', device: 'iPhone', items: [{ piece: 'Heading', text: 'Zqhello' }] }],
  });
  await still(page);
  const added = await made(before);
  assert.deepStrictEqual(
    added
      .map(c => [c.type, c.title ?? c.text ?? c.name])
      .filter(([type]) => type !== 'box' && type !== 'text')
      .sort(),
    [
      ['bigTitle', 'Zqnewbig'],
      ['bigTitle', 'Zqtitles'],
      ['checklist', 'Zqinside'],
      ['checklist', 'Zqnewlist'],
      ['collection', 'Zqnewcoll'],
      ['screen', 'Zqnewscreen'],
    ],
    'her add of a checklist and a big title, her titles, her collections and her screens make a checklist, a big title, a collection and a screen',
  );
  const inside = added.find(c => c.title === 'Zqinside');
  assert.deepStrictEqual(
    [(await stored('co')).kids, inside?.type],
    [[inside?.id], 'checklist'],
    'a checklist she adds with in goes into the collection that was there',
  );
  assert.strictEqual(
    await page.evaluate(() => document.querySelectorAll('#cards .card.unknown').length),
    0,
    'and none is drawn as the Unknown card',
  );

  // her old ids make nothing of their own: an add that names one makes a note, as any kind she was not told does
  const beforeOld = await ids();
  await apply({
    say: 'Old ids.',
    add: [
      { type: 'todo', title: 'Zqoldlist', items: ['a'], x: 0, y: 900 },
      { type: 'title', text: 'Zqoldbig', x: 300, y: 900 },
    ],
  });
  await still(page);
  assert.deepStrictEqual(
    (await made(beforeOld)).map(c => c.type),
    ['note', 'note'],
    'an add of a todo or a title makes a note, and nothing maps her old ids to the new ones',
  );

  // her edits land in the card of each kind
  await apply({
    say: 'Edited.',
    edit: [
      { id: 'td', title: 'Zqrelist', items: ['x', 'y'] },
      { id: 'bt', text: 'Zqrebig' },
      { id: 'co', name: 'Zqrecoll' },
      { id: 'fr', name: 'Zqrescreen' },
    ],
  });
  await still(page);
  assert.deepStrictEqual(
    [
      (await stored('td')).title,
      itemsSay((await stored('td')).items),
      (await stored('bt')).text,
      (await stored('co')).name,
      (await stored('fr')).name,
    ],
    [
      'Zqrelist',
      [
        { t: 'x', done: false },
        { t: 'y', done: false },
      ],
      'Zqrebig',
      'Zqrecoll',
      'Zqrescreen',
    ],
    'an edit changes a checklist’s title and items, a big title’s text, and a collection’s and a screen’s name',
  );

  // Undo of a reply she made gives the cards back, with their new ids
  await apply({ say: 'Tidied.', remove: ['td', 'bt', 'co', 'fr'] });
  await still(page);
  assert.deepStrictEqual(
    (await kinds()).filter(([id]) => ['td', 'bt', 'co', 'fr'].includes(String(id))),
    [],
    'she removes the four cards',
  );
  await tap('Tidied.', 'Undo');
  await still(page);
  assert.deepStrictEqual(
    (await kinds()).filter(([id]) => ['td', 'bt', 'co', 'fr'].includes(String(id))).sort(),
    [
      ['bt', 'bigTitle'],
      ['co', 'collection'],
      ['fr', 'screen'],
      ['td', 'checklist'],
    ],
    'Undo puts them back, each with its new id',
  );
  assert.deepStrictEqual(
    [(await stored('td')).title, (await stored('bt')).text, (await stored('co')).name, (await stored('fr')).name],
    ['Zqrelist', 'Zqrebig', 'Zqrecoll', 'Zqrescreen'],
    'with the words they had',
  );
  assert.strictEqual(
    await page.evaluate(() => document.querySelectorAll('#cards .card.unknown').length),
    0,
    'and none is drawn as the Unknown card',
  );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT TYPES MYRA OK');
} finally {
  await l.close();
}
