// Format 5 to 6 stores a note's words as `body`, where they were `text`: one row for the note, as a doc's words already were
// its body. A board of format 1 takes this step after the others, one of format 5 takes only this one, one of the current
// format is left as it is, and a template and a copy are read the same way. No other kind of card has its words moved by
// this step: a big title, a shape and a text keep their `text`, and a font's sample and a recording's words are moved by the
// next one (tests/boardFormatParts.ts). What a card is called and whether an edit reads as reworded follow the new key, the
// builder is sent it as it is, and Myra's reply check reads `body`. No app runs here; tests/boardFormatBodyPage.ts opens one,
// and Myra's side is tests/boardFormatBodyMyra.ts.
import assert from 'node:assert';
import { BOARD_FORMAT, upgradeBoard, upgradeCard } from '../src/shared/boardFormat.ts';
import { cardName } from '../src/shared/cardTypes.ts';
import { mainWords } from '../src/shared/cardWords.ts';
import { summaryLines } from '../src/shared/changeSummary.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import { buildZip, readZip } from '../src/shared/fenmyrZip.ts';
import { type Card, parseBoard, readCards, storedBoard } from '../src/shared/model.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { brief, screensOf, wiresOf } from '../src/web/proto/brief.ts';
import { bigBoard, everyOfflineCard, replyBoard, richNotes, wireframeBoard } from './fixtures/boards.ts';
import { protoBuildCards } from './fixtures/protoBuild.ts';
import { board, byId, card, manifestFor, rec, typeAt, typeNow, zipOf } from './support/zipKit.ts';

const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const open = (raw: unknown) => {
  const b = parseBoard(raw);
  assert.ok(b, 'a board file opens');
  return b;
};
const trayOf = (b: Record<string, unknown>, id: string) =>
  (Array.isArray(b.tray) ? b.tray : []).map(rec).find(c => c.id === id) ?? {};
const keys = (c: Record<string, unknown>, ...names: string[]) => names.map(k => k in c);

assert.ok(BOARD_FORMAT >= 6, 'the format this build writes is after the note step');

// a note as a board of format 1 holds it: its title as name, its words as text, its pill as tagText
const RICH = 'Zq **bold** and a [link](https://example.com)\n- one\n  - two';
const oldNotes = () => [
  card('n', 'note', { name: 'Zqtitle', text: 'Zqwords', tagText: 'Zqpill' }),
  card('rich', 'note', { text: RICH, rich: true }),
  card('empty', 'note', { text: '' }),
  card('none', 'note', { name: 'Zqonly a title' }),
];
const opened = open(board('b1', { cards: oldNotes(), tray: [card('tn', 'note', { text: 'Zqtraywords' })] }));
assert.strictEqual(opened.v, BOARD_FORMAT, 'a format 1 board opens as the current format');
assert.deepStrictEqual(
  [byId(opened, 'n').title, byId(opened, 'n').body, byId(opened, 'n').label],
  ['Zqtitle', 'Zqwords', 'Zqpill'],
  'a note of format 1 with a name, text and a tagText ends with a title, a body and a label',
);
assert.deepStrictEqual(
  keys(byId(opened, 'n'), 'name', 'text', 'tagText'),
  [false, false, false],
  'and holds none of the old keys',
);
assert.deepStrictEqual(
  [byId(opened, 'rich').body, byId(opened, 'rich').rich, keys(byId(opened, 'rich'), 'text')],
  [RICH, true, [false]],
  'a rich note keeps its markup as it was, and stays rich',
);
assert.deepStrictEqual(
  [byId(opened, 'empty').body, keys(byId(opened, 'empty'), 'text')],
  ['', [false]],
  'a note with empty words keeps them empty, as body',
);
assert.deepStrictEqual(keys(byId(opened, 'none'), 'body'), [false], 'and one with no words is given none');
assert.deepStrictEqual(
  [trayOf(opened, 'tn').body, keys(trayOf(opened, 'tn'), 'text')],
  ['Zqtraywords', [false]],
  'a note in Unsorted has its words as body',
);

// a board of format 5 takes only this step: what the steps before it move is left as it is
const fromFive = open(
  board('b5', {
    v: 5,
    cards: [card('n', 'note', { name: 'Zqstray', title: 'Zqkept', text: 'Zqwords', label: 'Zqpill' })],
  }),
);
assert.deepStrictEqual(
  [fromFive.v, byId(fromFive, 'n').body, keys(byId(fromFive, 'n'), 'text')],
  [BOARD_FORMAT, 'Zqwords', [false]],
  'a format 5 board has its note’s words moved and opens as the current format',
);
assert.deepStrictEqual(
  [byId(fromFive, 'n').name, byId(fromFive, 'n').title, byId(fromFive, 'n').label],
  ['Zqstray', 'Zqkept', 'Zqpill'],
  'the steps before it do not run again: a stray name stays, and the title and label are as they were',
);

// every other kind of card keeps its text, in format 5 and in format 1, where it is not what a step moved: the font, the
// memo and the video are left out, as the step after this one moves theirs
const OTHERS = [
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
  'spotify',
  'ink',
  'frame',
  'section',
  'box',
  'text',
  'icon',
  'vnote',
  'path',
];
const asType = (type: string, more: Record<string, unknown>) =>
  card(`c-${type}`, type, {
    ...(type === 'swatch' ? { hex: '#fff' } : {}),
    ...(type === 'coll' ? { kids: [] } : {}),
    ...more,
  });
const held = open(board('b5', { v: 5, cards: OTHERS.map(type => asType(type, { text: `Zq ${type}` })) }));
assert.deepStrictEqual(
  OTHERS.map(type => rec(byId(held, `c-${type}`)).type),
  OTHERS.map(typeNow),
  'each kind of card opens as itself, so the step is tried on every one',
);
assert.deepStrictEqual(
  OTHERS.map(type => [byId(held, `c-${type}`).text, keys(byId(held, `c-${type}`), 'body')]),
  OTHERS.map(type => [`Zq ${type}`, [false]]),
  'a format 5 board gives no other kind of card a body, and takes no text from any',
);
const MADE_OF_TEXT = ['title', 'shape', 'text'];
const first = open(board('b1', { cards: MADE_OF_TEXT.map(type => asType(type, { text: `Zq ${type}` })) }));
assert.deepStrictEqual(
  MADE_OF_TEXT.map(type => [byId(first, `c-${type}`).text, keys(byId(first, `c-${type}`), 'body')]),
  MADE_OF_TEXT.map(type => [`Zq ${type}`, [false]]),
  'and a format 1 board keeps the text of a big title, a shape and a text',
);

// a card of a type this build does not know is kept whole, its text and all
const hologram = open(board('b2', { cards: [card('h', 'hologram', { text: 'Zqunseen' })] }));
assert.deepStrictEqual(
  [byId(hologram, 'h').type, rec(byId(hologram, 'h').original).text, 'body' in rec(byId(hologram, 'h').original)],
  ['unknown', 'Zqunseen', false],
  'a card of a type it does not know holds its text as it was',
);

// it saves back as the current format, with the words in body, and what it saved reads back and saves the same
const saved = json(storedBoard(opened));
assert.strictEqual(saved.v, BOARD_FORMAT, 'it saves back as the current format');
assert.deepStrictEqual(
  [byId(saved, 'n').body, byId(saved, 'rich').body, trayOf(saved, 'tn').body],
  ['Zqwords', RICH, 'Zqtraywords'],
  'with each note’s words in body',
);
assert.ok(!JSON.stringify(saved).includes('"text"'), 'and no text kept for a note');
assert.deepStrictEqual(json(storedBoard(open(saved))), saved, 'what it saved reads back and saves the same');
const old = board('b1', { cards: oldNotes() });
assert.deepStrictEqual(upgradeBoard(upgradeBoard(old)), upgradeBoard(old), 'upgrading twice is upgrading once');

// the current format, and a newer one, are left as they are
const now = board('b6', { v: BOARD_FORMAT, cards: [card('n', 'note', { text: 'stray', body: 'Zqnow' })] });
assert.deepStrictEqual(
  json(parseBoard(now)),
  now,
  'a board of the current format is not touched, a stray text and all',
);
const later = board('b7', { v: BOARD_FORMAT + 1, cards: [card('n', 'note', { text: 'later' })] });
assert.deepStrictEqual(json(parseBoard(later)), later, 'a board of a later format is not upgraded, and keeps its v');
assert.deepStrictEqual(json(storedBoard(open(later))), later, 'and saves back in that format');

// the step for the note is the only row: the same machinery moves another kind of card only when its row says so
assert.deepStrictEqual(
  [upgradeCard({ type: 'note', text: 'a' }, 5), upgradeCard({ type: 'title', text: 'a' }, 5)],
  [
    { type: 'note', body: 'a' },
    { type: 'bigTitle', text: 'a' },
  ],
  'a note’s words move, and a big title’s do not',
);

// a template and a copy hold cards outside a board, and say their format the same way
const heldCards = (format: number) => [
  card('n', 'note', { name: 'Zqname', text: 'Zqnote', rich: true }),
  card('bt', typeAt(format, 'title'), { text: 'Zqbig' }),
  card('f', 'shape', { text: 'Zqshape' }),
];
const ends = (format: number) =>
  readCards(heldCards(format), format)
    .map(c => rec(c))
    .map(c => [c.title, c.name, c.body, c.text]);
assert.deepStrictEqual(
  ends(5),
  [
    [undefined, 'Zqname', 'Zqnote', undefined],
    [undefined, undefined, undefined, 'Zqbig'],
    [undefined, undefined, undefined, 'Zqshape'],
  ],
  'a format 5 template or copy has its note’s words moved, and no other text',
);
assert.deepStrictEqual(
  ends(1),
  [
    ['Zqname', undefined, 'Zqnote', undefined],
    [undefined, undefined, undefined, 'Zqbig'],
    [undefined, undefined, undefined, 'Zqshape'],
  ],
  'and a format 1 one takes the steps before too: a note’s name is its title',
);
assert.deepStrictEqual(
  ends(BOARD_FORMAT),
  [
    [undefined, 'Zqname', undefined, 'Zqnote'],
    [undefined, undefined, undefined, 'Zqbig'],
    [undefined, undefined, undefined, 'Zqshape'],
  ],
  'one of the current format is left as it is',
);

// a zip from before this step opens, its boards upgraded, and one saved by this build holds the words as they are
const r = readZip(
  zipOf(manifestFor(['b1', 'b5', 'b6']), {
    b1: board('b1', { cards: [card('n', 'note', { text: 'Zqzip' }), card('bt', 'title', { text: 'Zqzipbig' })] }),
    b5: board('b5', { v: 5, cards: [card('n', 'note', { text: 'Zqzipfive' })] }),
    b6: now,
  }),
);
assert.ok(r.ok, 'a zip of boards is accepted');
const [zipOne, zipFive, zipNow] = r.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [zipOne?.v, byId(zipOne ?? {}, 'n').body, keys(byId(zipOne ?? {}, 'n'), 'text'), byId(zipOne ?? {}, 'bt').text],
  [BOARD_FORMAT, 'Zqzip', [false], 'Zqzipbig'],
  'a format 1 board in a zip has its note’s words moved, and a big title’s kept',
);
assert.deepStrictEqual(
  [zipFive?.v, byId(zipFive ?? {}, 'n').body, keys(byId(zipFive ?? {}, 'n'), 'text')],
  [BOARD_FORMAT, 'Zqzipfive', [false]],
  'and a format 5 one',
);
assert.deepStrictEqual(
  [byId(zipNow ?? {}, 'n').body, byId(zipNow ?? {}, 'n').text],
  ['Zqnow', 'stray'],
  'and one of the current format is not touched',
);
const back = readZip(buildZip(manifestFor(['b1']), [json(storedBoard(opened))]));
assert.ok(back.ok, 'a zip made from the opened board is accepted');
const [inZip] = back.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [
    byId(inZip ?? {}, 'n').body,
    byId(inZip ?? {}, 'rich').body,
    byId(inZip ?? {}, 'rich').rich,
    trayOf(inZip ?? {}, 'tn').body,
  ],
  ['Zqwords', RICH, true, 'Zqtraywords'],
  'a board exported keeps each note’s words as body, a rich note rich, and comes back with them',
);

// the boards the tests share are in format 1 on purpose, so `npm run visual` opens the same board in the base build, which
// may not read this format's body: no `v`, a note's words held as text so the upgrade is drawn there, and no note holding a
// body
const shared = [everyOfflineCard(), bigBoard(20, 2), richNotes(), replyBoard(), wireframeBoard()];
const notesOf = (b: (typeof shared)[number]) =>
  [...b.cards, ...(Array.isArray(b.tray) ? b.tray : [])].map(rec).filter(c => c.type === 'note');
assert.deepStrictEqual(
  shared.flatMap(b => [
    ...('v' in b ? [`${b.id} has a v`] : []),
    ...notesOf(b)
      .filter(c => 'body' in c)
      .map(c => `${b.id}: ${c.id} holds a body`),
  ]),
  [],
  'the shared fixture boards are in format 1, with no note holding a body',
);
assert.deepStrictEqual(
  [everyOfflineCard(), richNotes(), replyBoard()].map(b => notesOf(b).some(c => typeof c.text === 'string' && c.text)),
  [true, true, true],
  'and each of the ones with notes holds a note’s words as text, so visual opens them through the step',
);
assert.deepStrictEqual(
  protoBuildCards.filter(c => c.type === 'note').map(c => [c.id, c.type === 'note' && !!c.body && !('text' in c)]),
  [
    ['c1', true],
    ['c2', true],
    ['c3', true],
  ],
  'and the notes the visual check of a prototype’s build seeds hold their words as body and no text, since a save stamps this format on them',
);

// what a card is called by its words: a note by its title, else its body, and never a stray text; a card made of text by it
const called = (type: string, more: Record<string, unknown> = {}) => cardName({ type, ...more });
assert.deepStrictEqual(
  [
    called('note', { title: 'Zqtitle', body: 'Zqbody' }),
    called('note', { body: 'Zqbody\nsecond line' }),
    called('note', { text: 'Zqstray' }),
    called('note'),
    called('bigTitle', { text: 'Zqbig', body: 'Zqstray' }),
    called('voiceMemo', { transcript: 'Zqtranscript' }),
    called('font', { sample: 'Zqsample' }),
  ],
  ['Zqtitle', 'Zqbody', 'Note', 'Note', 'Zqbig', 'Zqtranscript', 'Zqsample'],
  'a note is called by its title, then the first line of its body, and a card made of text by its text as before',
);
const typed = (type: string, more: Record<string, unknown> = {}): Card => {
  const [made] = readCards([card('x', type, more)], BOARD_FORMAT);
  assert.strictEqual(made?.type, type, `a ${type} card reads as one`);
  return made;
};
assert.deepStrictEqual(
  [
    mainWords(typed('note', { body: 'Zqbody', text: 'Zqstray' })),
    mainWords(typed('note', { text: 'Zqstray' })),
    mainWords(typed('bigTitle', { text: 'Zqbig', body: 'Zqstray' })),
    mainWords(typed('voiceMemo', { transcript: 'Zqtranscript' })),
    mainWords(typed('doc', { title: 'Zqdoc', body: 'Zqdocbody' })),
  ],
  ['Zqbody', undefined, 'Zqbig', 'Zqtranscript', undefined],
  'a card’s main words are a note’s body, or the text of a card made of it; a doc’s body is not read as text',
);

// an edit of only a note's body reads as reworded, where one of only its pill reads as changed
const lines = (before: Card, after: Card) => {
  const change = recordOf(
    listsOf({ cards: [before], tray: [], wires: [], trayWires: [] }),
    listsOf({ cards: [after], tray: [], wires: [], trayWires: [] }),
  );
  return summaryLines(change, changeSet(change, { named: new Set(['x']), skipped: [] }));
};
assert.deepStrictEqual(
  lines(typed('note', { body: 'Zq before' }), typed('note', { body: 'Zq after' })),
  ['✎ 1 note reworded'],
  'a note with only its body changed reads as reworded',
);
assert.deepStrictEqual(
  lines(typed('note', { label: 'Zq before' }), typed('note', { label: 'Zq after' })),
  ['✎ 1 note changed'],
  'where one with only its pill changed reads as changed',
);

// the builder is sent a card's stored keys as they are, so it reads a note's words as body, with no word for it to map
const sent = readCards(
  [
    card('n', 'note', { title: 'Zqnote', body: 'Zqwords', label: 'Zqpill' }),
    card('o', 'note', { text: 'Zqolder' }),
    card('bt', 'bigTitle', { text: 'Zqbig' }),
  ],
  BOARD_FORMAT,
);
const briefs = sent.map(c => rec(brief(c, screensOf(sent), wiresOf(sent, []))));
assert.deepStrictEqual(
  briefs.map(b => [b.body, b.text]),
  [
    ['Zqwords', undefined],
    [undefined, 'Zqolder'],
    [undefined, 'Zqbig'],
  ],
  'the builder reads a note’s words as body, and a big title’s as text',
);
const [upgraded] = readCards([card('o', 'note', { text: 'Zqolder' })], 1);
assert.ok(upgraded, 'a note of format 1 is read');
assert.strictEqual(
  rec(brief(upgraded, screensOf([upgraded]), wiresOf([upgraded], []))).body,
  'Zqolder',
  'including a note read from a board of format 1',
);

// Myra's reply check reads body as words on an add and an edit, and only as words; text is still the words of a big title
assert.deepStrictEqual(
  [
    parseReply({ add: [{ type: 'note', body: 'Zq' }] }).add?.[0]?.body,
    parseReply({ edit: [{ id: 'n', body: 'Zq' }] }).edit?.[0]?.body,
    parseReply({ edit: [{ id: 'n', body: '' }] }).edit?.[0]?.body,
    parseReply({ add: [{ type: 'note', body: 7 }] }).add?.[0]?.body,
    parseReply({ edit: [{ id: 'n', body: ['a'] }] }).edit?.[0]?.body,
    parseReply({ add: [{ type: 'bigTitle', text: 'Zq' }] }).add?.[0]?.text,
    parseReply({ titles: [{ text: 'Zq' }] }).titles?.[0]?.text,
  ],
  ['Zq', 'Zq', '', undefined, undefined, 'Zq', 'Zq'],
  'her reply check reads body as words, and drops one that is not, and still reads a big title’s text',
);

console.log('BOARD FORMAT BODY OK');
