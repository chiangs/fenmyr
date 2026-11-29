// Format 8 to 9 gives four kinds of card the name people see as their type id: a `todo` is a `checklist`, a `coll` a
// `collection`, a `frame` a `screen` and a `title` a `bigTitle`. It is a row of a new kind, `types`, which runs on every card
// held anywhere (a board's cards and Unsorted, a template, a copy, a zip) before any card is read, so none turns into the
// Unknown card. A board of format 1 takes this step after the others, one of format 8 takes only this one, one of the
// current format is left as it is, and a template and a copy are read the same way. The change set under one of Myra's reply
// buttons holds only card ids, so it has nothing to move. No app runs here; tests/boardFormatTypesPage.ts opens one, and
// Myra's side is tests/boardFormatTypesMyra.ts.
import assert from 'node:assert';
import { BOARD_FORMAT, upgradeBoard, upgradeCard } from '../src/shared/boardFormat.ts';
import { isCardType } from '../src/shared/cardTypes.ts';
import { buildZip, readZip } from '../src/shared/fenmyrZip.ts';
import { parseBoard, readCards, storedBoard } from '../src/shared/model.ts';
import { readCopy } from '../src/shared/readCopy.ts';
import { brief, screensOf } from '../src/web/proto/brief.ts';
import { board, byId, card, manifestFor, rec, typeNow, zipOf } from './support/zipKit.ts';

const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const open = (raw: unknown) => {
  const b = parseBoard(raw);
  assert.ok(b, 'a board file opens');
  return b;
};
const typesOf = (cards: unknown) => (Array.isArray(cards) ? cards.map(c => rec(c).type) : []);

assert.ok(BOARD_FORMAT >= 9, 'the format this build writes is after the types step');

// the four kinds, as they were called and as they are called: the old ids are no card type, the new ones are
const KINDS = [
  ['todo', 'checklist'],
  ['coll', 'collection'],
  ['frame', 'screen'],
  ['title', 'bigTitle'],
] as const;
assert.deepStrictEqual(
  KINDS.map(([was, now]) => [isCardType(was), isCardType(now), typeNow(was)]),
  KINDS.map(([, now]) => [false, true, now]),
  'a card type is the new id and not the old one',
);

// every card part a step before this one moves, as a board of format 1 holds them, on the four kinds and on one that is not
const oldCards = () => [
  card('td', 'todo', { text: 'Zqlist', items: [{ t: 'Zqitem', done: true }], tagText: 'Zqpill' }),
  card('co', 'coll', {
    text: 'Zqcoll',
    kids: ['n'],
    kanban: true,
    cols: 2,
    colOf: { n: 1 },
    colNames: ['A', 'B'],
    colLimit: [0, 3],
  }),
  card('fr', 'frame', { name: 'Zqscreen', device: 'iPhone', radius: 44, fill: '#ffffff' }),
  card('bt', 'title', { text: 'Zqbig', fixedW: true, tc: '#112233' }),
  card('n', 'note', { name: 'Zqnote', text: 'Zqwords' }),
];
const nowCards = () => [
  card('td', 'checklist', { title: 'Zqlist', items: [{ t: 'Zqitem', done: true }], label: 'Zqpill' }),
  card('co', 'collection', {
    name: 'Zqcoll',
    kids: ['n'],
    kanban: true,
    cols: 2,
    colOf: { n: 1 },
    colNames: ['A', 'B'],
    colLimit: [0, 3],
  }),
  card('fr', 'screen', { name: 'Zqscreen', device: 'iPhone', radius: 44, fill: '#ffffff' }),
  card('bt', 'bigTitle', { text: 'Zqbig', fixedW: true, tc: '#112233' }),
  card('n', 'note', { title: 'Zqnote', body: 'Zqwords' }),
];
const oldTray = () => [card('tt', 'todo', { text: 'Zqtray' }), card('tc', 'coll', { text: 'Zqtraycoll', kids: [] })];
const nowTray = () => [
  card('tt', 'checklist', { title: 'Zqtray' }),
  card('tc', 'collection', { name: 'Zqtraycoll', kids: [] }),
];

// a format 1 board opens with each kind as its new id and every part of it kept, and none as the Unknown card
const old = board('b1', { cards: oldCards(), tray: oldTray() });
const opened = open(old);
assert.strictEqual(opened.v, BOARD_FORMAT, 'a format 1 board opens as the current format');
assert.deepStrictEqual(
  typesOf(opened.cards),
  ['checklist', 'collection', 'screen', 'bigTitle', 'note'],
  'its cards are the new kinds',
);
assert.deepStrictEqual(
  json(opened.cards),
  json(nowCards()),
  'with every part of each kept, and the earlier steps taken too',
);
assert.deepStrictEqual(json(opened.tray), json(nowTray()), 'and so are the cards in Unsorted');
assert.ok(
  [...(opened.cards ?? []), ...(opened.tray ?? [])].every(c => c.type !== 'unknown'),
  'no card turns into the Unknown card',
);

// a board of format 8 takes only this step: what the steps before it move is left as it is
const eight = open(
  board('b8', {
    v: 8,
    cards: [
      card('td', 'todo', { title: 'Zqlist', text: 'Zqstray' }),
      card('co', 'coll', { name: 'Zqcoll', text: 'Zqstray', kids: [] }),
      card('fr', 'frame', { name: 'Zqscreen' }),
      card('bt', 'title', { text: 'Zqbig' }),
    ],
    tray: [card('tt', 'todo', { title: 'Zqtray' })],
  }),
);
assert.deepStrictEqual(
  [eight.v, typesOf(eight.cards), typesOf(eight.tray)],
  [BOARD_FORMAT, ['checklist', 'collection', 'screen', 'bigTitle'], ['checklist']],
  'a format 8 board has its kinds moved, in its cards and in Unsorted, and opens as the current format',
);
assert.deepStrictEqual(
  [byId(eight, 'td').title, byId(eight, 'td').text, byId(eight, 'co').name, byId(eight, 'co').text],
  ['Zqlist', 'Zqstray', 'Zqcoll', 'Zqstray'],
  'the steps before it do not run again: a stray text is left on a checklist and on a collection',
);

// it saves back with the new ids, in the current format, and what it saved reads back and saves the same
const saved = json(storedBoard(opened));
assert.strictEqual(saved.v, BOARD_FORMAT, 'it saves back as the current format');
assert.deepStrictEqual(
  [typesOf(saved.cards), typesOf(saved.tray)],
  [
    ['checklist', 'collection', 'screen', 'bigTitle', 'note'],
    ['checklist', 'collection'],
  ],
  'with each kind under its new id, on the board and in Unsorted',
);
assert.ok(!/"type":"(todo|coll|frame|title)"/.test(JSON.stringify(saved)), 'and no card says an old id');
assert.deepStrictEqual(json(storedBoard(open(saved))), saved, 'what it saved reads back and saves the same');
assert.deepStrictEqual(upgradeBoard(upgradeBoard(old)), upgradeBoard(old), 'upgrading a format 1 board twice is once');
const eightRaw = board('b8', { v: 8, cards: [card('td', 'todo', { title: 'Zq' })] });
assert.deepStrictEqual(upgradeBoard(upgradeBoard(eightRaw)), upgradeBoard(eightRaw), 'and so is a format 8 board');

// every other kind of card is left as it is, in a board of format 1 and one of format 8: the step moves four ids and no more
const OTHERS = [
  'note',
  'image',
  'link',
  'swatch',
  'doc',
  'canvas',
  'shape',
  'stamp',
  'audio',
  'video',
  'spotify',
  'ink',
  'section',
  'box',
  'text',
  'icon',
  'font',
  'vnote',
  'path',
];
const kindsIn = (v?: number) =>
  open(
    board('bk', {
      ...(v === undefined ? {} : { v }),
      cards: [...KINDS.map(([was]) => was), ...OTHERS].map(type =>
        card(`c-${type}`, type, {
          ...(type === 'swatch' ? { hex: '#fff' } : {}),
          ...(type === 'coll' ? { kids: [] } : {}),
        }),
      ),
    }),
  );
for (const v of [undefined, 8]) {
  assert.deepStrictEqual(
    typesOf(kindsIn(v).cards),
    [...KINDS.map(([, now]) => now), ...OTHERS],
    `a board of format ${v ?? 1} with every kind of card opens each as itself, the four under their new ids`,
  );
}

// the current format and a newer one are left as they are: the step ran when the board was written, so an old id on one is
// not a kind this build knows, and the card is kept whole as the Unknown card rather than guessed at
const stray = board('b9', { v: BOARD_FORMAT, cards: [card('td', 'todo', { title: 'stray' })] });
const kept = open(stray).cards?.[0];
assert.deepStrictEqual(
  [kept?.type, rec(rec(kept).original).type],
  ['unknown', 'todo'],
  'a board of the current format is not retyped: an old id is a card it cannot read, and the card is kept as it was',
);
const later = board('b10', { v: BOARD_FORMAT + 1, cards: [card('td', 'checklist', { title: 'later' })] });
assert.deepStrictEqual(json(parseBoard(later)), later, 'a board of a later format is not upgraded, and keeps its v');
assert.deepStrictEqual(json(storedBoard(open(later))), later, 'and saves back in that format');

// the machinery, with steps of its own: a row of types runs after the card rows of its step, which name a card as it was,
// each card takes at most one row of a step, and the next step sees the new id
const steps = [
  {
    cards: [{ type: 'note', from: 'a', to: 'b' }],
    board: [],
    types: [
      { from: 'note', to: 'doc' },
      { from: 'doc', to: 'canvas' },
    ],
  },
  { cards: [{ type: 'doc', from: 'c', to: 'd' }], board: [] },
] as const;
assert.deepStrictEqual(
  upgradeCard({ id: 'x', type: 'note', a: 1, c: 2 }, 1, steps),
  { id: 'x', type: 'doc', b: 1, d: 2 },
  'a card is moved by its own kind’s rows, then retyped once: note is a doc, not a canvas, and the next step names it a doc',
);
assert.deepStrictEqual(
  upgradeCard({ id: 'x', type: 'doc', a: 1, c: 2 }, 1, steps),
  { id: 'x', type: 'canvas', a: 1, c: 2 },
  'a card that was a doc is a canvas, and keeps its parts as the second step never saw a doc',
);
assert.deepStrictEqual(
  upgradeCard({ id: 'x', type: 'note', a: 1 }, 2, steps),
  { id: 'x', type: 'note', a: 1 },
  'a card of the format after the step is not retyped by it',
);
assert.deepStrictEqual(
  [
    upgradeCard({ id: 'x', type: 'link' }, 1, steps),
    upgradeCard({ id: 'x' }, 1, steps),
    upgradeCard({ type: 5 }, 1, steps),
  ],
  [{ id: 'x', type: 'link' }, { id: 'x' }, { type: 5 }],
  'a card of another kind, one with no type and one with a type that is not words are left as they are',
);
assert.strictEqual(upgradeCard('junk', 1, steps), 'junk', 'and what is not a card record is handed back');
// and with the steps there are, a card taken through them again is the card taken through them once
assert.deepStrictEqual(
  [...oldCards(), ...oldTray()].map(c => upgradeCard(upgradeCard(c, 1), 1)),
  [...oldCards(), ...oldTray()].map(c => upgradeCard(c, 1)),
  'a card upgraded twice is upgraded once: no new id is the old id of another row',
);

// a template and a copy hold cards outside a board, and say their format the same way
const held = (v: number | undefined, kinds: readonly string[]) => ({
  ...(v === undefined ? {} : { v }),
  cards: kinds.map((type, i) => card(`h${i}`, type, type === 'coll' || type === 'collection' ? { kids: [] } : {})),
});
const heldTypes = (raw: Record<string, unknown>) => readCopy(raw).cards.map(c => c.type);
assert.deepStrictEqual(
  heldTypes(held(undefined, ['todo', 'coll', 'frame', 'title', 'note'])),
  ['checklist', 'collection', 'screen', 'bigTitle', 'note'],
  'a format 1 template or copy has its kinds moved',
);
assert.deepStrictEqual(
  heldTypes(held(8, ['todo', 'coll', 'frame', 'title'])),
  ['checklist', 'collection', 'screen', 'bigTitle'],
  'a format 8 one has its kinds moved',
);
assert.deepStrictEqual(
  heldTypes(held(BOARD_FORMAT, ['checklist', 'collection', 'screen', 'bigTitle'])),
  ['checklist', 'collection', 'screen', 'bigTitle'],
  'one of the current format is read as it is',
);
assert.deepStrictEqual(
  heldTypes(held(BOARD_FORMAT, ['todo'])),
  ['unknown'],
  'and an old id on it is not read as a kind',
);
assert.deepStrictEqual(
  readCards(held(undefined, ['todo', 'coll']).cards, 1).map(c => c.type),
  ['checklist', 'collection'],
  'cards read straight from a list in format 1 are moved too',
);
assert.deepStrictEqual(
  heldTypes(upgradeBoard(held(undefined, ['todo', 'coll']))),
  heldTypes(held(undefined, ['todo', 'coll'])),
  'and reading a template or a copy again reads what it did',
);

// the change set under one of Myra's reply buttons holds only card ids, in the chat and in an earlier one: nothing in it
// names a kind, so a format 1 or 8 chat is read as it was and the ids still name the same cards
const SET = { added: ['td'], moved: ['bt'], edited: ['co'], removed: ['gone'], relaid: { co: ['n'] }, skipped: ['fr'] };
const reply = (set: unknown) => [
  { who: 'myra', text: 'Done', t: 1, acts: [{ kind: 'changes', reply: 'r1', set }] },
  { who: 'me', text: 'Thanks', t: 2 },
];
const chatted = (v: number | undefined) =>
  open(
    board('bc', {
      ...(v === undefined ? {} : { v }),
      cards: v === 8 ? [card('td', 'todo', { title: 'Zq' })] : oldCards(),
      chat: reply(SET),
      chats: [{ id: 'old', title: 'Earlier', t: 1, msgs: reply(SET) }],
    }),
  );
const setOf = (b: ReturnType<typeof chatted>) =>
  json([rec(rec(b.chat?.[0]?.acts?.[0]).set), rec(rec(b.chats?.[0]?.msgs[0]?.acts?.[0]).set)]);
for (const v of [undefined, 8]) {
  const b = chatted(v);
  assert.deepStrictEqual(
    setOf(b),
    [SET, SET],
    `a format ${v ?? 1} chat keeps the ids of what a reply changed as they were, in the chat and in an earlier one`,
  );
  assert.strictEqual(byId(b, 'td').type, 'checklist', 'and the card it names is a checklist');
}

// a zip from before this step opens, its boards upgraded, and one made by this build holds the new ids
const r = readZip(
  zipOf(manifestFor(['b1', 'b8', 'b9']), {
    b1: old,
    b8: board('b8', {
      v: 8,
      cards: [card('fr', 'frame', { name: 'Zqzip' })],
      tray: [card('tt', 'todo', { title: 'Zq' })],
    }),
    b9: board('b9', { v: BOARD_FORMAT, cards: [card('bt', 'bigTitle', { text: 'Zqnow' })] }),
  }),
);
assert.ok(r.ok, 'a zip of boards is accepted');
const [zipOne, zipEight, zipNow] = r.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [zipOne?.v, typesOf(zipOne?.cards), typesOf(zipOne?.tray)],
  [BOARD_FORMAT, ['checklist', 'collection', 'screen', 'bigTitle', 'note'], ['checklist', 'collection']],
  'a format 1 board in a zip has its kinds moved, on the board and in Unsorted',
);
assert.deepStrictEqual(
  [zipEight?.v, typesOf(zipEight?.cards), typesOf(zipEight?.tray)],
  [BOARD_FORMAT, ['screen'], ['checklist']],
  'and a format 8 one has its kinds moved',
);
assert.deepStrictEqual(typesOf(zipNow?.cards), ['bigTitle'], 'and one of the current format is not touched');
const back = readZip(buildZip(manifestFor(['b1']), [json(storedBoard(opened))]));
assert.ok(back.ok, 'a zip made from the opened board is accepted');
const [inZip] = back.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  typesOf(inZip?.cards),
  ['checklist', 'collection', 'screen', 'bigTitle', 'note'],
  'a board exported keeps its new ids, and comes back with them',
);

// the builder is sent a card's stored keys as they are, so it reads the new ids with no word for it to map, and a screen is
// found by its new id: it is sent its size, and each piece on it its place inside it
const sent = readCards(
  [
    card('td', 'checklist', { title: 'Zqlist' }),
    card('fr', 'screen', { name: 'Zqscreen', x: 100, y: 50, w: 393, h: 852 }),
    card('bx', 'box', { onFrame: 'fr', x: 120, y: 80 }),
  ],
  BOARD_FORMAT,
);
const briefs = sent.map(c => rec(brief(c, screensOf(sent), new Map())));
assert.deepStrictEqual(
  [briefs.map(b => b.type), json(briefs[1]?.size), json(briefs[2]?.at)],
  [['checklist', 'screen', 'box'], { w: 393, h: 852 }, { x: 20, y: 30, w: 100, h: 80 }],
  'the builder reads a checklist and a screen by their new ids, a screen’s size and a piece’s place on it',
);

console.log('BOARD FORMAT TYPES OK');
