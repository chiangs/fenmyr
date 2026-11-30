// Myra and the ids of the five kinds of card of format 10: she is told the colour's in her instructions and shown all five in
// the board, she adds a colour by its id, and an add that names an old one makes a note, as nothing maps an old id to a new
// one; her edits land in the colour, the voice memo and the vault note, which keeps its title as the file's; Undo gives back
// cards it took with their new ids; and the change set an older chat kept under a button still shows the cards it names. The
// vault notes she makes are in tests/replies.ts, and the step on its own is tests/boardFormatKinds.ts.
import assert from 'node:assert';
import { ask } from '../src/host/prompts.ts';
import { MYRA_ADDS } from '../src/web/myra/applyTypes.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { board, byId, card, rec } from './support/zipKit.ts';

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
  '"hex": "#rrggbb for colour", "name": "a colour\'s name"',
  '"name": "a new name, for a colour, section, collection or screen"',
])
  assert.ok(prompt.includes(says), `she is told: ${says}`);
assert.ok(
  !/"swatch"|"vnote"|"audio"|"ink"|"type": "path"|\| "path"/.test(prompt),
  'and no old id is left in her instructions as a kind of card, though the vault note path she gives is still "path"',
);
assert.deepStrictEqual(
  [...MYRA_ADDS],
  ['checklist', 'bigTitle', 'colour', 'doc', 'font'],
  'the kinds she may add are named by the new ids',
);

const at = (id: string, type: string, x: number, more: Record<string, unknown> = {}) =>
  card(id, type, { x, y: 120, w: 200, h: 140, r: 0, ...more });
// in format 9, as the last build wrote it: the new part names and the old ids of these five, and a chat whose reply
// changed two of them
const onPage = board('b1', {
  v: 9,
  name: 'Kinds',
  cards: [
    at('sw', 'swatch', 0, { hex: '#cc7722', name: 'Zqcolour', w: 120, h: 150 }),
    at('au', 'audio', 260, { title: 'Zqmemo', transcript: 'Zqmemowords', w: 290, h: 150 }),
    at('ik', 'ink', 640, {
      pts: [
        [0, 0, 0],
        [40, 30, 5],
      ],
      ow: 40,
      oh: 40,
      w: 40,
      h: 40,
    }),
    at('vn', 'vnote', 780, { vault: 'v', path: 'a.md', title: 'Zqvault', w: 300, h: 270 }),
    at('pt', 'path', 1160, {
      pts: [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
        { x: 40, y: 60 },
      ],
      closed: true,
      ow: 80,
      oh: 60,
      w: 80,
      h: 60,
    }),
    at('n', 'note', 1300, { title: 'Zqnote', body: 'Zqbody' }),
  ],
  tray: [at('tsw', 'swatch', 0, { hex: '#112233', name: 'Zqtray' })],
  view: { x: 0, y: 0, z: 1 },
  chat: [
    { who: 'me', text: 'Add a colour', t: 1 },
    {
      who: 'myra',
      text: 'Added it.',
      t: 2,
      acts: [{ kind: 'changes', reply: 'r0', set: { added: ['sw'], edited: ['vn'], moved: ['au'] } }],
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
      ['sw', 'colour'],
      ['au', 'voiceMemo'],
      [undefined, 'sketch'],
      ['vn', 'vaultNote'],
      ['pt', 'penShape'],
      ['n', 'note'],
    ],
    'she is shown a colour, a voice memo, a drawing as a sketch, a vault note and a pen shape by their new ids',
  );
  assert.deepStrictEqual(
    list(seen.cards).find(c => c.type === 'sketch')?.strokes,
    ['ik'],
    'and the sketch lists the drawing by its id, which is the one she acts on',
  );
  assert.deepStrictEqual(
    list(seen.unsorted).map(c => [c.id, c.type]),
    [['tsw', 'colour']],
    'and the card in Unsorted',
  );
  assert.deepStrictEqual(
    [byId(seen, 'sw').name, byId(seen, 'sw').hex, byId(seen, 'au').title, byId(seen, 'au').transcript],
    ['Zqcolour', '#cc7722', 'Zqmemo', 'Zqmemowords'],
    'with the part each keeps its words in',
  );
  assert.deepStrictEqual(
    Object.keys(byId(seen, 'vn')).sort(),
    ['h', 'id', 'type', 'w', 'x', 'y'],
    'and a vault note by where it is only, its words being the vault’s',
  );

  // what the chat kept of an older reply still names the cards it changed, which are the new kinds now
  await tap('Added it.', 'Show on board');
  await still(page);
  assert.deepStrictEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll('#cards .card.sel')].map(c => (c instanceof HTMLElement ? c.dataset.id : '')),
    ),
    ['sw', 'au', 'vn'],
    'Show on board under a reply made before this step selects the colour, the memo and the vault note it named',
  );

  // what she adds: the colour's id makes the card, named and drawn as a colour
  const before = await ids();
  await apply({
    say: 'Added.',
    add: [{ type: 'colour', hex: '#336699', name: 'Zqsea', x: 0, y: 600 }],
  });
  await still(page);
  const added = (await cardsOnPage()).filter(c => !before.has(c.id));
  assert.deepStrictEqual(
    added.map(c => [c.type, c.hex, c.name]),
    [['colour', '#336699', 'Zqsea']],
    'her add of a colour makes a colour, with its hex and its name',
  );
  assert.strictEqual(
    await page.locator(`#cards [data-id="${added[0]?.id}"].colour .hex b`).textContent(),
    'Zqsea',
    'which is drawn as one, with its name',
  );

  // her old ids make nothing of their own: an add that names one makes a note, as any kind she was not told does
  const beforeOld = await ids();
  await apply({
    say: 'Old ids.',
    add: [
      { type: 'swatch', hex: '#123456', x: 300, y: 600 },
      { type: 'audio', title: 'Zqold', x: 600, y: 600 },
    ],
  });
  await still(page);
  assert.deepStrictEqual(
    (await cardsOnPage()).filter(c => !beforeOld.has(c.id)).map(c => c.type),
    ['note', 'note'],
    'an add of a swatch or an audio makes a note, and nothing maps her old ids to the new ones',
  );

  // her edits land in the card of each kind, and not in a vault note's title, which is its file's
  await apply({
    say: 'Edited.',
    edit: [
      { id: 'sw', name: 'Zqrecolour', hex: '#aa0000' },
      { id: 'au', title: 'Zqretitle', transcript: 'Zqrewords' },
      { id: 'vn', title: 'Zqrename', label: 'Zqnewpill' },
    ],
  });
  await still(page);
  assert.deepStrictEqual(
    [
      (await stored('sw')).name,
      (await stored('sw')).hex,
      (await stored('au')).title,
      (await stored('au')).transcript,
      (await stored('vn')).title,
      (await stored('vn')).label,
    ],
    ['Zqrecolour', '#aa0000', 'Zqretitle', 'Zqrewords', 'Zqvault', 'Zqnewpill'],
    'an edit changes a colour’s name and hex, a memo’s title and words, and a vault note’s label but not its title',
  );

  // Undo of a reply she made gives the cards back, with their new ids
  const FIVE = ['sw', 'au', 'ik', 'vn', 'pt'];
  await apply({ say: 'Tidied.', remove: FIVE });
  await still(page);
  assert.deepStrictEqual(
    (await kinds()).filter(([id]) => FIVE.includes(String(id))),
    [],
    'she removes the five cards',
  );
  await tap('Tidied.', 'Undo');
  await still(page);
  assert.deepStrictEqual(
    (await kinds()).filter(([id]) => FIVE.includes(String(id))).sort(),
    [
      ['au', 'voiceMemo'],
      ['ik', 'drawing'],
      ['pt', 'penShape'],
      ['sw', 'colour'],
      ['vn', 'vaultNote'],
    ],
    'Undo puts them back, each with its new id',
  );
  assert.deepStrictEqual(
    [(await stored('sw')).name, (await stored('au')).transcript, (await stored('vn')).label],
    ['Zqrecolour', 'Zqrewords', 'Zqnewpill'],
    'with the words they had',
  );
  assert.strictEqual(
    await page.evaluate(() => document.querySelectorAll('#cards .card.unknown').length),
    0,
    'and none is drawn as the Unknown card',
  );
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('BOARD FORMAT KINDS MYRA OK');
} finally {
  await l.close();
}
