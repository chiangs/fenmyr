// Format 7 to 8 stores a board's wires as `wires` and the ones waiting in Unsorted as `trayWires`, where they were `links` and
// `trayLinks`: two board rows, and one for the change set a reply of Myra's keeps under its chat button. A board of format 1
// takes this step after the others, one of format 7 takes only this one, one of the current format is left as it is, and a
// template and a copy are read the same way. No app runs here; tests/boardFormatWiresPage.ts opens one, and Myra's side is
// tests/boardFormatWiresMyra.ts.
import assert from 'node:assert';
import { BOARD_FORMAT, upgradeBoard } from '../src/shared/boardFormat.ts';
import { KEPT } from '../src/shared/fenmyrStrip.ts';
import { buildZip, readZip } from '../src/shared/fenmyrZip.ts';
import { parseBoard } from '../src/shared/model.ts';
import { readCopy } from '../src/shared/readCopy.ts';
import { storedBoard } from '../src/shared/stored.ts';
import { board, byId, card, manifestFor, rec, zipOf } from './support/zipKit.ts';

const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const open = (raw: unknown) => {
  const b = parseBoard(raw);
  assert.ok(b, 'a board file opens');
  return b;
};
const keys = (c: Record<string, unknown>, ...names: string[]) => names.map(k => k in c);

assert.ok(BOARD_FORMAT >= 8, 'the format this build writes is after the wire step');

// a wire as every part of it can be held, so none is lost on the way: an arrowhead at each end, words, dashes, a bend, a
// weight, a colour and the spot each end is pinned to
const FULL = {
  id: 'w1',
  a: 'n',
  b: 'td',
  arrow: 'both',
  label: 'Zqwords',
  dash: true,
  bend: 40,
  w: 4,
  color: '#4f8fc9',
  pa: { u: 1, v: 0.5 },
  pb: { u: 0, v: 0.5 },
};
const PLAIN = { id: 'w2', a: 'td', b: 'dc' };
const TRAYED = { id: 't1', a: 'tn', b: 'tm', arrow: true };

// every part a step before this one moves, as a board of format 1 holds them
const oldCards = () => [
  card('n', 'note', { name: 'Zqtitle', text: 'Zqwords', tagText: 'Zqpill' }),
  card('td', 'todo', { text: 'Zqchecklist', items: [] }),
  card('dc', 'doc', { text: 'Zqdoc', body: 'Zqdocbody' }),
  card('cv', 'canvas', { text: 'Zqcanvas', board: 'x' }),
  card('sw', 'swatch', { hex: '#ffffff', label: 'Zqcolour' }),
  card('se', 'section', { text: 'Zqsection' }),
  card('co', 'coll', { text: 'Zqcollection', kids: [] }),
  card('ic', 'icon', { name: 'star' }),
  card('f', 'font', { font: 'Figtree', text: 'Zqsample' }),
  card('au', 'audio', { title: 'Zqmemo', text: 'Zqmemowords' }),
  card('vd', 'video', { title: 'Zqclip', text: 'Zqclipwords' }),
  card('lk', 'link', { url: 'https://example.com', desc: 'Zqdesc' }),
  card('bt', 'title', { text: 'Zqbig' }),
];
const newCards = () => [
  card('n', 'note', { title: 'Zqtitle', body: 'Zqwords', label: 'Zqpill' }),
  card('td', 'checklist', { title: 'Zqchecklist', items: [] }),
  card('dc', 'doc', { title: 'Zqdoc', body: 'Zqdocbody' }),
  card('cv', 'canvas', { title: 'Zqcanvas', board: 'x' }),
  card('sw', 'colour', { hex: '#ffffff', name: 'Zqcolour' }),
  card('se', 'section', { name: 'Zqsection' }),
  card('co', 'collection', { name: 'Zqcollection', kids: [] }),
  card('ic', 'icon', { icon: 'star' }),
  card('f', 'font', { font: 'Figtree', sample: 'Zqsample' }),
  card('au', 'voiceMemo', { title: 'Zqmemo', transcript: 'Zqmemowords' }),
  card('vd', 'video', { title: 'Zqclip', transcript: 'Zqclipwords' }),
  card('lk', 'link', { url: 'https://example.com', description: 'Zqdesc' }),
  card('bt', 'bigTitle', { text: 'Zqbig' }),
];
// the cards a wire joins, so reading the board keeps it: a wire with an end that is no card is dropped
const joined = (...ids: string[]) => ids.map(id => card(id, 'note'));
const unsorted = () => [
  card('tn', 'note', { name: 'Zqtray', text: 'Zqtraywords' }),
  card('tm', 'note', { text: 'Zqmate' }),
];

// a format 1 board ends with its wires as wires and every part of every card under its new name
const opened = open(board('b1', { cards: oldCards(), links: [FULL, PLAIN], tray: unsorted(), trayLinks: [TRAYED] }));
assert.strictEqual(opened.v, BOARD_FORMAT, 'a format 1 board opens as the current format');
assert.deepStrictEqual(json(opened.cards), json(newCards()), 'a format 1 board has every card part under its new name');
assert.deepStrictEqual(
  json([opened.wires, opened.trayWires]),
  [[FULL, PLAIN], [TRAYED]],
  'and its wires as wires and the one in Unsorted as trayWires, each with every part it held',
);
assert.deepStrictEqual(
  keys(rec(opened), 'links', 'trayLinks'),
  [false, false],
  'and no board holds links or trayLinks once it is open',
);
assert.deepStrictEqual(
  json(opened.tray),
  json([card('tn', 'note', { title: 'Zqtray', body: 'Zqtraywords' }), card('tm', 'note', { body: 'Zqmate' })]),
  'with the cards in Unsorted upgraded too',
);

// a board of format 7 takes only this step: what the steps before it move is left as it is
const strayNote = () => card('n', 'note', { name: 'Zqstray', title: 'Zqkept', text: 'Zqstraytext', body: 'Zqbody' });
const fromSeven = open(
  board('b7', { v: 7, cards: [strayNote(), ...joined('td')], links: [FULL], tray: unsorted(), trayLinks: [TRAYED] }),
);
assert.deepStrictEqual(
  [fromSeven.v, json(fromSeven.wires), json(fromSeven.trayWires), keys(rec(fromSeven), 'links', 'trayLinks')],
  [BOARD_FORMAT, [FULL], [TRAYED], [false, false]],
  'a format 7 board has its wires and its Unsorted wires moved and opens as the current format',
);
assert.deepStrictEqual(
  json(byId(fromSeven, 'n')),
  json(strayNote()),
  'the steps before it do not run again: a note keeps its stray name and text',
);
const fromSix = open(
  board('b6', {
    v: 6,
    cards: [card('f', 'font', { text: 'Zqsample' }), ...joined('td', 'dc')],
    links: [PLAIN],
    tray: [],
    trayLinks: [],
  }),
);
assert.deepStrictEqual(
  [byId(fromSix, 'f').sample, json(fromSix.wires), json(fromSix.trayWires)],
  ['Zqsample', [PLAIN], []],
  'a format 6 board takes the step before too',
);

// the current format and a newer one are left as they are
const stray = board('b8', {
  v: BOARD_FORMAT,
  cards: joined('td', 'dc'),
  wires: [PLAIN],
  links: [FULL],
  tray: [],
  trayWires: [],
  trayLinks: [TRAYED],
});
assert.deepStrictEqual(
  json(parseBoard(stray)),
  stray,
  'a board of the current format is not touched, a stray links and all',
);
const later = board('b9', { v: BOARD_FORMAT + 1, links: [FULL], tray: [], trayLinks: [TRAYED] });
assert.deepStrictEqual(json(parseBoard(later)), later, 'a board of a later format is not upgraded, and keeps its v');
assert.deepStrictEqual(json(storedBoard(open(later))), later, 'and saves back in that format');

// a board that holds both takes the new name's and drops the old, as no row says the old one wins
const both = open(
  board('bb', {
    v: 7,
    cards: joined('td', 'dc'),
    links: [FULL],
    wires: [PLAIN],
    tray: [],
    trayLinks: [TRAYED],
    trayWires: [],
  }),
);
assert.deepStrictEqual(
  [json(both.wires), json(both.trayWires), keys(rec(both), 'links', 'trayLinks')],
  [[PLAIN], [], [false, false]],
  'a board with both keys keeps wires and trayWires as they are, and loses links and trayLinks',
);
const lists = open(board('bl', { cards: [], tray: [] }));
assert.deepStrictEqual(
  keys(rec(lists), 'wires', 'trayWires', 'links', 'trayLinks'),
  [false, false, false, false],
  'a board with no wires gains none, and no trayWires from nothing',
);

// reading it twice is reading it once
const old = board('b1', { cards: oldCards(), links: [FULL, PLAIN], tray: unsorted(), trayLinks: [TRAYED] });
assert.deepStrictEqual(upgradeBoard(upgradeBoard(old)), upgradeBoard(old), 'upgrading a format 1 board twice is once');
const seven = board('b7', { v: 7, links: [FULL], trayLinks: [TRAYED] });
assert.deepStrictEqual(upgradeBoard(upgradeBoard(seven)), upgradeBoard(seven), 'and so is a format 7 board');

// the rows are the board's own: a card that holds a part called links keeps it
const odd = open(
  board('bo', {
    cards: [card('x', 'note', { links: ['Zqkept'], trayLinks: ['Zqtoo'] }), ...joined('td', 'dc')],
    links: [PLAIN],
  }),
);
assert.deepStrictEqual(
  [byId(odd, 'x').links, byId(odd, 'x').trayLinks, json(odd.wires)],
  [['Zqkept'], ['Zqtoo'], [PLAIN]],
  'a card’s own links and trayLinks are not moved, only the board’s',
);

// it saves back as the current format, with its wires under their new names, and what it saved reads back and saves the same
const saved = json(storedBoard(opened));
assert.strictEqual(saved.v, BOARD_FORMAT, 'it saves back as the current format');
assert.deepStrictEqual(
  [saved.wires, saved.trayWires, keys(saved, 'links', 'trayLinks')],
  [[FULL, PLAIN], [TRAYED], [false, false]],
  'with its wires and the one in Unsorted under their new names',
);
assert.deepStrictEqual(json(storedBoard(open(saved))), saved, 'what it saved reads back and saves the same');

// a template and a copy hold cards and wires outside a board, and say their format the same way
const held = (v: number | undefined, own: Record<string, unknown>) => ({
  ...(v === undefined ? {} : { v }),
  cards: [card('n', 'note', { name: 'Zqtitle', text: 'Zqwords' }), card('td', 'todo', { text: 'Zqchecklist' })],
  ...own,
});
const ends = (raw: Record<string, unknown>) => {
  const { cards, wires } = readCopy(raw);
  return json([cards.map(c => rec(c).title ?? null), wires]);
};
assert.deepStrictEqual(
  ends(held(undefined, { links: [FULL] })),
  [['Zqtitle', 'Zqchecklist'], [FULL]],
  'a format 1 template or copy has its cards’ parts and its wires moved',
);
assert.deepStrictEqual(
  ends(held(7, { links: [FULL] })),
  [[null, null], [FULL]],
  'a format 7 one has its wires moved, and its cards’ parts left as they are',
);
assert.deepStrictEqual(
  ends(held(BOARD_FORMAT, { wires: [FULL] })),
  [[null, null], [FULL]],
  'one of the current format is read as it is',
);
assert.deepStrictEqual(
  ends(held(BOARD_FORMAT, { links: [FULL] }))[1],
  [],
  'and a stray links on it is not read: the current format has wires',
);
assert.deepStrictEqual(
  ends(held(BOARD_FORMAT + 1, { wires: [PLAIN], links: [FULL] }))[1],
  [PLAIN],
  'a later one is left as it is',
);
const once = held(undefined, { links: [FULL] });
assert.deepStrictEqual(
  ends(upgradeBoard(once)),
  ends(once),
  'and reading a template or a copy again reads what it did',
);
assert.deepStrictEqual(
  readCopy({ links: [{ id: 'x', a: 'n' }, 'junk', FULL], cards: 'not a list' }),
  { cards: [], wires: [FULL] },
  'a wire with no ends is left out, and cards that are not a list read as none',
);

// what a reply of Myra's did to wires, kept under its chat button in the board file, in the chat and in an earlier one
const reply = (set: unknown) => [
  {
    who: 'myra',
    text: 'Done',
    t: 1,
    acts: [
      { kind: 'changes', reply: 'r1', set },
      { kind: 'next', text: 'More' },
    ],
  },
  { who: 'me', text: 'Thanks', t: 2 },
];
const chatted = (v: number | undefined, set: unknown) =>
  open(
    board('bc', {
      ...(v === undefined ? {} : { v }),
      chat: reply(set),
      chats: [{ id: 'old', title: 'Earlier', t: 1, msgs: reply(set) }],
    }),
  );
const setOf = (b: ReturnType<typeof chatted>) =>
  json([rec(rec(b.chat?.[0]?.acts?.[0]).set), rec(rec(b.chats?.[0]?.msgs[0]?.acts?.[0]).set)]);
const NOW = { added: ['n1'], wires: { added: ['w1'], removed: ['w2'] } };
assert.deepStrictEqual(
  setOf(chatted(7, { added: ['n1'], links: { added: ['w1'], removed: ['w2'] } })),
  [NOW, NOW],
  'a format 7 chat keeps the wires a reply added and removed as wires, in the chat and in an earlier one',
);
assert.deepStrictEqual(
  setOf(chatted(undefined, { added: ['n1'], links: { added: ['w1'], removed: ['w2'] } })),
  [NOW, NOW],
  'and so does a format 1 one',
);
assert.deepStrictEqual(
  chatted(7, { added: ['n1'], links: { added: ['w1'] } }).chat?.[0]?.acts?.map(a => a.kind),
  ['changes', 'next'],
  'the other buttons of the message stay',
);
assert.deepStrictEqual(setOf(chatted(BOARD_FORMAT, NOW)), [NOW, NOW], 'a chat of the current format is read as it is');
assert.deepStrictEqual(
  setOf(chatted(BOARD_FORMAT, { added: ['n1'], links: { added: ['w1'] } })),
  [{ added: ['n1'] }, { added: ['n1'] }],
  'and a stray links in its change set is not read',
);
assert.deepStrictEqual(
  setOf(chatted(7, { links: { added: ['gone'] }, wires: { added: ['kept'] } })),
  [{ wires: { added: ['kept'] } }, { wires: { added: ['kept'] } }],
  'a change set that holds both keeps the wires and loses the links',
);

// a zip from before this step opens, its boards upgraded, and one made by this build holds the wires as they are
const r = readZip(
  zipOf(manifestFor(['b1', 'b7', 'b8']), {
    b1: board('b1', { cards: oldCards(), links: [FULL], tray: unsorted(), trayLinks: [TRAYED] }),
    b7: board('b7', { v: 7, cards: joined('td', 'dc'), links: [PLAIN], trayLinks: [] }),
    b8: board('b8', {
      v: BOARD_FORMAT,
      cards: joined('td', 'dc'),
      tray: joined('tn', 'tm'),
      wires: [PLAIN],
      trayWires: [TRAYED],
    }),
  }),
);
assert.ok(r.ok, 'a zip of boards is accepted');
const [zipOne, zipSeven, zipNow] = r.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [zipOne?.v, json(zipOne?.wires), json(zipOne?.trayWires), keys(zipOne ?? {}, 'links', 'trayLinks')],
  [BOARD_FORMAT, [FULL], [TRAYED], [false, false]],
  'a format 1 board in a zip has its wires and its Unsorted wires moved',
);
assert.deepStrictEqual(
  [zipSeven?.v, json(zipSeven?.wires), keys(zipSeven ?? {}, 'links')],
  [BOARD_FORMAT, [PLAIN], [false]],
  'and a format 7 one has its wires moved',
);
assert.deepStrictEqual(
  [json(zipNow?.wires), json(zipNow?.trayWires)],
  [[PLAIN], [TRAYED]],
  'and one of the current format is not touched',
);
const back = readZip(buildZip(manifestFor(['b1']), [json(storedBoard(opened))]));
assert.ok(back.ok, 'a zip made from the opened board is accepted');
const [inZip] = back.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [json(inZip?.wires), json(inZip?.trayWires), keys(inZip ?? {}, 'links', 'trayLinks')],
  [[FULL, PLAIN], [TRAYED], [false, false]],
  'a board exported keeps its wires and its Unsorted wires under their new names, and comes back with them',
);
assert.deepStrictEqual(
  KEPT.board.filter(k => /link|wire/i.test(k)),
  ['wires', 'trayWires'],
  'the zip keeps a board’s wires and its Unsorted wires, under their new names and no others',
);

console.log('BOARD FORMAT WIRES OK');
