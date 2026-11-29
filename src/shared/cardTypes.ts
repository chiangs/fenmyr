// The one place facts about each kind of card live.
type Traits = {
  label: string;
  size?: readonly [width: number, height: number];
  wordy?: boolean; // its words can drop into a doc
  titled?: boolean; // it has a title, stored as `title`
  named?: boolean; // it has a name, stored as `name`
  words?: 'body' | 'text' | 'sample' | 'transcript'; // it has words of its own besides a title, stored under this name
  fillable?: boolean; // the selection bar offers the note colours
  anyFill?: boolean; // the selection bar offers a fill in any colour, unless it holds a picture or is an open line or icon
  sized?: boolean; // the selection bar offers a text size
  fontable?: boolean; // the selection bar offers a font
  strokable?: boolean; // can have an outline
  textColour?: boolean; // the selection bar offers a colour for its letters
  roundable?: boolean; // can have round corners; of the shapes, only rectangles, triangles and stars
  noLabel?: boolean; // the selection bar offers no label for it (a picture's caption takes the label's place)
  wireframe?: boolean; // a piece of a wireframe
  noRotate?: boolean;
  noTilt?: boolean;
  notInTemplates?: boolean; // holds media or a link to something outside the board
  measured?: boolean; // sizes itself to what it holds, so a new width or height is not someone's change
  noun?: readonly [one: string, many: string]; // what a sentence calls it, when that isn't its label in lower case
  fromReading?: boolean; // made from what Myra read, so adding it never makes her reply wait as a plan
};

const CARD_TYPES = {
  note: {
    label: 'Note',
    size: [220, 140],
    wordy: true,
    titled: true,
    words: 'body',
    fillable: true,
    sized: true,
    fontable: true,
  },
  checklist: {
    label: 'Checklist',
    size: [240, 180],
    wordy: true,
    titled: true,
    fillable: true,
    sized: true,
    fontable: true,
  },
  bigTitle: {
    label: 'Title',
    size: [320, 50],
    wordy: true,
    words: 'text',
    sized: true,
    fontable: true,
    strokable: true,
    textColour: true,
    measured: true,
  },
  image: { label: 'Picture', size: [260, 220], roundable: true, noLabel: true },
  link: { label: 'Link', size: [260, 210], wordy: true, titled: true, fillable: true },
  colour: { label: 'Colour', size: [120, 150], wordy: true, named: true, noLabel: true },
  collection: {
    label: 'Collection',
    size: [288, 200],
    sized: true,
    fontable: true,
    named: true,
    noRotate: true,
    noTilt: true,
    noLabel: true,
    measured: true,
  },
  doc: { label: 'Doc', size: [240, 52], wordy: true, titled: true, notInTemplates: true },
  canvas: { label: 'Canvas', size: [260, 180], titled: true, notInTemplates: true },
  shape: {
    label: 'Shape',
    size: [160, 160],
    wordy: true,
    words: 'text',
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
    titled: true,
    words: 'transcript',
    notInTemplates: true,
  },
  video: { label: 'Video', size: [360, 246], titled: true, words: 'transcript', notInTemplates: true },
  spotify: {
    label: 'Spotify',
    wordy: true,
    titled: true,
    notInTemplates: true,
    noun: ['Spotify card', 'Spotify cards'],
  },
  drawing: { label: 'Drawing', size: [10, 10], noRotate: true, noTilt: true, noLabel: true },
  screen: {
    label: 'Screen',
    size: [393, 852],
    anyFill: true,
    strokable: true,
    roundable: true,
    named: true,
    wireframe: true,
    noRotate: true,
    noTilt: true,
  },
  section: { label: 'Section', named: true, noRotate: true, noTilt: true },
  box: {
    label: 'Box',
    size: [160, 100],
    anyFill: true,
    strokable: true,
    roundable: true,
    wireframe: true,
    noTilt: true,
    noun: ['box', 'boxes'],
  },
  text: {
    label: 'Text',
    size: [220, 24],
    words: 'text',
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
  font: { label: 'Font', size: [300, 210], words: 'sample', fontable: true },
  vaultNote: {
    label: 'Vault note',
    size: [300, 270],
    titled: true,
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
// the types that have a trait, as a type: a card of one is known to carry the part the trait is for
type TypesWith<K extends keyof Traits> = {
  [T in CardType]: (typeof CARD_TYPES)[T] extends Record<K, true> ? T : never;
}[CardType];
export type TitledType = TypesWith<'titled'>;
export type NamedType = TypesWith<'named'>;
export const isCardType = (x: unknown): x is CardType => typeof x === 'string' && Object.hasOwn(CARD_TYPES, x);

// A doc card is a prototype board's own rules or design (see guides.ts) when it has one of these roles, and ignoreRepo is
// a switch that is there only when on.
export const GUIDE_ROLES = ['rules', 'design'] as const;
export type GuideRole = (typeof GUIDE_ROLES)[number];
const keeps = (key: string, value: unknown) =>
  key === 'role' ? GUIDE_ROLES.some(r => r === value) : key !== 'ignoreRepo' || value === true;
/** A doc card as read from a file, without a role that is neither word or an Ignore switch that isn't on. */
export const guideFields = (doc: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(doc).filter(([key, value]) => keeps(key, value)));

const DEFAULT_SIZE = [220, 140] as const;
const traits = (type: string): Partial<Traits> =>
  Object.hasOwn(CARD_TYPES, type) ? Reflect.get(CARD_TYPES, type) : {};

export const sizeOf = (type: string) => traits(type).size ?? DEFAULT_SIZE;
export const labelOf = (type: string) => traits(type).label ?? type;
export const typesWith = (trait: Exclude<keyof Traits, 'label' | 'size' | 'noun'>) =>
  Object.keys(CARD_TYPES).filter(type => traits(type)[trait]);
export const isMeasured = (type: string) => !!traits(type).measured;
export const isTitled = (type: string) => !!traits(type).titled;
export const isNamed = (type: string) => !!traits(type).named;
/** The part a card of this type keeps its own words in, or nothing for a type with none. */
export const wordsKeyOf = (type: string) => traits(type).words;
export const isFromReading = (type: string) => !!traits(type).fromReading;

type Named = { type: string };
const words = (c: Named, k: string) => {
  const v: unknown = Reflect.get(c, k);
  return typeof v === 'string' ? v.trim() : '';
};

// what a person calls a card: its title or its name, else its own words, else its kind. An icon is called by the glyph it
// draws, and a card of a type with neither has only its words.
const calledBy = (type: string) => {
  const own = wordsKeyOf(type),
    kept = own ? [own] : [];
  if (isTitled(type)) return ['title', ...kept];
  if (isNamed(type)) return ['name'];
  return type === 'icon' ? ['icon'] : kept;
};

export function cardName(c: Named) {
  const own = calledBy(c.type)
    .map(k => words(c, k))
    .find(w => w !== '');
  return (own?.split('\n')[0] ?? labelOf(c.type)).slice(0, 40);
}

// "note" or "notes"; a kanban is a collection by type, but people call it a kanban
export function nounOf(c: Named, n: number) {
  const kanban = c.type === 'collection' && Reflect.get(c, 'kanban') === true,
    low = labelOf(c.type).toLowerCase(),
    [one, many] = kanban ? ['kanban', 'kanbans'] : (traits(c.type).noun ?? [low, `${low}s`]);
  return n === 1 ? one : many;
}
