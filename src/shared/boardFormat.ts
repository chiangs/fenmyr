// The format a board file, a template or a copy was written in, and how an older one is brought up to date. A record with
// no `v` is format 1. Renaming a part of a card is a row in the table below, so a rename adds a line, not code.
import type { CardType } from './cardTypes.ts';

export const BOARD_FORMAT = 2;

// type: the kind of card it applies to, or '*' for every kind
type CardRename = { type: CardType | '*'; from: string; to: string };
type BoardRename = { from: string; to: string };

type Renames = { cards: readonly CardRename[]; board: readonly BoardRename[] };

// What format 1 called each part, in the order the rows apply. A part moves only when its new name is free, and the old name
// is always dropped, so reading a record twice gives what reading it once did. A board row renames a part of the board
// itself, not of a card.
const FORMAT_1_TO_2: Renames = {
  cards: [
    { type: 'link', from: 'desc', to: 'description' },
    { type: 'spotify', from: 'desc', to: 'description' },
  ],
  board: [],
};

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

function rename(record: Record<string, unknown>, from: string, to: string) {
  if (!Object.hasOwn(record, from)) return;
  if (!Object.hasOwn(record, to)) record[to] = record[from];
  delete record[from];
}

// A card as it was written in `format`. A newer one is left as it is, and so is what isn't a card record. Tests pass their
// own rows, so the machinery is proved before a later format gives it more than one.
export function upgradeCard(raw: unknown, format: number, rows: Renames = FORMAT_1_TO_2): unknown {
  if (format >= BOARD_FORMAT || !isObject(raw)) return raw;
  const card = { ...raw };
  for (const row of rows.cards) if (row.type === '*' || row.type === card.type) rename(card, row.from, row.to);
  return card;
}

// A board file as it was written, with its cards and tray and its own parts brought up to date and `v` set. A newer one
// keeps its `v` and every part.
export function upgradeBoard(raw: Record<string, unknown>, rows: Renames = FORMAT_1_TO_2): Record<string, unknown> {
  const format = formatOf(raw);
  if (format >= BOARD_FORMAT) return raw;
  const board: Record<string, unknown> = { ...raw, v: BOARD_FORMAT };
  for (const key of ['cards', 'tray'])
    if (Array.isArray(board[key])) board[key] = board[key].map(c => upgradeCard(c, format, rows));
  for (const row of rows.board) rename(board, row.from, row.to);
  return board;
}
