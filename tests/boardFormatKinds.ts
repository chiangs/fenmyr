// Format 9 to 10 gives five more kinds of card the name people see as their type id: a `swatch` is a `colour`, an `audio` a
// `voiceMemo`, an `ink` a `drawing`, a `vnote` a `vaultNote` and a `path` a `penShape`. It is one more row of the `types`
// kind, so it runs on every card held anywhere (a board's cards and Unsorted, a template, a copy, a zip) before any card is
// read, and none turns into the Unknown card. A board of format 1, 8 or 9 takes it after the steps it still owes, one of
// the current format is left as it is, and what the zip leaves out of a vault note is still left out of one. No app runs
// here; tests/boardFormatKindsPage.ts and tests/boardFormatKindsStore.ts open one, and Myra's side is
// tests/boardFormatKindsMyra.ts. The first four ids are tests/boardFormatTypes.ts's.
import assert from 'node:assert';
import { BOARD_FORMAT, upgradeBoard, upgradeCard } from '../src/shared/boardFormat.ts';
import { cardName, isCardType } from '../src/shared/cardTypes.ts';
import { DEFAULTS, noCut, stripBoard } from '../src/shared/fenmyrStrip.ts';
import { readZip } from '../src/shared/fenmyrZip.ts';
import { isCardOf, parseBoard, readCards } from '../src/shared/model.ts';
import { readCopy } from '../src/shared/readCopy.ts';
import { storedBoard } from '../src/shared/stored.ts';
import { brief, screensOf } from '../src/web/proto/brief.ts';
import { hasPicture } from '../src/web/proto/pictures.ts';
import { sendList } from '../src/web/proto/sketchSend.ts';
import { board, byId, card, manifestFor, rec, typeAt, typeNow, zipOf } from './support/zipKit.ts';

const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const open = (raw: unknown) => {
  const b = parseBoard(raw);
  assert.ok(b, 'a board file opens');
  return b;
};
const typesOf = (cards: unknown) => (Array.isArray(cards) ? cards.map(c => rec(c).type) : []);

assert.ok(BOARD_FORMAT >= 10, 'the format this build writes is after the second types step');

// the five kinds, as they were called and as they are called: the old ids are no card type, the new ones are
const KINDS = [
  ['swatch', 'colour'],
  ['audio', 'voiceMemo'],
  ['ink', 'drawing'],
  ['vnote', 'vaultNote'],
  ['path', 'penShape'],
] as const;
assert.deepStrictEqual(
  KINDS.map(([was, now]) => [isCardType(was), isCardType(now), typeNow(was)]),
  KINDS.map(([, now]) => [false, true, now]),
  'a card type is the new id and not the old one',
);
assert.deepStrictEqual(
  KINDS.map(([was, now]) => [typeAt(9, was), typeAt(10, was), cardName({ type: now })]),
  [
    ['swatch', 'colour', 'Colour'],
    ['audio', 'voiceMemo', 'Voice memo'],
    ['ink', 'drawing', 'Drawing'],
    ['vnote', 'vaultNote', 'Vault note'],
    ['path', 'penShape', 'Pen shape'],
  ],
  'a card is called what people call its kind, whatever its id is',
);

// every part a step before this one moves, as a board of format 1 holds them, on the five kinds and on one that is not
const MEMO = 'data:audio/webm;base64,AAAA';
const STROKE = [
  [0, 0, 0],
  [20, 30, 5],
];
const SHAPE = [
  { x: 0, y: 0 },
  { x: 80, y: 0 },
  { x: 40, y: 60 },
];
const oldCards = () => [
  card('sw', 'swatch', { hex: '#c0ffee', label: 'Zqcolour', tagText: 'Zqpill', hideHex: true, autoName: true }),
  card('au', 'audio', { title: 'Zqmemo', text: 'Zqmemowords', dur: 3, ready: true, wave: [1, 2], src: MEMO }),
  card('ik', 'ink', { pts: STROKE, pen: 'pen', size: 2, ink: 'ink', ow: 40, oh: 40 }),
  card('vn', 'vnote', {
    vault: 'v1',
    path: 'a.md',
    title: 'Zqvault',
    excerpt: 'Zqwords',
    props: [['k', 'v']],
    tagText: 'Zqv',
  }),
  card('pt', 'path', { pts: SHAPE, closed: true, fill: '#ffdcd8', ow: 80, oh: 60 }),
  card('n', 'note', { name: 'Zqnote', text: 'Zqnotewords' }),
];
const nowCards = () => [
  card('sw', 'colour', { hex: '#c0ffee', name: 'Zqcolour', label: 'Zqpill', hideHex: true, autoName: true }),
  card('au', 'voiceMemo', { title: 'Zqmemo', transcript: 'Zqmemowords', dur: 3, ready: true, wave: [1, 2], src: MEMO }),
  card('ik', 'drawing', { pts: STROKE, pen: 'pen', size: 2, ink: 'ink', ow: 40, oh: 40 }),
  card('vn', 'vaultNote', {
    vault: 'v1',
    path: 'a.md',
    title: 'Zqvault',
    excerpt: 'Zqwords',
    props: [['k', 'v']],
    label: 'Zqv',
  }),
  card('pt', 'penShape', { pts: SHAPE, closed: true, fill: '#ffdcd8', ow: 80, oh: 60 }),
  card('n', 'note', { title: 'Zqnote', body: 'Zqnotewords' }),
];
const oldTray = () => [
  card('tsw', 'swatch', { hex: '#112233', label: 'Zqtraycolour' }),
  card('tpt', 'path', { pts: SHAPE, ow: 80, oh: 60 }),
];
const nowTray = () => [
  card('tsw', 'colour', { hex: '#112233', name: 'Zqtraycolour' }),
  card('tpt', 'penShape', { pts: SHAPE, ow: 80, oh: 60 }),
];
const NOW = ['colour', 'voiceMemo', 'drawing', 'vaultNote', 'penShape', 'note'];

// a format 1 board opens with each kind as its new id and every part of it kept, and none as the Unknown card
const old = board('b1', { cards: oldCards(), tray: oldTray() });
const opened = open(old);
assert.strictEqual(opened.v, BOARD_FORMAT, 'a format 1 board opens as the current format');
assert.deepStrictEqual(typesOf(opened.cards), NOW, 'its cards are the new kinds');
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

// a board of format 8 holds the first four kinds under their old ids too, and takes both type steps; one of format 9 takes
// only this one, and the steps before it do not run again: a colour keeps the name and the label it has, a memo a stray text
const nine = open(
  board('b9', {
    v: 9,
    cards: [
      card('td', 'checklist', { title: 'Zqlist' }),
      card('sw', 'swatch', { hex: '#fff', name: 'Zqname', label: 'Zqlabel' }),
      card('au', 'audio', { title: 'Zqmemo', transcript: 'Zqwords', text: 'Zqstray' }),
      card('vn', 'vnote', { vault: 'v1', path: 'a.md', label: 'Zqpill' }),
    ],
    tray: [card('tik', 'ink', { pts: STROKE, ow: 40, oh: 40 })],
  }),
);
assert.deepStrictEqual(
  [nine.v, typesOf(nine.cards), typesOf(nine.tray)],
  [BOARD_FORMAT, ['checklist', 'colour', 'voiceMemo', 'vaultNote'], ['drawing']],
  'a format 9 board has its five kinds moved, in its cards and in Unsorted, and the four before them left',
);
assert.deepStrictEqual(
  [
    byId(nine, 'sw').name,
    byId(nine, 'sw').label,
    byId(nine, 'au').text,
    byId(nine, 'au').transcript,
    byId(nine, 'vn').label,
  ],
  ['Zqname', 'Zqlabel', 'Zqstray', 'Zqwords', 'Zqpill'],
  'and the steps before it do not run again: a colour keeps its name and its label, a memo its stray text',
);
const eight = open(
  board('b8', {
    v: 8,
    cards: [
      card('td', 'todo', { title: 'Zq' }),
      card('sw', 'swatch', { hex: '#fff', name: 'Zq' }),
      card('pt', 'path', { pts: SHAPE, ow: 8, oh: 6 }),
    ],
    tray: [card('tau', 'audio', { title: 'Zq', transcript: 'Zq' })],
  }),
);
assert.deepStrictEqual(
  [eight.v, typesOf(eight.cards), typesOf(eight.tray)],
  [BOARD_FORMAT, ['checklist', 'colour', 'penShape'], ['voiceMemo']],
  'a format 8 board takes both type steps, so the old four and the old five all end up under their new ids',
);

// it saves back with the new ids, in the current format, and what it saved reads back and saves the same
const saved = json(storedBoard(opened));
assert.strictEqual(saved.v, BOARD_FORMAT, 'it saves back as the current format');
assert.deepStrictEqual(
  [typesOf(saved.cards), typesOf(saved.tray)],
  [NOW, ['colour', 'penShape']],
  'with each kind under its new id, on the board and in Unsorted',
);
assert.ok(!/"type":"(swatch|audio|ink|vnote|path)"/.test(JSON.stringify(saved)), 'and no card says an old id');
assert.deepStrictEqual(json(storedBoard(open(saved))), saved, 'what it saved reads back and saves the same');
assert.deepStrictEqual(upgradeBoard(upgradeBoard(old)), upgradeBoard(old), 'upgrading a format 1 board twice is once');
assert.deepStrictEqual(
  [...oldCards(), ...oldTray()].map(c => upgradeCard(upgradeCard(c, 1), 1)),
  [...oldCards(), ...oldTray()].map(c => upgradeCard(c, 1)),
  'a card upgraded twice is upgraded once: no new id is the old id of another row',
);

// every kind of card there is, in a board of each format: all of them come out as themselves, under the id this build uses
const EVERY = [
  'note',
  'todo',
  'title',
  'image',
  'link',
  'swatch',
  'coll',
  'doc',
  'canvas',
  'shape',
  'stamp',
  'audio',
  'video',
  'spotify',
  'ink',
  'frame',
  'section',
  'box',
  'text',
  'icon',
  'font',
  'vnote',
  'path',
];
const everyIn = (v?: number) =>
  open(
    board('bk', {
      ...(v === undefined ? {} : { v }),
      cards: EVERY.map(type =>
        card(`c-${type}`, typeAt(v ?? 1, type), {
          ...(type === 'swatch' ? { hex: '#fff' } : {}),
          ...(type === 'coll' ? { kids: [] } : {}),
        }),
      ),
    }),
  );
for (const v of [undefined, 8, 9])
  assert.deepStrictEqual(
    typesOf(everyIn(v).cards),
    EVERY.map(typeNow),
    `a board of format ${v ?? 1} with every kind of card opens each as itself, under the id of this build`,
  );

// the current format and a newer one are left as they are: an old id on one is not a kind this build knows, and the card is
// kept whole as the Unknown card rather than guessed at
const stray = open(
  board('b10', { v: BOARD_FORMAT, cards: KINDS.map(([was]) => card(`s-${was}`, was, { hex: '#fff' })) }),
);
assert.deepStrictEqual(
  [typesOf(stray.cards), (stray.cards ?? []).map(c => rec(rec(c).original).type)],
  [KINDS.map(() => 'unknown'), KINDS.map(([was]) => was)],
  'a board of the current format is not retyped: an old id is a card it cannot read, and the card is kept as it was',
);
const later = board('b11', { v: BOARD_FORMAT + 1, cards: [card('sw', 'colour', { hex: '#fff' })] });
assert.deepStrictEqual(json(parseBoard(later)), later, 'a board of a later format is not upgraded, and keeps its v');
assert.deepStrictEqual(json(storedBoard(open(later))), later, 'and saves back in that format');

// a colour with no hex of its own is white, and is not taken for one with a hex until it has one, whatever it is called
assert.deepStrictEqual(
  [
    rec(readCards([card('a', 'swatch', {})], 1)[0]),
    rec(readCards([card('b', 'colour', { hex: 7 })], BOARD_FORMAT)[0]),
  ].map(c => [c.type, c.hex]),
  [
    ['colour', '#ffffff'],
    ['colour', '#ffffff'],
  ],
  'a colour with no hex is read as white, in format 1 and in the current format, and is never the Unknown card',
);
assert.deepStrictEqual(
  [card('c', 'colour', {}), card('d', 'colour', { hex: '#fff' })].map(c => isCardOf(c, 'colour')),
  [false, true],
  'and a card is a colour only with a hex of its own',
);

// a template and a copy hold cards outside a board, and say their format the same way
const held = (v: number | undefined, kinds: readonly string[]) => ({
  ...(v === undefined ? {} : { v }),
  cards: kinds.map((type, i) => card(`h${i}`, type, type === 'swatch' || type === 'colour' ? { hex: '#fff' } : {})),
});
const heldTypes = (raw: Record<string, unknown>) => readCopy(raw).cards.map(c => c.type);
const OLD = KINDS.map(([was]) => was);
assert.deepStrictEqual(
  heldTypes(held(undefined, OLD)),
  NOW.slice(0, 5),
  'a format 1 template or copy has its kinds moved',
);
assert.deepStrictEqual(heldTypes(held(9, OLD)), NOW.slice(0, 5), 'a format 9 one has its kinds moved');
assert.deepStrictEqual(
  heldTypes(held(BOARD_FORMAT, NOW.slice(0, 5))),
  NOW.slice(0, 5),
  'one of the current format is read as it is',
);
assert.deepStrictEqual(
  heldTypes(held(BOARD_FORMAT, OLD)),
  OLD.map(() => 'unknown'),
  'and an old id on it is not read as a kind',
);
assert.deepStrictEqual(
  readCards(held(9, OLD).cards, 9).map(c => c.type),
  NOW.slice(0, 5),
  'cards read straight from a list in format 9 are moved too',
);

// the change set under one of Myra's reply buttons holds only card ids: a format 1 and a format 9 chat are read as they
// were, and the ids still name the same cards, which are the new kinds
const SET = {
  added: ['sw'],
  moved: ['au'],
  edited: ['vn'],
  removed: ['gone'],
  relaid: { co: ['ik'] },
  skipped: ['pt'],
};
const reply = [
  { who: 'myra', text: 'Done', t: 1, acts: [{ kind: 'changes', reply: 'r1', set: SET }] },
  { who: 'me', text: 'Thanks', t: 2 },
];
for (const v of [undefined, 9]) {
  const b = open(
    board('bc', {
      ...(v === undefined ? {} : { v }),
      cards: v === 9 ? [card('sw', 'swatch', { hex: '#fff' }), card('au', 'audio', {})] : oldCards(),
      chat: reply,
      chats: [{ id: 'old', title: 'Earlier', t: 1, msgs: reply }],
    }),
  );
  assert.deepStrictEqual(
    json([rec(rec(b.chat?.[0]?.acts?.[0]).set), rec(rec(b.chats?.[0]?.msgs[0]?.acts?.[0]).set)]),
    [SET, SET],
    `a format ${v ?? 1} chat keeps the ids of what a reply changed as they were, in the chat and in an earlier one`,
  );
  assert.deepStrictEqual(
    [byId(b, 'sw').type, byId(b, 'au').type],
    ['colour', 'voiceMemo'],
    'and the cards they name are the new kinds',
  );
}

// a zip from before this step opens, its boards upgraded; what it leaves out of a vault note is left out again, which goes
// by the new id; and one made by this build holds the new ids
const vaulted = board('b9', {
  v: 9,
  cards: [card('vn', 'vnote', { vault: 'v1', path: 'a.md', title: 'Zqvault', excerpt: 'Zqwords' })],
});
const zipped = readZip(
  zipOf(manifestFor(['b1', 'b8', 'b9', 'b10']), {
    b1: old,
    b8: board('b8', { v: 8, cards: [card('au', 'audio', {})] }),
    b9: vaulted,
    b10: board('b10', { v: BOARD_FORMAT, cards: [card('ik', 'drawing', { pts: STROKE, ow: 40, oh: 40 })] }),
  }),
);
assert.ok(zipped.ok, 'a zip of boards is accepted');
const [zOne, zEight, zNine, zNow] = zipped.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [zOne?.v, typesOf(zOne?.cards), typesOf(zOne?.tray), typesOf(zEight?.cards), typesOf(zNow?.cards)],
  [BOARD_FORMAT, NOW, ['colour', 'penShape'], ['voiceMemo'], ['drawing']],
  'a format 1 board in a zip, and a format 8 one, have their kinds moved, and one of the current format is not touched',
);
const zNote = byId(zNine ?? {}, 'vn');
assert.deepStrictEqual(
  [zNote.type, zNote.vault, zNote.path, zNote.unlinked, zNote.excerpt],
  ['vaultNote', undefined, undefined, true, 'Zqwords'],
  'a vault note in a zip loses the link to a vault on this computer, as it is the new id the table names, and is marked',
);
const cut = noCut();
const exported = stripBoard(json(storedBoard(open(vaulted))), DEFAULTS, cut);
assert.deepStrictEqual(
  [byId(exported, 'vn').excerpt, byId(exported, 'vn').notIncluded, cut.vaultText],
  [undefined, true, 1],
  'and what an export leaves out of a vault note, its words, goes too, and is counted',
);

// the builder is sent a card's stored keys as they are, so it reads the five kinds by their new ids and the parts they have
const sent = readCards(nowCards(), BOARD_FORMAT);
const briefs = sent.map(c => rec(brief(c, screensOf(sent), new Map())));
assert.deepStrictEqual(
  briefs.map(b => [b.type, b.name, b.transcript, b.vault]),
  [
    ['colour', 'Zqcolour', undefined, undefined],
    ['voiceMemo', undefined, 'Zqmemowords', undefined],
    ['drawing', undefined, undefined, undefined],
    ['vaultNote', undefined, undefined, 'v1'],
    ['penShape', undefined, undefined, undefined],
    ['note', undefined, undefined, undefined],
  ],
  'the builder reads a colour, a voice memo, a drawing, a vault note and a pen shape by their new ids',
);
assert.deepStrictEqual(
  sendList(sent, sent).map(c => hasPicture(c)),
  [false, false, true, false, false, false],
  'and a drawing is the one of them it is sent a picture of, as a sketch',
);

console.log('BOARD FORMAT KINDS OK');
