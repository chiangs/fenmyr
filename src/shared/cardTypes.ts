// The one place facts about each kind of card live: what each kind is (CARD_TYPES) and what it is made of (PARTS).

import type { Card, CardOf } from './model.ts';
import { setAside } from './newer.ts';

type Traits = {
  label: string;
  size?: readonly [width: number, height: number];
  wordy?: boolean; // its words can drop into a doc
  fillable?: boolean; // the selection bar offers the note colours
  anyFill?: boolean; // the selection bar offers a fill in any colour, unless it holds a picture or is an open line or icon
  sized?: boolean; // the selection bar offers a text size
  fontable?: boolean; // the selection bar offers a font
  strokable?: boolean; // can have an outline
  textColour?: boolean; // the selection bar offers a colour for its letters
  roundable?: boolean; // can have round corners; of the shapes, only rectangles, triangles and stars
  corners?: number; // the corner radius a new one is made with, which Reset in the selection bar's Corners goes back to
  noLabel?: boolean; // the selection bar's label button leaves it out, a picture excepted (selbar/own.ts)
  styled?: boolean; // Settings' Card style (Flat, Raised, Splash) draws it: the paper of a note, a list or a doc, a section's name
  shaded?: boolean; // Card style changes only its shadow: Raised and Splash give it the shade of the styled cards
  wireframe?: boolean; // a piece of a wireframe
  noRotate?: boolean;
  noTilt?: boolean;
  notInTemplates?: boolean; // holds media or a link to something outside the board
  measured?: boolean; // sizes itself to what it holds, so a new width or height is not someone's change
  noun?: readonly [one: string, many: string]; // what a sentence calls it, when that isn't its label in lower case
  fromReading?: boolean; // made from what Myra read, so adding it never makes her reply wait as a plan
  mood?: boolean; // it carries a feeling, so /vibe reads it (see src/shared/vibe.ts)
  tagged?: boolean; // a person gives it tags, and #ignore keeps it out of a build (see src/shared/ignoreTag.ts)
  // What Myra gets of it besides its words, which her note on a new prototype board tells people (welcomeWords.ts,
  // kept true by tests/myraSees.ts). pictured: a picture of it, in the chat when it is selected and in a build. missed:
  // what she never gets of it, so she has only its words.
  pictured?: boolean;
  missed?: readonly Missed[];
};

/** What Myra can't take in: a recording's sound, a video's frames, or what is behind a link (a build has no web). */
type Missed = 'sound' | 'frames' | 'link';

const CARD_TYPES = {
  note: {
    label: 'Note',
    size: [220, 140],
    wordy: true,
    fillable: true,
    sized: true,
    fontable: true,
    styled: true,
    tagged: true,
  },
  checklist: {
    label: 'Checklist',
    size: [240, 180],
    wordy: true,
    fillable: true,
    sized: true,
    fontable: true,
    styled: true,
  },
  bigTitle: {
    label: 'Big title',
    size: [320, 50],
    wordy: true,
    sized: true,
    fontable: true,
    strokable: true,
    textColour: true,
    measured: true,
  },
  image: {
    label: 'Image',
    size: [260, 220],
    roundable: true,
    corners: 12,
    noLabel: true,
    shaded: true,
    pictured: true,
    mood: true,
  },
  link: { label: 'Link', size: [260, 210], wordy: true, fillable: true, shaded: true, missed: ['link'] },
  colour: { label: 'Colour', size: [120, 150], wordy: true, noLabel: true, shaded: true, mood: true },
  collection: {
    label: 'Collection',
    size: [288, 200],
    sized: true,
    fontable: true,
    noRotate: true,
    noTilt: true,
    noLabel: true,
    measured: true,
  },
  doc: { label: 'Doc', size: [240, 52], wordy: true, styled: true, notInTemplates: true, tagged: true },
  canvas: { label: 'Canvas', size: [260, 180], shaded: true, notInTemplates: true },
  shape: {
    label: 'Shape',
    size: [160, 160],
    wordy: true,
    sized: true,
    fontable: true,
    strokable: true,
    roundable: true,
  },
  stamp: { label: 'Stamp', size: [56, 56], noLabel: true },
  voiceMemo: {
    label: 'Voice memo',
    size: [290, 150],
    wordy: true,
    shaded: true,
    notInTemplates: true,
    missed: ['sound'],
  },
  video: { label: 'Video', size: [360, 246], shaded: true, notInTemplates: true, missed: ['sound', 'frames'] },
  spotify: {
    label: 'Spotify',
    shaded: true,
    wordy: true,
    notInTemplates: true,
    noun: ['Spotify card', 'Spotify cards'],
    missed: ['sound', 'link'],
    mood: true,
  },
  drawing: {
    label: 'Drawing',
    size: [10, 10],
    noRotate: true,
    noTilt: true,
    noLabel: true,
    pictured: true,
    mood: true,
  },
  screen: {
    label: 'Screen',
    size: [393, 852],
    shaded: true,
    anyFill: true,
    strokable: true,
    roundable: true,
    wireframe: true,
    noRotate: true,
    noTilt: true,
    pictured: true,
  },
  section: { label: 'Section', noRotate: true, noTilt: true, styled: true },
  box: {
    label: 'Box',
    size: [160, 100],
    anyFill: true,
    strokable: true,
    roundable: true,
    corners: 6,
    wireframe: true,
    noTilt: true,
    noun: ['box', 'boxes'],
  },
  text: {
    label: 'Text',
    size: [220, 24],
    fontable: true,
    strokable: true,
    textColour: true,
    wireframe: true,
    noTilt: true,
  },
  icon: {
    label: 'Icon',
    size: [28, 28],
    anyFill: true,
    strokable: true,
    textColour: true,
    wireframe: true,
    noTilt: true,
  },
  font: { label: 'Font', size: [300, 210], fontable: true, shaded: true, mood: true },
  vaultNote: {
    label: 'Vault note',
    shaded: true,
    size: [300, 270],
    fillable: true,
    sized: true,
    fontable: true,
    notInTemplates: true,
    fromReading: true,
  },
  penShape: { label: 'Pen shape', anyFill: true, strokable: true, roundable: true },
  // a card this build can't read, kept as it was so the next save writes it back: it can be moved, resized and deleted
  unknown: { label: 'Unknown card', noRotate: true, noTilt: true, notInTemplates: true },
} as const satisfies Record<string, Traits>;

export type CardType = keyof typeof CARD_TYPES;
export const isCardType = (x: unknown): x is CardType => typeof x === 'string' && Object.hasOwn(CARD_TYPES, x);

// A doc card is a prototype board's own rules or design (see guides.ts) when it has one of these roles, and ignoreRepo is
// a switch that is there only when on.
export const GUIDE_ROLES = ['rules', 'design'] as const;
export type GuideRole = (typeof GUIDE_ROLES)[number];
/** A card's fields as read from a file: a doc without an Ignore switch that isn't on, and a role, or a section's look,
 *  that only a newer build knows set aside (newer.ts). */
export function fieldsRead(card: Record<string, unknown>): Record<string, unknown> {
  if (card.type === 'doc') {
    const { ignoreRepo, ...rest } = card;
    return setAside(ignoreRepo === true ? card : rest, { role: { ok: v => GUIDE_ROLES.some(r => r === v) } });
  }
  return card.type === 'section' ? setAside(card, { look: { ok: v => v === 'sketch' } }) : card;
}

// What a card is made of. A part is a field a card stores, with the name people call it by wherever they meet it. `calls`: the
// card is called by it, the first calling part that holds anything. `main`: the plain words a card keeps besides its title,
// which typing or speaking writes, Find reads and Myra is sent as they are. `says`: words, so an edit to only these rewords
// the card. `also`: other fields that hold the same part in another form. Parts that are not words (a date, a colour, a
// switch) carry none of the flags. A key that is not a field of that type's card, or a type left out, fails tsc.
type Fields<T extends CardType> = keyof CardOf<T> & string;
type Part<T extends CardType> = {
  readonly key: Fields<T>;
  readonly name: string;
  readonly calls?: true;
  readonly main?: true;
  readonly says?: true;
  readonly also?: readonly Fields<T>[];
};
export type PartsTable = { readonly [T in CardType]: readonly Part<T>[] };

const TITLE = { key: 'title', name: 'Title', calls: true, says: true } as const;
const NAME = { key: 'name', name: 'Name', calls: true, says: true } as const;
const TEXT = { key: 'text', name: 'Text', calls: true, main: true, says: true } as const;
const TRANSCRIPT = { key: 'transcript', name: 'Transcript', calls: true, main: true, says: true } as const;
const DESCRIPTION = { key: 'description', name: 'Description', says: true } as const;
const LABEL = { key: 'label', name: 'Label' } as const;
const TAGS = { key: 'tags', name: 'Tags' } as const;
const DUE = { key: 'due', name: 'Due' } as const;

const PARTS = {
  note: [TITLE, { key: 'body', name: 'Body', calls: true, main: true, says: true }, TAGS, DUE, LABEL],
  checklist: [TITLE, { key: 'items', name: 'Items', says: true }, DUE, LABEL],
  bigTitle: [TEXT, LABEL],
  // a picture's label is its only words, so it names the picture
  image: [{ ...LABEL, calls: true }],
  link: [TITLE, DESCRIPTION, { key: 'url', name: 'Address' }, LABEL],
  colour: [NAME, { key: 'hex', name: 'Hex' }],
  collection: [
    NAME,
    { key: 'colNames', name: 'Column' },
    { key: 'head', name: 'Header' },
    { key: 'count', name: 'Count' },
  ],
  doc: [TITLE, { key: 'body', name: 'Body', says: true, also: ['doc'] }, TAGS, LABEL],
  canvas: [TITLE, LABEL],
  shape: [TEXT, LABEL],
  stamp: [],
  voiceMemo: [TITLE, TRANSCRIPT, LABEL],
  video: [TITLE, TRANSCRIPT, LABEL],
  // what Spotify's page says of it, what a lookup found and Myra's reading of its lyrics: not drawn, but Myra and the builder read them
  spotify: [
    TITLE,
    DESCRIPTION,
    { key: 'by', name: 'By', says: true },
    { key: 'album', name: 'Album', says: true },
    { key: 'released', name: 'Released' },
    { key: 'seconds', name: 'Length' },
    { key: 'genres', name: 'Genres' },
    { key: 'moodTags', name: 'Mood tags' },
    { key: 'about', name: 'About', says: true },
    { key: 'lyricThemes', name: 'Lyric themes', says: true },
    LABEL,
  ],
  drawing: [],
  screen: [NAME],
  section: [NAME, LABEL],
  box: [{ key: 'img', name: 'Image description' }],
  text: [TEXT],
  // an icon is called by the glyph it draws
  icon: [{ key: 'icon', name: 'Icon', calls: true }],
  font: [{ key: 'font', name: 'Font' }, { key: 'sample', name: 'Sample', calls: true, main: true, says: true }, LABEL],
  vaultNote: [TITLE, TAGS, { key: 'props', name: 'Properties' }, { key: 'excerpt', name: 'Excerpt' }, LABEL],
  penShape: [LABEL],
  unknown: [LABEL],
} as const satisfies PartsTable;

// the types whose parts include one, as a type: a card of one is known to carry it
type Key<T extends CardType> = (typeof PARTS)[T][number]['key'];
type WithKey<K extends string> = { [T in CardType]: K extends Key<T> ? T : never }[CardType];
type MainKey = { [T in CardType]: Extract<(typeof PARTS)[T][number], { main: true }>['key'] }[CardType];

// a part as the readers below take it, for a card whose type is only known by its name
type Loose = {
  readonly key: string;
  readonly name: string;
  readonly calls?: true;
  readonly main?: true;
  readonly says?: true;
  readonly also?: readonly string[];
};
/** The parts a card of this type is made of, in the order they are listed, or none for a type this build doesn't know. */
export const partsOf = (type: string): readonly Loose[] => (Object.hasOwn(PARTS, type) ? Reflect.get(PARTS, type) : []);
export const hasPart = (type: string, key: string) => partsOf(type).some(p => p.key === key);
export const typesWithPart = (key: string) => Object.keys(PARTS).filter(type => hasPart(type, key));
/** The fields of a card of this type that hold words: an edit to only these, and the layout they push, rewords it. */
export const wordKeysOf = (type: string) => partsOf(type).flatMap(p => (p.says ? [p.key, ...(p.also ?? [])] : []));

/** What people call one part of a card of this type, in the case the table keeps it in, wherever a surface names it. A part
 *  the type doesn't have fails tsc. */
export const partName = <T extends CardType>(type: T, key: Key<T>): string =>
  partsOf(type).find(p => p.key === key)?.name ?? key;
/** The same in the middle of a sentence: "Add a label". */
export const partWord = <T extends CardType>(type: T, key: Key<T>) => partName(type, key).toLowerCase();

/** A card of a type that has a title, which it may not have been given yet. */
export const hasTitle = (c: Card): c is CardOf<WithKey<'title'>> => hasPart(c.type, 'title');
export const titleOf = (c: Card) => (hasTitle(c) ? c.title : undefined);
/** A card of a type that has a name: a colour, a section, a collection or a screen. */
export const hasName = (c: Card): c is CardOf<WithKey<'name'>> => hasPart(c.type, 'name');
export const nameOf = (c: Card) => (hasName(c) ? c.name : undefined);

const isMain = (p: Loose): p is Loose & { readonly key: MainKey } => !!p.main;
/** The part a card of this type keeps its own words in, or nothing for a type with none. */
export const mainKeyOf = (type: string) => partsOf(type).find(isMain)?.key;
/** What people call the part a card of this type keeps its own words in: a note's Body, a big title's Text. */
export const mainName = (type: string) => partsOf(type).find(isMain)?.name;

/** The words a card holds in its own part, as stored, or nothing for a type that has none. */
export function mainWords(c: Card): string | undefined {
  const key = mainKeyOf(c.type),
    words: unknown = key && Reflect.get(c, key);
  return typeof words === 'string' ? words : undefined;
}

/** Replaces the words in a card's own part, as typed or said, when its type keeps them there as plain text (a note's body is
 *  not: it holds formatting, so it is written by the note's own code). */
export function setMainWords(c: Card, words: string) {
  const key = mainKeyOf(c.type);
  if (key && key !== 'body') Reflect.set(c, key, words);
}

/** What a card holds in a part, as words with the spaces around them cut, or nothing when it holds none there. */
export const partText = (c: object, key: string) => {
  const v: unknown = Reflect.get(c, key);
  return typeof v === 'string' ? v.trim() : '';
};

/** What a card is called by: the first of its calling parts that holds anything, as `read` gives it, or nothing. */
export function calledBy<C extends { type: string }>(c: C, read: (c: C, key: string) => string = partText) {
  for (const p of partsOf(c.type)) {
    const words = p.calls ? read(c, p.key) : '';
    if (words) return words;
  }
  return '';
}

const DEFAULT_SIZE = [220, 140] as const;
const traits = (type: string): Partial<Traits> =>
  Object.hasOwn(CARD_TYPES, type) ? Reflect.get(CARD_TYPES, type) : {};

export const sizeOf = (type: string) => traits(type).size ?? DEFAULT_SIZE;
/** The corner radius a new card of `type` is made with, when the table gives it one. */
export const cornersOf = (type: string) => traits(type).corners;
export const labelOf = (type: string) => traits(type).label ?? type;
export const allCardTypes = (): string[] => Object.keys(CARD_TYPES);
export const typesWith = (trait: Exclude<keyof Traits, 'label' | 'size' | 'noun' | 'corners'>) =>
  allCardTypes().filter(type => traits(type)[trait]);
export const isMeasured = (type: string) => !!traits(type).measured;
export const isFromReading = (type: string) => !!traits(type).fromReading;
export const isPictured = (type: string) => !!traits(type).pictured;
export const isMood = (type: string) => !!traits(type).mood;
type Tagged = { [T in CardType]: (typeof CARD_TYPES)[T] extends { tagged: true } ? T : never }[CardType];
/** A card of this type is given tags by a person: a note and a Doc. A vault note's tags come from its file instead. */
export const isTagged = (type: string): type is Tagged => !!traits(type).tagged;
export const missedOf = (type: string): readonly Missed[] => traits(type).missed ?? [];

type Named = { type: string };

// what a line with room for one name calls a card: the first line of what calls it, else (cardName) its kind, with a mark where
// a long one is cut; calledName is none when nothing calls it
const NAME_ROOM = 40;
export function calledName(c: Named) {
  const name = calledBy(c).split('\n')[0] ?? '';
  return name.length > NAME_ROOM ? `${name.slice(0, NAME_ROOM - 1).trimEnd()}…` : name;
}
export const cardName = (c: Named) => calledName(c) || labelOf(c.type);

// "note" or "notes"; a kanban is a collection by type, but people call it a kanban
export function nounOf(c: Named, n: number) {
  const kanban = c.type === 'collection' && Reflect.get(c, 'kanban') === true,
    low = labelOf(c.type).toLowerCase(),
    [one, many] = kanban ? ['kanban', 'kanbans'] : (traits(c.type).noun ?? [low, `${low}s`]);
  return n === 1 ? one : many;
}
