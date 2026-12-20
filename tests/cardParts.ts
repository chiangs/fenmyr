// The card-type table lists the parts each kind of card is made of, with the name people call each by. Every kind is in it
// (a kind left out fails tsc), every key is a field of that kind's card (so does a stray one), and what a card is called,
// which of its parts are its words, and whether an edit rewords it all read the table, with no list of their own. No app
// runs here: tests/partsCalled.ts opens one and reads what each screen calls the cards.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import {
  type CardType,
  cardName,
  hasPart,
  isTagged,
  mainKeyOf,
  type PartsTable,
  partName,
  partsOf,
  typesWith,
  typesWithPart,
  wordKeysOf,
} from '../src/shared/cardTypes.ts';
import { summaryLines } from '../src/shared/changeSummary.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import { type Card, readCards } from '../src/shared/model.ts';
import { card } from './support/zipKit.ts';

// tsc is what checks a key: a part of a type whose card has no such field is an error, and so is a type left out
const part = <T extends CardType>(_type: T, _part: PartsTable[T][number]) => undefined;
part('note', { key: 'body', name: 'Body' });
// @ts-expect-error a note has no transcript
part('note', { key: 'transcript', name: 'Transcript' });
// @ts-expect-error a table that leaves a type out
const short: PartsTable = { note: [] };
assert.ok(short, 'the table is checked as a whole');

type Shown = [key: string, name: string][];
// every type, so one added later fails tsc until its row is here: its parts in order, as people see them
const PARTS: Record<CardType, Shown> = {
  note: [
    ['title', 'Title'],
    ['body', 'Body'],
    ['tags', 'Tags'],
    ['due', 'Due'],
    ['label', 'Label'],
  ],
  checklist: [
    ['title', 'Title'],
    ['items', 'Items'],
    ['due', 'Due'],
    ['label', 'Label'],
  ],
  bigTitle: [
    ['text', 'Text'],
    ['label', 'Label'],
  ],
  image: [['label', 'Label']],
  link: [
    ['title', 'Title'],
    ['description', 'Description'],
    ['url', 'Address'],
    ['label', 'Label'],
  ],
  colour: [
    ['name', 'Name'],
    ['hex', 'Hex'],
  ],
  collection: [
    ['name', 'Name'],
    ['colNames', 'Column'],
    ['head', 'Header'],
    ['count', 'Count'],
  ],
  doc: [
    ['title', 'Title'],
    ['body', 'Body'],
    ['tags', 'Tags'],
    ['label', 'Label'],
  ],
  canvas: [
    ['title', 'Title'],
    ['label', 'Label'],
  ],
  shape: [
    ['text', 'Text'],
    ['label', 'Label'],
  ],
  stamp: [],
  voiceMemo: [
    ['title', 'Title'],
    ['transcript', 'Transcript'],
    ['label', 'Label'],
  ],
  video: [
    ['title', 'Title'],
    ['transcript', 'Transcript'],
    ['label', 'Label'],
  ],
  spotify: [
    ['title', 'Title'],
    ['description', 'Description'],
    ['by', 'By'],
    ['album', 'Album'],
    ['released', 'Released'],
    ['seconds', 'Length'],
    ['genres', 'Genres'],
    ['moodTags', 'Mood tags'],
    ['about', 'About'],
    ['lyricThemes', 'Lyric themes'],
    ['label', 'Label'],
  ],
  drawing: [],
  screen: [['name', 'Name']],
  section: [
    ['name', 'Name'],
    ['label', 'Label'],
  ],
  box: [['img', 'Image description']],
  text: [['text', 'Text']],
  icon: [['icon', 'Icon']],
  font: [
    ['font', 'Font'],
    ['sample', 'Sample'],
    ['label', 'Label'],
  ],
  vaultNote: [
    ['title', 'Title'],
    ['tags', 'Tags'],
    ['props', 'Properties'],
    ['excerpt', 'Excerpt'],
    ['label', 'Label'],
  ],
  penShape: [['label', 'Label']],
  unknown: [['label', 'Label']],
};
const TYPES = Object.keys(PARTS);
assert.deepStrictEqual(
  Object.entries(PARTS).map(([type]) => [type, partsOf(type).map((p): [string, string] => [p.key, p.name])]),
  Object.entries(PARTS),
  'each type lists its parts, in order, with the name people see for each',
);
assert.deepStrictEqual(partsOf('hologram'), [], 'a type this build does not know has no parts');

// the label is there on the types the selection bar offers it for, and on an image, whose bar has a button of its own
assert.deepStrictEqual(
  typesWithPart('label').sort(),
  [
    'image',
    ...TYPES.filter(type => !typesWith('noLabel').includes(type) && !typesWith('wireframe').includes(type)),
  ].sort(),
  'a label is a part of every type the bar offers one for, and of a picture',
);
assert.deepStrictEqual(typesWithPart('due'), ['note', 'checklist'], 'a note and a checklist can be due');
assert.deepStrictEqual(typesWithPart('tags'), ['note', 'doc', 'vaultNote'], 'a note, a Doc and a vault note have tags');
assert.deepStrictEqual(
  [...TYPES.filter(isTagged)],
  ['note', 'doc'],
  'a person gives tags to a note and a Doc, and a vault note’s come from its file',
);
// isTagged narrows a type to the ones the table marks, so what a surface calls their tags is asked of the table (tsc
// fails when it stops narrowing: a plain string is no card type)
const tagsCalled = (type: string) => (isTagged(type) ? partName(type, 'tags') : undefined);
assert.deepStrictEqual(
  ['note', 'doc', 'image', 'vaultNote'].map(tagsCalled),
  ['Tags', 'Tags', undefined, undefined],
  'a note and a Doc call their tags what the table says, and no other card is asked',
);
assert.deepStrictEqual(
  [hasPart('note', 'due'), hasPart('doc', 'due'), hasPart('hologram', 'due')],
  [true, false, false],
  'and a type is asked by its key',
);

// which part names a card, in the order they are tried
const CALLS: Record<CardType, string[]> = {
  note: ['title', 'body'],
  checklist: ['title'],
  bigTitle: ['text'],
  image: ['label'],
  link: ['title'],
  colour: ['name'],
  collection: ['name'],
  doc: ['title'],
  canvas: ['title'],
  shape: ['text'],
  stamp: [],
  voiceMemo: ['title', 'transcript'],
  video: ['title', 'transcript'],
  spotify: ['title'],
  drawing: [],
  screen: ['name'],
  section: ['name'],
  box: [],
  text: ['text'],
  icon: ['icon'],
  font: ['sample'],
  vaultNote: ['title'],
  penShape: [],
  unknown: [],
};
assert.deepStrictEqual(
  Object.keys(CALLS).map(type => [type, partsOf(type).flatMap(p => (p.calls ? [p.key] : []))]),
  Object.entries(CALLS),
  'the parts that call a card by its words, a name, a glyph or an image’s label, in the order they are tried',
);

// the words of each type: the ones an edit of only which rewords it
const SAYS: Record<CardType, string[]> = {
  note: ['title', 'body'],
  checklist: ['title', 'items'],
  bigTitle: ['text'],
  image: [],
  link: ['title', 'description'],
  colour: ['name'],
  collection: ['name'],
  doc: ['title', 'body', 'doc'],
  canvas: ['title'],
  shape: ['text'],
  stamp: [],
  voiceMemo: ['title', 'transcript'],
  video: ['title', 'transcript'],
  spotify: ['title', 'description', 'by', 'album', 'about', 'lyricThemes'],
  drawing: [],
  screen: ['name'],
  section: ['name'],
  box: [],
  text: ['text'],
  icon: [],
  font: ['sample'],
  vaultNote: ['title'],
  penShape: [],
  unknown: [],
};
assert.deepStrictEqual(
  Object.keys(SAYS).map(type => [type, wordKeysOf(type)]),
  Object.entries(SAYS),
  'the fields that hold words, a doc’s body being kept in a second form as well',
);
const MAIN: Record<CardType, string | undefined> = {
  note: 'body',
  checklist: undefined,
  bigTitle: 'text',
  image: undefined,
  link: undefined,
  colour: undefined,
  collection: undefined,
  doc: undefined,
  canvas: undefined,
  shape: 'text',
  stamp: undefined,
  voiceMemo: 'transcript',
  video: 'transcript',
  spotify: undefined,
  drawing: undefined,
  screen: undefined,
  section: undefined,
  box: undefined,
  text: 'text',
  icon: undefined,
  font: 'sample',
  vaultNote: undefined,
  penShape: undefined,
  unknown: undefined,
};
assert.deepStrictEqual(
  Object.keys(MAIN).map(type => [type, mainKeyOf(type)]),
  Object.entries(MAIN),
  'a card keeps its own words in one part: a note, a font, a memo, a video and the three that draw text have one',
);

// what a card is called when a line has room for one name, for one example of each type holding a different word in every
// part; the part that calls it is the first of its calling parts that has any
const FILLED = {
  title: 'Zqtitle',
  name: 'Zqname',
  text: 'Zqtext',
  body: 'Zqbody',
  sample: 'Zqsample',
  transcript: 'Zqtranscript',
  icon: 'star',
  label: 'Zqlabel',
  description: 'Zqdescription',
  url: 'https://example.com',
  font: 'Zqfont',
  img: 'Zqimg',
};
const made = (type: string, more: Record<string, unknown> = FILLED): Card => {
  const [c] = readCards([card('x', type, { hex: '#c0ffee', kids: [], ...more })], BOARD_FORMAT);
  assert.strictEqual(c?.type, type, `a ${type} card reads as one`);
  return c;
};
const CALLED: Record<CardType, string> = {
  note: 'Zqtitle',
  checklist: 'Zqtitle',
  bigTitle: 'Zqtext',
  image: 'Zqlabel',
  link: 'Zqtitle',
  colour: 'Zqname',
  collection: 'Zqname',
  doc: 'Zqtitle',
  canvas: 'Zqtitle',
  shape: 'Zqtext',
  stamp: 'Stamp',
  voiceMemo: 'Zqtitle',
  video: 'Zqtitle',
  spotify: 'Zqtitle',
  drawing: 'Drawing',
  screen: 'Zqname',
  section: 'Zqname',
  box: 'Box',
  text: 'Zqtext',
  icon: 'star',
  font: 'Zqsample',
  vaultNote: 'Zqtitle',
  penShape: 'Pen shape',
  unknown: 'Unknown card',
};
assert.deepStrictEqual(
  Object.keys(CALLED)
    .filter(type => type !== 'unknown')
    .map(type => [type, cardName(made(type))]),
  Object.entries(CALLED).filter(([type]) => type !== 'unknown'),
  'a card is called by the first part of its type that calls it, and a type with none by its kind',
);
const called = (type: string, more: Record<string, unknown> = {}) => cardName({ type, ...more });
assert.deepStrictEqual(
  [
    called('note', { body: 'Zqbody\nsecond line' }),
    called('voiceMemo', { title: '  ', transcript: 'Zqwords' }),
    called('image'),
    called('image', { label: 'Zqcaption' }),
    called('note', { title: 'Zq'.repeat(30) }).length,
    called('hologram', { title: 'Zq' }),
  ],
  ['Zqbody', 'Zqwords', 'Image', 'Zqcaption', 40, 'hologram'],
  'its first line, past a part that is only spaces, and no more than 40 letters, whatever the type',
);

// an edit of only a card's words, and the layout they push, reads as reworded; an edit of any other part reads as changed
const AFTER: Record<string, unknown> = {
  title: 'Zqafter',
  name: 'Zqafter',
  text: 'Zqafter',
  body: 'Zqafter',
  sample: 'Zqafter',
  transcript: 'Zqafter',
  description: 'Zqafter',
  items: [{ t: 'Zqafter', done: false }],
  doc: { type: 'doc', after: true },
  label: 'Zqafter',
  hex: '#ffffff',
  url: 'https://example.org',
  tags: ['zqafter'],
  due: '2099-01-02',
  icon: 'bell',
  font: 'Zqafter',
  img: 'Zqafter',
  colNames: ['Zqafter'],
  props: [['zq', 'after']],
  excerpt: 'Zqafter',
  head: true,
  count: true,
  by: 'Zqafter',
  album: 'Zqafter',
  released: '2099-01-02',
  seconds: 99,
  genres: ['zqafter'],
  moodTags: ['zqafter'],
  about: 'Zqafter',
  lyricThemes: 'Zqafter',
};
const edited = (type: string, key: string) => {
  const before = made(type, { ...FILLED, items: [{ t: 'Zqbefore' }], doc: { type: 'doc' }, due: '2099-01-01' }),
    after = { ...before, [key]: AFTER[key] },
    [was, now] = [before, after].map(c =>
      listsOf({ cards: readCards([{ ...c, id: 'x' }], BOARD_FORMAT), tray: [], wires: [], trayWires: [] }),
    );
  const change = was && now && recordOf(was, now);
  return change && summaryLines(change, changeSet(change, { named: new Set(['x']), skipped: [] }));
};
const verdicts = Object.entries(PARTS)
  .filter(([type]) => type !== 'unknown')
  .flatMap(([type]) =>
    partsOf(type)
      .flatMap(p => [p.key, ...(p.also ?? [])])
      .map(key => ({ at: `${type}.${key}`, line: edited(type, key)?.[0] ?? '' })),
  );
assert.deepStrictEqual(
  verdicts.filter(v => v.line.endsWith(' reworded')).map(v => v.at),
  Object.entries(SAYS).flatMap(([type, keys]) => keys.map(key => `${type}.${key}`)),
  'an edit of a part that holds words rewords a card, and nothing else does',
);
assert.ok(
  verdicts.every(v => v.line.endsWith(' reworded') || v.line.endsWith(' changed')),
  'and any other edit reads as changed',
);

console.log('CARD PARTS OK');
