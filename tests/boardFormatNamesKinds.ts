// The types that have a name (format 4), with no app: the card-type table says which they are, no other card is given or
// read for one, a card is called by its name (and an icon by its glyph), a collection she adds is told with its name, an edit
// of only a name reads as reworded, the builder is sent the stored keys, and Myra's reply check reads `name`. The format step
// itself is in tests/boardFormatNames.ts.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { hasName, nameOf } from '../src/shared/cardNamed.ts';
import { cardName, isNamed, typesWith } from '../src/shared/cardTypes.ts';
import { summaryLines } from '../src/shared/changeSummary.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import { type Card, readCards } from '../src/shared/model.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { brief, screensOf } from '../src/web/proto/brief.ts';
import { card, rec } from './support/zipKit.ts';

// the types that have a name are the ones that carry one: no other card is given or read for one
const NAMED = ['colour', 'collection', 'screen', 'section'];
assert.deepStrictEqual(
  typesWith('named').sort(),
  [...NAMED].sort(),
  'the card-type table says which types have a name',
);
const typed = (type: string, more: Record<string, unknown> = {}): Card => {
  const [made] = readCards([card('x', type, more)], BOARD_FORMAT);
  assert.strictEqual(made?.type, type, `a ${type} card reads as one`);
  return made;
};
assert.deepStrictEqual(
  NAMED.map(type => [hasName(typed(type)), nameOf(typed(type, { name: 'Zq' }))]),
  NAMED.map(() => [true, 'Zq']),
  'a card of each is known to have a name, and reads it',
);
const OTHERS = [
  'note',
  'checklist',
  'bigTitle',
  'image',
  'link',
  'doc',
  'canvas',
  'shape',
  'stamp',
  'voiceMemo',
  'video',
  'icon',
  'font',
];
assert.deepStrictEqual(
  OTHERS.map(type => [isNamed(type), nameOf(typed(type, { name: 'Zq' }))]),
  OTHERS.map(() => [false, undefined]),
  'and no other card has one, whatever it says',
);

// what a card is called is its name: a collection's text is not read, and an icon is called by its glyph
const called = (type: string, more: Record<string, unknown> = {}) => cardName({ type, ...more });
assert.deepStrictEqual(
  NAMED.map(type => called(type, { name: 'Zqname', text: 'Zqstray', label: 'Zqother', title: 'Zqno' })),
  NAMED.map(() => 'Zqname'),
  'a colour, a collection, a screen and a section are called their name',
);
assert.deepStrictEqual(
  [
    called('colour', { hex: '#fff' }),
    called('collection', { text: 'Zqheader' }),
    called('section', { label: 'Zqlabel' }),
    called('screen'),
    called('icon', { icon: 'star', name: 'Zqstray' }),
    called('icon'),
    called('bigTitle', { text: 'Zqbig', name: 'Zqstray' }),
  ],
  ['Colour', 'Collection', 'Section', 'Screen', 'star', 'Icon', 'Zqbig'],
  'one with no name is called its kind, whatever else it holds, and a card of another type its words',
);

// the summary of what a reply did names a new collection by its name, and an edit of only a name reads as reworded
const [colony] = readCards([card('k', 'collection', { name: 'Zqphases', kids: [] })], BOARD_FORMAT);
const lines = (before: Card[], after: Card[], named: string[]) => {
  const change = recordOf(
    listsOf({ cards: before, tray: [], wires: [], trayWires: [] }),
    listsOf({ cards: after, tray: [], wires: [], trayWires: [] }),
  );
  return summaryLines(change, changeSet(change, { named: new Set(named), skipped: [] }));
};
assert.deepStrictEqual(
  lines([], colony ? [colony] : [], ['k']),
  ['+ 1 collection, Zqphases'],
  'a collection she adds is told with its name',
);
for (const [type, label] of [
  ['colour', 'colour'],
  ['collection', 'collection'],
  ['section', 'section'],
  ['screen', 'screen'],
] as const) {
  const [before, after] = ['Zq before', 'Zq after'].map(name => typed(type, { id: 'x', name }));
  assert.deepStrictEqual(
    before && after && lines([before], [after], ['x']),
    [`✎ 1 ${label} reworded`],
    `a ${label} with only its name changed reads as reworded`,
  );
}

// the builder is sent a card's stored keys as they are, so it reads a colour's, a section's, a collection's and a screen's
// name as name and an icon's glyph as icon, with no word for it to map
const sent = readCards(
  [
    card('sw', 'colour', { hex: '#c0ffee', name: 'Zqcolour' }),
    card('sec', 'section', { name: 'Zqsection' }),
    card('co', 'collection', { name: 'Zqcollection', kids: [] }),
    card('fr', 'screen', { name: 'Zqscreen' }),
    card('ic', 'icon', { icon: 'star', onFrame: 'fr' }),
  ],
  BOARD_FORMAT,
);
const briefs = sent.map(c => rec(brief(c, screensOf(sent), new Map())));
assert.deepStrictEqual(
  briefs.map(b => [b.name, b.icon, b.hex, b.label, b.text]),
  [
    ['Zqcolour', undefined, '#c0ffee', undefined, undefined],
    ['Zqsection', undefined, undefined, undefined, undefined],
    ['Zqcollection', undefined, undefined, undefined, undefined],
    ['Zqscreen', undefined, undefined, undefined, undefined],
    [undefined, 'star', undefined, undefined, undefined],
  ],
  'the builder reads each name as name and the icon as icon, and no label or text',
);

// Myra's reply check reads name as words, on an add, an edit and a collection, and only as words
assert.deepStrictEqual(
  [
    parseReply({ add: [{ type: 'colour', hex: '#fff', name: 'Zq' }] }).add?.[0]?.name,
    parseReply({ edit: [{ id: 's', name: 'Zq' }] }).edit?.[0]?.name,
    parseReply({ collections: [{ name: 'Zq' }] }).collections?.[0]?.name,
    parseReply({ add: [{ type: 'colour', name: 7 }] }).add?.[0]?.name,
    parseReply({ edit: [{ id: 's', name: ['a'] }] }).edit?.[0]?.name,
  ],
  ['Zq', 'Zq', 'Zq', undefined, undefined],
  'her reply check reads name as words, and drops one that is not',
);

console.log('BOARD FORMAT NAMES KINDS OK');
