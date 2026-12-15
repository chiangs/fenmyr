// Format 4 to 5 stores the label a person writes on top of a card as `label`, where it was `tagText`: one row for every
// kind of card, so every type that offers the pill moves it, and a card of a type that does not offer one is moved the same
// as it is drawn the same. A colour's own label became its name in the step before, so a colour of format 1 to 3 that has a
// pill ends with both. A board of format 1 takes the step after the others, one of format 4 takes only this one, one of the
// current format is left as it is, and a template and a copy are read the same way. No app runs here;
// tests/boardFormatLabelPage.ts opens one, and Myra's side is tests/boardFormatLabelMyra.ts.
import assert from 'node:assert';
import { BOARD_FORMAT, upgradeBoard, upgradeCard } from '../src/shared/boardFormat.ts';
import { typesWith } from '../src/shared/cardTypes.ts';
import { summaryLines } from '../src/shared/changeSummary.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import { buildZip, readZip } from '../src/shared/fenmyrZip.ts';
import { type Card, parseBoard, readCards } from '../src/shared/model.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { storedBoard } from '../src/shared/stored.ts';
import { brief, screensOf, wiresOf } from '../src/web/proto/brief.ts';
import { bigBoard, everyOfflineCard, replyBoard, richNotes, wireframeBoard } from './fixtures/boards.ts';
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

// the number itself is pinned in tests/boardFormatBody.ts, the test of the newest step
assert.ok(BOARD_FORMAT >= 5, 'the format this build writes is after the label step');

// every kind of card, so a type the table gains is moved too: the row is for all of them, and none is skipped
const TYPES = [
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
const asType = (type: string, more: Record<string, unknown>) =>
  card(`c-${type}`, type, {
    ...(type === 'swatch' ? { hex: '#fff' } : {}),
    ...(type === 'coll' ? { kids: [] } : {}),
    ...more,
  });
const pilled = (format: number, key = 'tagText') => ({
  v: format,
  cards: TYPES.map(type => asType(type, { [key]: `Zq ${type}` })),
});
const opened = open(board('b1', { cards: TYPES.map(type => asType(type, { tagText: `Zq ${type}` })) }));
assert.deepStrictEqual(
  TYPES.map(type => rec(byId(opened, `c-${type}`)).type),
  TYPES.map(typeNow),
  'each kind of card opens as itself, so the row is tried on every one',
);
assert.deepStrictEqual(
  TYPES.map(type => [byId(opened, `c-${type}`).label, 'tagText' in byId(opened, `c-${type}`)]),
  TYPES.map(type => [`Zq ${type}`, false]),
  'a format 1 board opens with each card’s pill as label, whatever its type, and none as tagText',
);
assert.deepStrictEqual(
  typesWith('noLabel').filter(type => !TYPES.map(typeNow).includes(type)),
  [],
  'the types the bar offers no label for are among them: a picture’s caption is its pill, and a stray one is moved too',
);
for (const format of [2, 3, 4]) {
  const b = open(board(`f${format}`, pilled(format)));
  assert.deepStrictEqual(
    TYPES.map(type => [byId(b, `c-${type}`).label, 'tagText' in byId(b, `c-${type}`)]),
    TYPES.map(type => [`Zq ${type}`, false]),
    `and a format ${format} board does too`,
  );
}

// a card of a type this build does not know is kept whole, and its pill moves with the rest of the board's
const hologram = open(board('b2', { cards: [{ ...card('h', 'hologram', { tagText: 'Zqunseen' }) }] }));
assert.deepStrictEqual(
  [byId(hologram, 'h').type, rec(byId(hologram, 'h').original).label, 'tagText' in rec(byId(hologram, 'h').original)],
  ['unknown', 'Zqunseen', false],
  'a card of a type it does not know holds the label as label too, so it saves back in the board’s format',
);

// the tray is moved, and so are the board's other parts left alone
const withTray = open(
  board('b3', {
    cards: [card('n', 'note', { name: 'Zqnote', text: 'Zqwords', tagText: 'Zqpill' })],
    tray: [card('tn', 'note', { tagText: 'Zqtraypill' }), card('ti', 'image', { tagText: 'Zqtraycaption' })],
    links: [{ id: 'w', a: 'n', b: 'tn', label: 'Zqwire' }],
  }),
);
assert.deepStrictEqual(
  [trayOf(withTray, 'tn').label, trayOf(withTray, 'ti').label, keys(trayOf(withTray, 'tn'), 'tagText')],
  ['Zqtraypill', 'Zqtraycaption', [false]],
  'a card in Unsorted has its pill as label',
);
assert.deepStrictEqual(
  [byId(withTray, 'n').title, byId(withTray, 'n').body, byId(withTray, 'n').label],
  ['Zqnote', 'Zqwords', 'Zqpill'],
  'a format 1 board takes the earlier steps too, and the pill and the title end up where they belong',
);
assert.deepStrictEqual(
  rec(Array.isArray(withTray.wires) ? withTray.wires[0] : {}).label,
  'Zqwire',
  'the words on a wire are its label already, and stay as they are',
);

// a colour's label was its name until the step before: a colour of format 1 with both ends up with each in its place
const colours = (format: number | undefined, more: Record<string, unknown>) =>
  rec(
    byId(
      open(
        board('c', {
          ...(format === undefined ? {} : { v: format }),
          cards: [card('sw', typeAt(format ?? 1, 'swatch'), { hex: '#fff', ...more })],
        }),
      ),
      'sw',
    ),
  );
for (const format of [undefined, 2, 3]) {
  const both = colours(format, { label: 'Zqcolour', tagText: 'Zqpill' });
  assert.deepStrictEqual(
    [both.name, both.label, keys(both, 'tagText')],
    ['Zqcolour', 'Zqpill', [false]],
    `a colour of format ${format ?? 1} with a label and a pill ends with its name as name and its pill as label`,
  );
}
assert.deepStrictEqual(
  [colours(undefined, { label: 'Zqcolour' }).name, keys(colours(undefined, { label: 'Zqcolour' }), 'label')],
  ['Zqcolour', [false]],
  'one with only a label is named by it and has no pill',
);
assert.deepStrictEqual(
  [colours(undefined, { tagText: 'Zqpill' }).label, keys(colours(undefined, { tagText: 'Zqpill' }), 'name')],
  ['Zqpill', [false]],
  'and one with only a pill keeps it as a pill, and is given no name',
);
const four = colours(4, { name: 'Zqcolour', tagText: 'Zqpill' });
assert.deepStrictEqual(
  [four.name, four.label, keys(four, 'tagText')],
  ['Zqcolour', 'Zqpill', [false]],
  'a format 4 colour keeps its name and moves its pill',
);

const saved = json(storedBoard(opened));
assert.strictEqual(saved.v, BOARD_FORMAT, 'it saves back as the current format');
assert.deepStrictEqual(
  TYPES.map(type => byId(saved, `c-${type}`).label),
  TYPES.map(type => `Zq ${type}`),
  'with each pill in label',
);
assert.deepStrictEqual(json(storedBoard(open(saved))), saved, 'what it saved reads back and saves the same');
const old = board('b1', { cards: TYPES.map(type => asType(type, { tagText: `Zq ${type}` })) });
assert.deepStrictEqual(upgradeBoard(upgradeBoard(old)), upgradeBoard(old), 'upgrading twice is upgrading once');

// a board of format 4 takes only this step: what the earlier steps move is left as it is
const fromFour = open(
  board('b4', {
    v: 4,
    cards: [
      card('n', 'note', { name: 'Zqstray', title: 'Zqkept', tagText: 'Zqpill' }),
      card('co', 'coll', { text: 'Zqstraytext', name: 'Zqkeptname', kids: [] }),
    ],
  }),
);
assert.deepStrictEqual(
  [fromFour.v, byId(fromFour, 'n').label, byId(fromFour, 'n').name, byId(fromFour, 'n').title],
  [BOARD_FORMAT, 'Zqpill', 'Zqstray', 'Zqkept'],
  'a format 4 board has its pill moved and opens as the current format',
);
assert.deepStrictEqual(
  [byId(fromFour, 'co').text, byId(fromFour, 'co').name],
  ['Zqstraytext', 'Zqkeptname'],
  'the steps before it do not run again: a collection keeps a stray text',
);

// the current format, and a newer one, are left as they are
const five = board('b5', { v: BOARD_FORMAT, cards: [card('n', 'note', { tagText: 'stray', label: 'Zqnow' })] });
assert.deepStrictEqual(
  json(parseBoard(five)),
  five,
  'a board of the current format is not touched, a stray tagText and all',
);
const later = board('b6', { v: BOARD_FORMAT + 1, cards: [card('n', 'note', { tagText: 'later' })] });
assert.deepStrictEqual(json(parseBoard(later)), later, 'a board of a later format is not upgraded, and keeps its v');
assert.deepStrictEqual(json(storedBoard(open(later))), later, 'and saves back in that format');

// the machinery for a row of every type, with a step of its own
const steps = [{ cards: [{ type: '*', from: 'a', to: 'b' }], board: [] }] as const;
assert.deepStrictEqual(
  [upgradeCard({ type: 'note', a: 1 }, 1, steps), upgradeCard({ type: 'anything at all', a: 2 }, 1, steps)],
  [
    { type: 'note', b: 1 },
    { type: 'anything at all', b: 2 },
  ],
  'a row for every type moves the part on a card of any type',
);

// a template and a copy hold cards outside a board, and say their format the same way
const held = (format: number, colour: Record<string, unknown>) => [
  card('n', 'note', { tagText: 'Zqnote' }),
  card('i', 'image', { tagText: 'Zqcaption' }),
  card('sw', typeAt(format, 'swatch'), { hex: '#fff', tagText: 'Zqpill', ...colour }),
];
const ends = (format: number, colour: Record<string, unknown>) =>
  readCards(held(format, colour), format)
    .map(c => rec(c))
    .map(c => [c.name, c.label, c.tagText]);
assert.deepStrictEqual(
  ends(4, { name: 'Zqcolour' }),
  [
    [undefined, 'Zqnote', undefined],
    [undefined, 'Zqcaption', undefined],
    ['Zqcolour', 'Zqpill', undefined],
  ],
  'a format 4 template or copy has its pills moved',
);
assert.deepStrictEqual(
  ends(1, { label: 'Zqcolour' }),
  [
    [undefined, 'Zqnote', undefined],
    [undefined, 'Zqcaption', undefined],
    ['Zqcolour', 'Zqpill', undefined],
  ],
  'and a format 1 one takes the steps before too: a colour is named by its label, and keeps its pill',
);
assert.deepStrictEqual(
  ends(BOARD_FORMAT, { label: 'Zqcolour' }),
  [
    [undefined, undefined, 'Zqnote'],
    [undefined, undefined, 'Zqcaption'],
    [undefined, 'Zqcolour', 'Zqpill'],
  ],
  'one of the current format is left as it is',
);

// a zip from before this step opens, its boards upgraded, and one saved by this build holds the pills as they are
const r = readZip(
  zipOf(manifestFor(['b1', 'b4', 'b5']), {
    b1: board('b1', {
      cards: [card('n', 'note', { tagText: 'Zqzip' }), card('i', 'image', { tagText: 'Zqzipcaption' })],
    }),
    b4: board('b4', { v: 4, cards: [card('n', 'note', { tagText: 'Zqzipfour' })] }),
    b5: five,
  }),
);
assert.ok(r.ok, 'a zip of boards is accepted');
const [zipOne, zipFour, zipFive] = r.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [zipOne?.v, byId(zipOne ?? {}, 'n').label, byId(zipOne ?? {}, 'i').label, keys(byId(zipOne ?? {}, 'n'), 'tagText')],
  [BOARD_FORMAT, 'Zqzip', 'Zqzipcaption', [false]],
  'a format 1 board in a zip has its pills moved',
);
assert.deepStrictEqual(
  [zipFour?.v, byId(zipFour ?? {}, 'n').label, keys(byId(zipFour ?? {}, 'n'), 'tagText')],
  [BOARD_FORMAT, 'Zqzipfour', [false]],
  'and a format 4 one',
);
assert.deepStrictEqual(
  [byId(zipFive ?? {}, 'n').label, byId(zipFive ?? {}, 'n').tagText],
  ['Zqnow', 'stray'],
  'and one of the current format is not touched',
);
const back = readZip(buildZip(manifestFor(['b1']), [json(storedBoard(opened))]));
assert.ok(back.ok, 'a zip made from the opened board is accepted');
const [inZip] = back.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  TYPES.map(type => byId(inZip ?? {}, `c-${type}`).label),
  TYPES.map(type => `Zq ${type}`),
  'a board exported keeps its pills, and comes back with them',
);

// the boards the tests share are in format 1 on purpose, so `npm run visual` opens the same board in the base build, which
// may not read this format's label: no `v`, a pill held as tagText on some card so the upgrade is drawn there, and no card
// but a colour holding anything under label
const shared = [everyOfflineCard(), bigBoard(20, 2), richNotes(), replyBoard(), wireframeBoard()];
const cardsOf = (b: (typeof shared)[number]) => [...b.cards, ...(Array.isArray(b.tray) ? b.tray : [])].map(rec);
assert.deepStrictEqual(
  shared.flatMap(b => [
    ...('v' in b ? [`${b.id} has a v`] : []),
    ...cardsOf(b)
      .filter(c => c.type !== 'swatch' && 'label' in c)
      .map(c => `${b.id}: ${c.id} (${c.type}) holds a label`),
  ]),
  [],
  'the shared fixture boards are in format 1, with no pill under label',
);
assert.deepStrictEqual(
  cardsOf(richNotes())
    .filter(c => 'tagText' in c)
    .map(c => c.id),
  ['rn-bold'],
  'and a rich note holds a pill as tagText, so visual opens it through the step',
);

// the builder is sent a card's stored keys as they are, so it reads a pill as label, apart from the label on a wire, which
// is listed under the card the wire starts from
const sent = readCards(
  [
    card('n', 'note', { title: 'Zqnote', label: 'Zqpill' }),
    card('i', 'image', { label: 'Zqcaption' }),
    card('t', 'note', { text: 'Zqwords' }),
  ],
  BOARD_FORMAT,
);
const wires = wiresOf(sent, [{ id: 'w', a: 'n', b: 't', label: 'Zqwire' }]);
const briefs = sent.map(c => rec(brief(c, screensOf(sent), wires)));
assert.deepStrictEqual(
  briefs.map(b => [b.label, 'tagText' in b]),
  [
    ['Zqpill', false],
    ['Zqcaption', false],
    [undefined, false],
  ],
  'the builder reads a pill as label, and a card with none has none',
);
assert.deepStrictEqual(
  rec(briefs[0]).wires,
  [{ to: 't', arrow: 'none', label: 'Zqwire' }],
  'and a wire’s words stay on the wire, under the card it starts from',
);

// Myra's reply check reads label as words on an add and an edit, and only as words; an empty one is kept, since it removes
assert.deepStrictEqual(
  [
    parseReply({ add: [{ type: 'note', label: 'Zq' }] }).add?.[0]?.label,
    parseReply({ edit: [{ id: 'n', label: 'Zq' }] }).edit?.[0]?.label,
    parseReply({ edit: [{ id: 'n', label: '' }] }).edit?.[0]?.label,
    parseReply({ edit: [{ id: 'n', label: null }] }).edit?.[0]?.label,
    parseReply({ add: [{ type: 'note', label: 7 }] }).add?.[0]?.label,
    parseReply({ edit: [{ id: 'n', label: ['a'] }] }).edit?.[0]?.label,
  ],
  ['Zq', 'Zq', '', null, undefined, undefined],
  'her reply check reads label as words, and drops one that is not',
);

// the summary of what a reply did: an edit of only a pill reads as changed, as it did when the pill was tagText, since the
// pill is not one of the parts that are a card's words
const typed = (type: string, more: Record<string, unknown>): Card => {
  const [made] = readCards([card('x', type, more)], BOARD_FORMAT);
  assert.strictEqual(made?.type, type, `a ${type} card reads as one`);
  return made;
};
const lines = (before: Card, after: Card) => {
  const change = recordOf(
    listsOf({ cards: [before], tray: [], wires: [], trayWires: [] }),
    listsOf({ cards: [after], tray: [], wires: [], trayWires: [] }),
  );
  return summaryLines(change, changeSet(change, { named: new Set(['x']), skipped: [] }));
};
assert.deepStrictEqual(
  lines(typed('note', { label: 'Zq before' }), typed('note', { label: 'Zq after' })),
  ['✎ 1 note changed'],
  'a note with only its pill changed reads as changed',
);
assert.deepStrictEqual(
  lines(typed('note', { title: 'Zq before' }), typed('note', { title: 'Zq after' })),
  ['✎ 1 note reworded'],
  'where a note with only its title changed reads as reworded',
);

console.log('BOARD FORMAT LABEL OK');
