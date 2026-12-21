// The format a board file, a template or a copy was written in, and how an older one is brought up to date. A record with
// no `v` is format 1. Renaming a part of a card or of a board, or the id of a kind of card, is a row in the steps below, so
// a rename adds a line, not code.
import type { CardType } from './cardTypes.ts';

// Every kind of card as it was called up to format 8, which is what the rows of the steps name: a step runs on a card as
// it was written in the format before it, so these stay as they are when a kind is renamed. A rename adds the new id to
// CardType and leaves this list alone. The five kinds the format 10 step renames kept their ids through format 9.
type StoredType =
  | 'note'
  | 'todo'
  | 'title'
  | 'image'
  | 'link'
  | 'swatch'
  | 'coll'
  | 'doc'
  | 'canvas'
  | 'shape'
  | 'stamp'
  | 'audio'
  | 'video'
  | 'spotify'
  | 'ink'
  | 'frame'
  | 'section'
  | 'box'
  | 'text'
  | 'icon'
  | 'font'
  | 'vnote'
  | 'path'
  | 'unknown';

// type: the kind of card it applies to, or '*' for every kind. wins: when the card holds both, the old part's words replace
// the new part's, unless they are empty; for a card whose old part was the one drawn and the new one a stray
type CardRename = { type: StoredType | '*'; from: string; to: string; wins?: true };
type BoardRename = { from: string; to: string };
// a kind of card that goes by another id: `from` is what the format before the step calls it, `to` what it is called now
type TypeRename = { from: StoredType; to: CardType };

// board: parts of the board itself, which a template and a copy hold too. sets: parts of the change set that a reply of
// Myra's keeps with its button in a chat, in `chat` and in each of `chats`. types: kinds of card that are given another id,
// wherever a card is held (a board's cards and Unsorted, a template, a copy, a zip); the rows of `cards` in the same step
// still name a card as it was, so they run first. A change set holds only card ids, so a rename of a kind needs no `sets`.
type Renames = {
  cards: readonly CardRename[];
  board: readonly BoardRename[];
  sets?: readonly BoardRename[];
  types?: readonly TypeRename[];
};

// One step per format: STEPS[0] takes format 1 to 2, STEPS[1] takes 2 to 3, and so on. A change to what a part is called
// is a new step, never a row added to a step that has shipped, since a board already saved in that step's format would
// skip it. Within a step the rows apply in order. A part moves only when its new name is free (or the row says it wins),
// and the old name is always dropped, so reading a record twice gives what reading it once did. A board row renames a
// part of the board itself, and so of a template and a copy, which hold the same cards and wires.
const STEPS: readonly Renames[] = [
  // #550: a link's or a Spotify card's note
  {
    cards: [
      { type: 'link', from: 'desc', to: 'description' },
      { type: 'spotify', from: 'desc', to: 'description' },
    ],
    board: [],
  },
  // #550: a note's name, and the words at the top of a checklist, a doc and a canvas, are all their title
  {
    cards: [
      { type: 'note', from: 'name', to: 'title' },
      { type: 'todo', from: 'text', to: 'title' },
      { type: 'doc', from: 'text', to: 'title' },
      { type: 'canvas', from: 'text', to: 'title' },
    ],
    board: [],
  },
  // #550: a colour's name, the words of a section and a collection, are all their name, and an icon's name is its icon.
  // A collection's header was drawn from `text` while Layers renamed `name`, so a collection with both keeps the header's.
  {
    cards: [
      { type: 'swatch', from: 'label', to: 'name', wins: true },
      { type: 'section', from: 'text', to: 'name', wins: true },
      { type: 'coll', from: 'text', to: 'name', wins: true },
      { type: 'icon', from: 'name', to: 'icon' },
    ],
    board: [],
  },
  // #550: the label a person writes on top of a card is its label. A colour's own label became its name in the step
  // before, so a colour in format 1 or 2 ends with both.
  { cards: [{ type: '*', from: 'tagText', to: 'label' }], board: [] },
  // #550: a note's words are its body, as a doc's already were. Nothing has written a body on a note, so the row needs no
  // `wins`.
  { cards: [{ type: 'note', from: 'text', to: 'body' }], board: [] },
  // #550: a font's sample words are its sample, and what a voice memo or a video was written out as is its transcript. A big
  // title, a shape and a text keep their `text`. Nothing has written either new part on a card, so the rows need no `wins`.
  {
    cards: [
      { type: 'font', from: 'text', to: 'sample' },
      { type: 'audio', from: 'text', to: 'transcript' },
      { type: 'video', from: 'text', to: 'transcript' },
    ],
    board: [],
  },
  // #550: the lines between cards are the board's wires, in Unsorted too, and so is what a reply of Myra's added or
  // removed of them. Nothing has written the new names on a board, a template or a copy, so the rows need no `wins`.
  {
    cards: [],
    board: [
      { from: 'links', to: 'wires' },
      { from: 'trayLinks', to: 'trayWires' },
    ],
    sets: [{ from: 'links', to: 'wires' }],
  },
  // #550: four kinds of card go by the name people see: a to-do is a checklist, a coll a collection, a frame a screen and a
  // title a big title. Nothing has stored the new ids, so the rows need no `wins`.
  {
    cards: [],
    board: [],
    types: [
      { from: 'todo', to: 'checklist' },
      { from: 'coll', to: 'collection' },
      { from: 'frame', to: 'screen' },
      { from: 'title', to: 'bigTitle' },
    ],
  },
  // #550: the other five go by the name people see too: a swatch is a colour, an audio a voice memo, an ink a drawing, a
  // vnote a vault note and a path a pen shape. The ids of the step before are still the first four's, so a card is only ever
  // retyped by the row of the step it was written in.
  {
    cards: [],
    board: [],
    types: [
      { from: 'swatch', to: 'colour' },
      { from: 'audio', to: 'voiceMemo' },
      { from: 'ink', to: 'drawing' },
      { from: 'vnote', to: 'vaultNote' },
      { from: 'path', to: 'penShape' },
    ],
  },
  // #518: a card's `src` and `poster`, and a picture in a doc, can be the address of a file beside the boards where it was
  // the picture itself. Nothing is renamed: the host has the files, so it moves the pictures of an older board when it
  // reads one (src/host/oldPictures.ts), and one it can't move stays in the board.
  { cards: [], board: [] },
  // #518: the lists whose order means something carry order keys, and a kanban column and a checklist item an id
  // (orderOnBoard.ts). Nothing is renamed: the arrays keep their order, and the first save gives an older board its keys.
  { cards: [], board: [] },
  // A card made with corners keeps them in `startRadius`, which the selection bar's Corners Reset goes back to. Nothing is
  // renamed: an older card has none, and Reset gives it what a new one of its kind is made with.
  { cards: [], board: [] },
];

export const BOARD_FORMAT = STEPS.length + 1;

// model.ts imports this file, so it can't import its isRecord back
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

// A positive whole number is a format; anything else, including no `v`, is the first.
export function formatOf(record: { v?: unknown }): number {
  const { v } = record;
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : 1;
}

// The format to write a record in: this build's, unless the record came from a newer one, whose own is kept so it isn't
// taken for this one's.
export const writtenFormat = (record: { v?: unknown }) => Math.max(formatOf(record), BOARD_FORMAT);

function rename(record: Record<string, unknown>, { from, to, wins }: { from: string; to: string; wins?: true }) {
  if (!Object.hasOwn(record, from)) return;
  if (!Object.hasOwn(record, to) || (wins && record[from] !== '')) record[to] = record[from];
  delete record[from];
}

// A card as it was written in `format`, taken through each step after it. A current or newer one is left as it is, and so
// is what isn't a card record. Tests pass steps of their own, so the machinery is proved beyond the one step there is.
export function upgradeCard(raw: unknown, format: number, steps: readonly Renames[] = STEPS): unknown {
  if (format > steps.length || !isObject(raw)) return raw;
  const card = { ...raw };
  for (const step of steps.slice(format - 1)) {
    for (const row of step.cards) if (row.type === '*' || row.type === card.type) rename(card, row);
    // found before it is changed, so one row's new id is never taken for another row's old one
    const retyped = step.types?.find(row => row.from === card.type);
    if (retyped) card.type = retyped.to;
  }
  return card;
}

function renamed(record: Record<string, unknown>, rows: readonly BoardRename[]) {
  const copy = { ...record };
  for (const row of rows) rename(copy, row);
  return copy;
}

// a chat message with the change set under each of its buttons taken through `rows`; what is not a message is handed back
function upgradeMsg(msg: unknown, rows: readonly BoardRename[]): unknown {
  if (!isObject(msg) || !Array.isArray(msg.acts)) return msg;
  const acts = msg.acts.map(a =>
    isObject(a) && a.kind === 'changes' && isObject(a.set) ? { ...a, set: renamed(a.set, rows) } : a,
  );
  return { ...msg, acts };
}

// A board file, a template or a copy as it was written, with its cards and tray and its own parts brought up to date and
// `v` set. A newer one keeps its `v` and every part.
export function upgradeBoard(raw: Record<string, unknown>, steps: readonly Renames[] = STEPS): Record<string, unknown> {
  const format = formatOf(raw);
  if (format > steps.length) return raw;
  const board: Record<string, unknown> = { ...raw, v: steps.length + 1 },
    later = steps.slice(format - 1),
    sets = later.flatMap(step => step.sets ?? []);
  for (const key of ['cards', 'tray'])
    if (Array.isArray(board[key])) board[key] = board[key].map(c => upgradeCard(c, format, steps));
  for (const step of later) for (const row of step.board) rename(board, row);
  if (sets.length) {
    if (Array.isArray(board.chat)) board.chat = board.chat.map(m => upgradeMsg(m, sets));
    if (Array.isArray(board.chats))
      board.chats = board.chats.map(c =>
        isObject(c) && Array.isArray(c.msgs) ? { ...c, msgs: c.msgs.map(m => upgradeMsg(m, sets)) } : c,
      );
  }
  return board;
}
