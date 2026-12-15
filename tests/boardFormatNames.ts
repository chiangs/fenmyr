// Format 3 to 4 stores the name of a colour, a section, a collection and a screen as `name`, and an icon's glyph as `icon`:
// a colour's name was `label`, a section's and a collection's was `text`, and an icon's glyph was `name`. A board of format 1
// takes this step after the others, one of format 3 takes it and the steps after it, and one of the current format is left
// as it is. A template and a copy are read the same way. A collection's header was drawn from `text` while Layers renamed
// `name`, so one that has both keeps the header's. No app runs here; tests/boardFormatNamesPage.ts opens one, and what a
// card is called, the builder's brief and Myra's reply check are in tests/boardFormatNamesKinds.ts.
import assert from 'node:assert';
import { BOARD_FORMAT, upgradeBoard, upgradeCard } from '../src/shared/boardFormat.ts';
import { buildZip, readZip } from '../src/shared/fenmyrZip.ts';
import { parseBoard, readCards } from '../src/shared/model.ts';
import { storedBoard } from '../src/shared/stored.ts';
import { bigBoard, everyOfflineCard, replyBoard, richNotes, wireframeBoard } from './fixtures/boards.ts';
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

// every card whose name moves, and the ones that look like it and stay as they are
const cards = () => [
  card('sw', 'swatch', { hex: '#c0ffee', label: 'Zqcolour' }),
  card('sec', 'section', { text: 'Zqsection' }),
  card('co', 'coll', { text: 'Zqheader', kids: [] }),
  card('ic', 'icon', { name: 'star' }),
  card('fr', 'frame', { name: 'Zqscreen' }),
  card('n', 'note', { name: 'Zqnote', text: 'Zqnotebody' }),
  card('t', 'todo', { text: 'Zqlist' }),
  card('big', 'title', { text: 'Zqbig' }),
  card('s', 'shape', { text: 'Zqshape' }),
  card('f', 'font', { font: 'Figtree', text: 'Zqsample' }),
  card('au', 'audio', { title: 'Zqmemo', text: 'Zqtranscript' }),
  card('lk', 'link', { title: 'Zqlink', desc: 'Zqdesc' }),
  card('bx', 'box', { img: 'Zqimage' }),
];
const old = board('b1', {
  cards: cards(),
  tray: [
    card('tsw', 'swatch', { hex: '#112233', label: 'Zqtraycolour' }),
    card('tsec', 'section', { text: 'Zqtraysec' }),
  ],
});

const opened = open(old);
assert.strictEqual(opened.v, BOARD_FORMAT, 'a format 1 board opens as the current format');
for (const [id, name] of [
  ['sw', 'Zqcolour'],
  ['sec', 'Zqsection'],
  ['co', 'Zqheader'],
  ['fr', 'Zqscreen'],
] as const)
  assert.strictEqual(byId(opened, id).name, name, `${id} opens with its name`);
assert.deepStrictEqual(
  [trayOf(opened, 'tsw').name, trayOf(opened, 'tsec').name],
  ['Zqtraycolour', 'Zqtraysec'],
  'and a colour and a section in the tray',
);
assert.deepStrictEqual(
  [keys(byId(opened, 'sw'), 'label'), keys(byId(opened, 'sec'), 'text'), keys(byId(opened, 'co'), 'text')],
  [[false], [false], [false]],
  'a colour has no label any more, and a section and a collection no text',
);
assert.deepStrictEqual(
  [byId(opened, 'sw').hex, byId(opened, 'co').kids],
  ['#c0ffee', []],
  'a colour keeps its hex and a collection its kids',
);
assert.deepStrictEqual(
  [byId(opened, 'ic').icon, keys(byId(opened, 'ic'), 'name')],
  ['star', [false]],
  'an icon holds its glyph as icon, and has no name',
);
assert.deepStrictEqual(
  [byId(opened, 'n').title, byId(opened, 'n').body, byId(opened, 't').title],
  ['Zqnote', 'Zqnotebody', 'Zqlist'],
  'a format 1 board takes the earlier steps too',
);
for (const [id, field, value] of [
  ['big', 'text', 'Zqbig'],
  ['s', 'text', 'Zqshape'],
  ['f', 'sample', 'Zqsample'],
  ['au', 'transcript', 'Zqtranscript'],
  ['au', 'title', 'Zqmemo'],
  ['bx', 'img', 'Zqimage'],
] as const)
  assert.strictEqual(byId(opened, id)[field], value, `${id} has its ${field}`);
assert.deepStrictEqual(
  [keys(byId(opened, 'big'), 'name'), keys(byId(opened, 's'), 'name'), keys(byId(opened, 'f'), 'name')],
  [[false], [false], [false]],
  'and a card whose words are its words is given no name',
);

const saved = json(storedBoard(opened));
assert.strictEqual(saved.v, BOARD_FORMAT, 'it saves back as the current format');
assert.deepStrictEqual(
  [byId(saved, 'sw').name, byId(saved, 'sec').name, byId(saved, 'co').name, byId(saved, 'fr').name],
  ['Zqcolour', 'Zqsection', 'Zqheader', 'Zqscreen'],
  'with each name in name',
);
assert.strictEqual(byId(saved, 'ic').icon, 'star', 'and the icon in icon');
assert.deepStrictEqual(json(storedBoard(open(saved))), saved, 'what it saved reads back and saves the same');
assert.deepStrictEqual(upgradeBoard(upgradeBoard(old)), upgradeBoard(old), 'upgrading twice is upgrading once');

// a board saved in format 3 takes only this step: the earlier ones have run already, so a note's name is left as it is
const three = board('b3', {
  v: 3,
  cards: [
    card('sw', 'swatch', { hex: '#abcdef', label: 'Zqthree' }),
    card('sec', 'section', { text: 'Zqthreesec' }),
    card('co', 'coll', { text: 'Zqthreecoll', kids: [] }),
    card('ic', 'icon', { name: 'heart' }),
    card('n', 'note', { name: 'Zqstray', title: 'Zqkept', text: 'words' }),
    card('t', 'todo', { text: 'Zqstraytext' }),
  ],
  tray: [card('tco', 'coll', { text: 'Zqthreetray', kids: [] })],
});
const fromThree = open(three);
assert.deepStrictEqual(
  [fromThree.v, byId(fromThree, 'sw').name, byId(fromThree, 'sec').name, byId(fromThree, 'co').name],
  [BOARD_FORMAT, 'Zqthree', 'Zqthreesec', 'Zqthreecoll'],
  'a format 3 board has its names moved, and opens as the current format',
);
assert.deepStrictEqual(
  [byId(fromThree, 'ic').icon, trayOf(fromThree, 'tco').name],
  ['heart', 'Zqthreetray'],
  'its icon too, and a collection in its tray',
);
assert.deepStrictEqual(
  [byId(fromThree, 'n').name, byId(fromThree, 'n').title, byId(fromThree, 't').text],
  ['Zqstray', 'Zqkept', 'Zqstraytext'],
  'the titles are not touched: a note keeps a stray name, and a checklist its text',
);

// the current format, and a newer one, are left as they are
const four = board('b4', {
  v: BOARD_FORMAT,
  cards: [card('sw', 'colour', { hex: '#fff', label: 'stray' }), card('sec', 'section', { text: 'stray' })],
});
assert.deepStrictEqual(
  json(parseBoard(four)),
  four,
  'a board of the current format is not touched, a stray label and all',
);
const later = board('b5', { v: BOARD_FORMAT + 1, cards: [card('co', 'collection', { text: 'later', kids: [] })] });
assert.deepStrictEqual(json(parseBoard(later)), later, 'a board of a later format is not upgraded, and keeps its v');
assert.deepStrictEqual(json(storedBoard(open(later))), later, 'and saves back in that format');

// a collection's header was `text` and Layers wrote `name`: the header, which is what people saw on the card, wins
const colls = (extra: Record<string, unknown>) => {
  const [made] = readCards([card('c', 'coll', { kids: [], ...extra })], 3);
  return rec(made);
};
assert.deepStrictEqual(
  [colls({ text: 'Zqheader', name: 'Zqlayers' }).name, keys(colls({ text: 'Zqheader', name: 'Zqlayers' }), 'text')],
  ['Zqheader', [false]],
  'a collection with both keeps its header’s words as its name, and the stale name goes',
);
assert.deepStrictEqual(
  [colls({ text: '', name: 'Zqlayers' }).name, keys(colls({ text: '', name: 'Zqlayers' }), 'text')],
  ['Zqlayers', [false]],
  'a new collection has an empty header: a name given in Layers is the only one anyone gave it, so it stays',
);
assert.deepStrictEqual(
  [colls({ name: 'Zqlayers' }).name, colls({ text: 'Zqheader' }).name, colls({}).name, keys(colls({}), 'name')],
  ['Zqlayers', 'Zqheader', undefined, [false]],
  'one with only a name, or only a header, or neither, is as it was',
);
const swatches = (extra: Record<string, unknown>) =>
  rec(readCards([card('c', 'swatch', { hex: '#fff', ...extra })], 3)[0]);
assert.deepStrictEqual(
  [
    swatches({ label: 'Zqshown', name: 'Zqstray' }).name,
    keys(swatches({ label: 'Zqshown', name: 'Zqstray' }), 'label'),
  ],
  ['Zqshown', [false]],
  'a colour with both keeps its label, which is what it showed',
);
assert.deepStrictEqual(
  [rec(readCards([card('s', 'section', { text: 'Zqshown', name: 'Zqstray' })], 3)[0]).name],
  ['Zqshown'],
  'and so does a section with both',
);
// the machinery: a row that wins puts its words over a part already there, never an empty one, and reading it twice is once
const steps = [
  {
    cards: [
      { type: 'note', from: 'a', to: 'b', wins: true },
      { type: 'note', from: 'c', to: 'd' },
    ],
    board: [],
  },
] as const;
const twice = (record: Record<string, unknown>) => upgradeCard(upgradeCard(record, 1, steps), 1, steps);
assert.deepStrictEqual(
  upgradeCard({ type: 'note', a: 'new', b: 'old', c: 'new', d: 'old' }, 1, steps),
  { type: 'note', b: 'new', d: 'old' },
  'a row that wins replaces the part that is there, and one that does not leaves it',
);
assert.deepStrictEqual(
  upgradeCard({ type: 'note', a: '', b: 'old' }, 1, steps),
  { type: 'note', b: 'old' },
  'but empty words never replace anything',
);
assert.deepStrictEqual(
  upgradeCard({ type: 'note', a: '' }, 1, steps),
  { type: 'note', b: '' },
  'and are moved where nothing is',
);
assert.deepStrictEqual(
  twice({ type: 'note', a: 'new', b: 'old' }),
  upgradeCard({ type: 'note', a: 'new', b: 'old' }, 1, steps),
  'reading a record twice is reading it once',
);

// a template and a copy hold cards outside a board, and say their format the same way
const held = (format: number) => [
  card('sw', typeAt(format, 'swatch'), { hex: '#fff', label: 'Zqs' }),
  card('sec', 'section', { text: 'Zqsec' }),
  card('co', typeAt(format, 'coll'), { text: 'Zqcoll', kids: [] }),
  card('ic', 'icon', { name: 'bell' }),
];
const heldAs = (format: number) => readCards(held(format), format).map(c => rec(c));
assert.deepStrictEqual(
  heldAs(3).map(c => [c.name, c.icon, c.label, c.text]),
  [
    ['Zqs', undefined, undefined, undefined],
    ['Zqsec', undefined, undefined, undefined],
    ['Zqcoll', undefined, undefined, undefined],
    [undefined, 'bell', undefined, undefined],
  ],
  'a format 3 template or copy has its names moved',
);
assert.deepStrictEqual(
  heldAs(1).map(c => [c.name, c.icon]),
  heldAs(3).map(c => [c.name, c.icon]),
  'and a format 1 one takes the same steps and more',
);
assert.deepStrictEqual(
  heldAs(BOARD_FORMAT).map(c => [c.name, c.icon, c.label, c.text]),
  [
    [undefined, undefined, 'Zqs', undefined],
    [undefined, undefined, undefined, 'Zqsec'],
    [undefined, undefined, undefined, 'Zqcoll'],
    ['bell', undefined, undefined, undefined],
  ],
  'one of the current format is left as it is',
);

// a zip from before this step opens, its boards upgraded, and one saved by this build holds the names as they are
const r = readZip(zipOf(manifestFor(['b3', 'b4']), { b3: three, b4: four }));
assert.ok(r.ok, 'a zip of boards is accepted');
const [zipThree, zipFour] = r.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [zipThree?.v, byId(zipThree ?? {}, 'sw').name, keys(byId(zipThree ?? {}, 'sw'), 'label')],
  [BOARD_FORMAT, 'Zqthree', [false]],
  'a format 3 board in a zip has its names moved',
);
assert.strictEqual(byId(zipFour ?? {}, 'sw').label, 'stray', 'and one of the current format is not touched');
const exported = json(storedBoard(opened));
const back = readZip(buildZip(manifestFor(['b1']), [exported]));
assert.ok(back.ok, 'a zip made from the opened board is accepted');
const [inZip] = back.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  ['sw', 'sec', 'co', 'fr'].map(id => byId(inZip ?? {}, id).name),
  ['Zqcolour', 'Zqsection', 'Zqheader', 'Zqscreen'],
  'a board exported keeps its names, and comes back with them',
);
assert.strictEqual(byId(inZip ?? {}, 'ic').icon, 'star', 'and its icon');

// the boards the tests share are in format 1 on purpose, so `npm run visual` opens the same board in the base build, which
// may not read this format's names: no `v`, and no card holds a part under a name the steps introduce
const LATER: Record<string, string[]> = {
  note: ['title'],
  todo: ['title'],
  doc: ['title'],
  canvas: ['title'],
  swatch: ['name'],
  section: ['name'],
  coll: ['name'],
  icon: ['icon'],
};
// and the board's own parts, which the wire step renames, are links and trayLinks still
const LATER_BOARD = ['wires', 'trayWires'];
// and no card has a type id the type steps introduce: a checklist is a todo, a collection a coll, a screen a frame and a big
// title a title, and a colour is a swatch, a voice memo an audio, a drawing an ink, a vault note a vnote and a pen shape a path
const LATER_TYPES = [
  'checklist',
  'collection',
  'screen',
  'bigTitle',
  'colour',
  'voiceMemo',
  'drawing',
  'vaultNote',
  'penShape',
];
const shared = [everyOfflineCard(), bigBoard(20, 2), richNotes(), replyBoard(), wireframeBoard()];
const early = shared.flatMap(b => [
  ...('v' in b ? [`${b.id} has a v`] : []),
  ...LATER_BOARD.filter(k => k in b).map(k => `${b.id} holds ${k}`),
  ...[...b.cards, ...(Array.isArray(b.tray) ? b.tray : [])]
    .map(rec)
    .flatMap(c => [
      ...(LATER_TYPES.includes(String(c.type)) ? [`${b.id}: ${c.id} is a ${c.type}`] : []),
      ...(LATER[String(c.type)] ?? []).filter(k => k in c).map(k => `${b.id}: ${c.id} (${c.type}) holds ${k}`),
    ]),
]);
assert.deepStrictEqual(
  early,
  [],
  'the shared fixture boards are in format 1, with no part under a later name, no board part called wires or trayWires and no card of a later type id',
);

console.log('BOARD FORMAT NAMES OK');
