// What the trial's boards share. A board is written as lists of what its cards say, each under a key, and this gives each
// card its id and its place. The ids look like the app's own, since copying one exactly is part of what a model is tried
// on, and are the same in every run.
import { createHash } from 'node:crypto';
import { BOARD_FORMAT } from '../../src/shared/boardFormat.ts';
import type { Card, StoredBoard, Wire } from '../../src/shared/model.ts';

export type Said = readonly [key: string, title: string, body?: string];
type Group = { key: string; name: string; notes: readonly Said[]; cols: number };
type Place = { x: number; y: number };

const NOTE = { w: 220, h: 140 };
const GAP = 30;
// a collection's own edges: its sides, the name above its cards and the space between them
const SIDE = 14;
const NAME = 66;
const WITHIN = 12;
const COLOURS = ['butter', 'mint', 'sky', 'peach', 'lilac'];

/** The id a card of a board has, by its key. */
export const idOf = (board: string, key: string) =>
  BigInt(`0x${createHash('sha256').update(`${board}/${key}`).digest('hex').slice(0, 16)}`)
    .toString(36)
    .slice(-8);

/** Notes in rows, in the order of their ids, which is no order at all. The lists are written one subject after another, and a
 *  model told to sort them by what they are about would otherwise only have to cut the board into pieces. */
export function notes(board: string, said: readonly Said[], { x, y }: Place, cols: number): Card[] {
  const mixed = [...said].sort(([a], [b]) => (idOf(board, a) < idOf(board, b) ? -1 : 1));
  return mixed.map(([key, title, body], i) => ({
    id: idOf(board, key),
    type: 'note',
    x: x + (i % cols) * (NOTE.w + GAP),
    y: y + Math.floor(i / cols) * (NOTE.h + GAP),
    ...NOTE,
    // by its id, so that no pattern in the colours gives away what a card is about
    color: COLOURS[Number.parseInt(idOf(board, key), 36) % COLOURS.length],
    title,
    ...(body ? { body } : {}),
  }));
}

/** A group and the notes in it, in columns. */
export function group(board: string, { key, name, notes: said, cols }: Group, { x, y }: Place): Card[] {
  const kids = notes(board, said, { x: 0, y: 0 }, cols).map((c, i) => ({
      ...c,
      x: x + SIDE + (i % cols) * (NOTE.w + WITHIN),
      y: y + NAME + Math.floor(i / cols) * (NOTE.h + WITHIN),
    })),
    rows = Math.ceil(said.length / cols);
  return [
    {
      id: idOf(board, key),
      type: 'collection',
      x,
      y,
      w: 2 * SIDE + cols * NOTE.w + (cols - 1) * WITHIN,
      h: NAME + rows * NOTE.h + (rows - 1) * WITHIN + SIDE,
      color: 'white',
      name,
      cols,
      kids: kids.map(c => c.id),
    },
    ...kids,
  ];
}

export function checklist(board: string, key: string, title: string, items: readonly string[], at: Place): Card {
  return {
    id: idOf(board, key),
    type: 'checklist',
    ...at,
    w: 240,
    h: 60 + items.length * 28,
    color: 'white',
    title,
    items: items.map((t, i) => ({ t, id: idOf(board, `${key}/${i}`) })),
  };
}

/** Wires from one card to another, each given by the keys of its ends. */
export const wires = (board: string, pairs: readonly (readonly [from: string, to: string])[]): Wire[] =>
  pairs.map(([a, b]) => ({ id: idOf(board, `${a}>${b}`), a: idOf(board, a), b: idOf(board, b), arrow: true }));

export const stored = (id: string, name: string, cards: Card[], joined: Wire[] = []): StoredBoard => ({
  id: `trial-${id}`,
  v: BOARD_FORMAT,
  name,
  cards,
  wires: joined,
  tray: [],
});
