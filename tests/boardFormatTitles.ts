// Format 2 to 3 stores the title of a note, a checklist, a doc and a canvas as `title`: a note's was `name`, the others'
// was `text`. A board of format 1 takes this step after the first, a board of format 2 takes only this one, and one of
// format 3 is left as it is. A template and a copy are read the same way. What a card is called, and whether an edit
// reads as reworded, follow the new key, and Myra's reply check reads `title`. No app runs here;
// tests/boardFormatTitlesPage.ts opens one.
import assert from 'node:assert';
import { BOARD_FORMAT, upgradeBoard } from '../src/shared/boardFormat.ts';
import { cardName, hasPart, hasTitle, titleOf, typesWithPart } from '../src/shared/cardTypes.ts';
import { summaryLines } from '../src/shared/changeSummary.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import { readZip } from '../src/shared/fenmyrZip.ts';
import { type Card, parseBoard, readCards } from '../src/shared/model.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { storedBoard } from '../src/shared/stored.ts';
import { board, byId, card, manifestFor, rec, typeAt, zipOf } from './support/zipKit.ts';

const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const open = (raw: unknown) => {
  const b = parseBoard(raw);
  assert.ok(b, 'a board file opens');
  return b;
};
const trayOf = (b: Record<string, unknown>, id: string) =>
  (Array.isArray(b.tray) ? b.tray : []).map(rec).find(c => c.id === id) ?? {};
const keys = (c: Record<string, unknown>, ...names: string[]) => names.map(k => k in c);

// the number itself is pinned in tests/boardFormatNames.ts, the test of the newest step
assert.ok(BOARD_FORMAT >= 3, 'the format this build writes is after the second step');

// every card whose title moves, and the ones that look like it and stay as they are
const cards = () => [
  card('n', 'note', { name: 'Zqnote', text: 'Zqnotebody' }),
  card('both', 'note', { name: 'Zqold', title: 'Zqnew', text: 'Zqbothbody' }),
  card('bare', 'note', { text: 'Zqbare' }),
  card('t', 'todo', { text: 'Zqlist', items: [{ t: 'Zqitem' }] }),
  card('d', 'doc', { text: 'Zqdoc', body: 'Zqdocbody', doc: { type: 'doc' } }),
  card('rules', 'doc', { text: 'Zqrules', role: 'rules', ignoreRepo: true }),
  card('c', 'canvas', { text: 'Zqcanvas', board: 'child' }),
  card('big', 'title', { text: 'Zqbig' }),
  card('s', 'shape', { text: 'Zqshape' }),
  card('f', 'font', { font: 'Figtree', text: 'Zqsample' }),
  card('au', 'audio', { title: 'Zqmemo', text: 'Zqtranscript' }),
  card('lk', 'link', { title: 'Zqlink', desc: 'Zqdesc' }),
  card('fr', 'frame', { name: 'Zqscreen' }),
];
const old = board('b1', { cards: cards(), tray: [card('tn', 'note', { name: 'Zqtray', text: 'Zqtraybody' })] });

const opened = open(old);
assert.strictEqual(opened.v, BOARD_FORMAT, 'a format 1 board opens as the current format');
for (const [id, title] of [
  ['n', 'Zqnote'],
  ['t', 'Zqlist'],
  ['d', 'Zqdoc'],
  ['rules', 'Zqrules'],
  ['c', 'Zqcanvas'],
] as const)
  assert.strictEqual(byId(opened, id).title, title, `${id} opens with its title`);
assert.strictEqual(trayOf(opened, 'tn').title, 'Zqtray', 'and a note in the tray');
assert.deepStrictEqual(keys(byId(opened, 'n'), 'name'), [false], 'a note has no name any more');
assert.deepStrictEqual(
  [byId(opened, 'n').body, byId(opened, 'both').body, byId(opened, 'bare').body],
  ['Zqnotebody', 'Zqbothbody', 'Zqbare'],
  'and it keeps its words, as body',
);
assert.deepStrictEqual(
  [keys(byId(opened, 't'), 'text'), keys(byId(opened, 'd'), 'text'), keys(byId(opened, 'c'), 'text')],
  [[false], [false], [false]],
  'a checklist, a doc and a canvas have no text any more',
);
assert.deepStrictEqual(
  [byId(opened, 't').items, byId(opened, 'd').body, byId(opened, 'c').board],
  [[{ t: 'Zqitem' }], 'Zqdocbody', 'child'],
  'a checklist keeps its items, a doc its body and a canvas its board',
);
assert.deepStrictEqual(
  [byId(opened, 'rules').role, byId(opened, 'rules').ignoreRepo],
  ['rules', true],
  'a board’s rules doc keeps its role and its switch, with its title moved',
);
assert.deepStrictEqual(
  [byId(opened, 'both').title, keys(byId(opened, 'both'), 'name')],
  ['Zqnew', [false]],
  'a note that has both keeps title, and the name goes',
);
assert.deepStrictEqual(keys(byId(opened, 'bare'), 'title'), [false], 'a note with no name is not given a title');
for (const [id, field, value] of [
  ['big', 'text', 'Zqbig'],
  ['s', 'text', 'Zqshape'],
  ['f', 'sample', 'Zqsample'],
  ['au', 'transcript', 'Zqtranscript'],
  ['au', 'title', 'Zqmemo'],
  ['lk', 'title', 'Zqlink'],
  ['fr', 'name', 'Zqscreen'],
] as const)
  assert.strictEqual(byId(opened, id)[field], value, `${id} has its ${field}`);
assert.strictEqual(
  byId(opened, 'lk').description,
  'Zqdesc',
  'and a link takes the first step too: desc is description',
);

const saved = json(storedBoard(opened));
assert.strictEqual(saved.v, BOARD_FORMAT, 'it saves back as the current format');
assert.deepStrictEqual(
  [byId(saved, 'n').title, byId(saved, 't').title, byId(saved, 'd').title, byId(saved, 'c').title],
  ['Zqnote', 'Zqlist', 'Zqdoc', 'Zqcanvas'],
  'with each title in title',
);
assert.deepStrictEqual(json(storedBoard(open(saved))), saved, 'what it saved reads back and saves the same');
assert.deepStrictEqual(upgradeBoard(upgradeBoard(old)), upgradeBoard(old), 'upgrading twice is upgrading once');

// a board saved in format 2 takes only this step: the first one has run already, so a link's desc is left as it is
const two = board('b2', {
  v: 2,
  cards: [
    card('n', 'note', { name: 'Zqtwo', text: 'words' }),
    card('t', 'todo', { text: 'Zqtwolist' }),
    card('lk', 'link', { title: 'T', description: 'Zqdone', desc: 'Zqstray' }),
  ],
  tray: [card('tt', 'todo', { text: 'Zqtwotray' })],
});
const fromTwo = open(two);
assert.deepStrictEqual(
  [fromTwo.v, byId(fromTwo, 'n').title, byId(fromTwo, 't').title, trayOf(fromTwo, 'tt').title],
  [BOARD_FORMAT, 'Zqtwo', 'Zqtwolist', 'Zqtwotray'],
  'a format 2 board has its titles moved, and opens as the current format',
);
assert.deepStrictEqual(
  [byId(fromTwo, 'lk').description, byId(fromTwo, 'lk').desc],
  ['Zqdone', 'Zqstray'],
  'its link is not touched: the description stays, and so does a stray desc',
);

// the current format, and a newer one, are left as they are
const three = board('b3', {
  v: BOARD_FORMAT,
  cards: [card('n', 'note', { name: 'stray', text: 'words' }), card('t', 'checklist', { text: 'stray' })],
});
assert.deepStrictEqual(
  json(parseBoard(three)),
  three,
  'a board of the current format is not touched, a stray name and text and all',
);
const later = board('b-later', {
  v: BOARD_FORMAT + 1,
  cards: [card('n', 'note', { name: 'later' }), card('d', 'doc', { text: 'later' })],
});
assert.deepStrictEqual(json(parseBoard(later)), later, 'a board of a later format is not upgraded, and keeps its v');
assert.deepStrictEqual(json(storedBoard(open(later))), later, 'and saves back in that format');

// a template and a copy hold cards outside a board, and say their format the same way
const held = (format: number) => [
  card('n', 'note', { name: 'Zqn' }),
  card('t', typeAt(format, 'todo'), { text: 'Zqt' }),
  card('lk', 'link', { desc: 'Zqd' }),
];
const heldAs = (format: number) => readCards(held(format), format).map(c => rec(c));
assert.deepStrictEqual(
  heldAs(2).map(c => [c.title, c.description, c.desc]),
  [
    ['Zqn', undefined, undefined],
    ['Zqt', undefined, undefined],
    [undefined, undefined, 'Zqd'],
  ],
  'a format 2 template or copy has its titles moved and its link left as it was',
);
assert.deepStrictEqual(
  heldAs(1).map(c => [c.title, c.description, c.desc]),
  [
    ['Zqn', undefined, undefined],
    ['Zqt', undefined, undefined],
    [undefined, 'Zqd', undefined],
  ],
  'a format 1 one takes both steps',
);
assert.deepStrictEqual(
  heldAs(BOARD_FORMAT).map(c => [c.name, c.text]),
  [
    ['Zqn', undefined],
    [undefined, 'Zqt'],
    [undefined, undefined],
  ],
  'one of the current format is left as it is',
);

// a zip from before this step opens, its boards upgraded
const r = readZip(zipOf(manifestFor(['b2', 'b3']), { b2: two, b3: three }));
assert.ok(r.ok, 'a zip of boards is accepted');
const [zipTwo, zipThree] = r.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [zipTwo?.v, byId(zipTwo ?? {}, 'n').title, 'name' in byId(zipTwo ?? {}, 'n')],
  [BOARD_FORMAT, 'Zqtwo', false],
  'a format 2 board in a zip has its titles moved',
);
assert.strictEqual(byId(zipThree ?? {}, 'n').name, 'stray', 'and one of the current format is not touched');

// the types that have a title are the ones that carry one: no other card is given or read for one
const TITLED = ['note', 'checklist', 'link', 'doc', 'canvas', 'voiceMemo', 'video', 'spotify', 'vaultNote'];
assert.deepStrictEqual(typesWithPart('title'), TITLED, 'the card-type table says which types have a title');
const typed = (type: string, more: Record<string, unknown> = {}): Card => {
  const [made] = readCards([card('x', type, more)], BOARD_FORMAT);
  assert.strictEqual(made?.type, type, `a ${type} card reads as one`);
  return made;
};
assert.deepStrictEqual(
  TITLED.map(type => [hasTitle(typed(type)), titleOf(typed(type, { title: 'Zq' }))]),
  TITLED.map(() => [true, 'Zq']),
  'a card of each is known to have a title, and reads it',
);
assert.deepStrictEqual(
  ['bigTitle', 'image', 'colour', 'collection', 'shape', 'screen', 'section', 'icon', 'font'].map(type => [
    hasPart(type, 'title'),
    titleOf(typed(type, { title: 'Zq' })),
  ]),
  ['bigTitle', 'image', 'colour', 'collection', 'shape', 'screen', 'section', 'icon', 'font'].map(() => [
    false,
    undefined,
  ]),
  'and no other card has one, whatever it says',
);

const called = (type: string, more: Record<string, unknown> = {}) => cardName({ type, ...more });

// what a card is called is its title first: a note's body is its name only when it has no title, and a stray name on a
// type that has a title is not read
assert.deepStrictEqual(
  TITLED.map(type => called(type, { title: 'Zqtitle', name: 'Zqstray', text: 'Zqwords' })),
  TITLED.map(() => 'Zqtitle'),
  'every type with a title is called it',
);
assert.deepStrictEqual(
  [
    called('note', { body: 'Zqwords\nsecond line' }),
    called('checklist', { title: '' }),
    called('doc'),
    called('bigTitle', { text: 'Zqbig' }),
    called('screen', { name: 'Zqscreen' }),
    called('collection', { name: 'Zqlayer', text: 'Zqheader' }),
  ],
  ['Zqwords', 'Checklist', 'Doc', 'Zqbig', 'Zqscreen', 'Zqlayer'],
  'a card without one is called its words, a screen or collection its name, else its kind',
);

// an edit that changes only a title reads as reworded, for a checklist, a doc and a canvas as for a note
for (const [type, label] of [
  ['note', 'note'],
  ['checklist', 'checklist'],
  ['doc', 'doc'],
  ['canvas', 'canvas'],
] as const) {
  const [before, after] = ['Zq before', 'Zq after'].map(title =>
    listsOf({ cards: [typed(type, { id: 'x', title })], tray: [], wires: [], trayWires: [] }),
  );
  const change = before && after && recordOf(before, after);
  assert.deepStrictEqual(
    change && summaryLines(change, changeSet(change, { named: new Set(['x']), skipped: [] })),
    [`✎ 1 ${label} reworded`],
    `a ${label} with only its title changed reads as reworded`,
  );
}

// Myra's reply check reads title as words, on an add and on an edit, and only as words
assert.deepStrictEqual(
  [
    parseReply({ add: [{ type: 'note', title: 'Zq', body: 'body' }] }).add?.[0]?.title,
    parseReply({ edit: [{ id: 'n', title: 'Zq' }] }).edit?.[0]?.title,
    parseReply({ add: [{ type: 'note', title: 7 }] }).add?.[0]?.title,
    parseReply({ edit: [{ id: 'n', title: ['a'] }] }).edit?.[0]?.title,
  ],
  ['Zq', 'Zq', undefined, undefined],
  'her reply check reads title as words, and drops one that is not',
);

console.log('BOARD FORMAT TITLES OK');
