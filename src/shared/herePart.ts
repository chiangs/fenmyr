// A board whose home is a project's repo is kept as two files (#518): what every computer has, in the repo, and what is
// this computer's alone, in Fenmyr's own folder. Joined, they are the board as the page saved it, unknown fields and all,
// so the page never sees the difference. Kept by card id, so a card added or removed on another computer leaves the rest
// in place.
import { boardCopy } from './boardCopy.ts';
import { isRecord } from './model.ts';

/** What a card's copy changed: the fields it took out or marked, put back; the mark it added, taken off. A card this
 *  build couldn't read keeps the card as it was, which the copy cuts the same way. */
type HereCard = { put: Record<string, unknown>; drop?: string[]; original?: HereCard };
type Cards = Record<string, HereCard>;
export type HerePart = { v: 1; board: Record<string, unknown>; cards: Cards; tray: Cards };

const LISTS = ['cards', 'tray'] as const;

// a card without an id, which no card the app makes is, is found again by its place
const keyOf = (card: Record<string, unknown>, i: number) => (typeof card.id === 'string' ? card.id : `#${i}`);

// the copy keeps every value it doesn't change as the same object, so only what differs is compared further
function cardPart(card: Record<string, unknown>, copy: Record<string, unknown>): HereCard | null {
  const put: Record<string, unknown> = {},
    drop = Object.keys(copy).filter(k => !(k in card));
  let original: HereCard | null = null;
  for (const [k, v] of Object.entries(card)) {
    if (k in copy && copy[k] === v) continue;
    const was = copy[k];
    if (k === 'original' && isRecord(v) && isRecord(was)) original = cardPart(v, was);
    else put[k] = v;
  }
  if (!Object.keys(put).length && !drop.length && !original) return null;
  return { put, ...(drop.length ? { drop } : {}), ...(original ? { original } : {}) };
}

/** A board as its repo file holds it, and this computer's part of it. */
export function splitBoard(board: Record<string, unknown>): { copy: Record<string, unknown>; here: HerePart } {
  const copy = boardCopy(board),
    here: HerePart = { v: 1, board: {}, cards: {}, tray: {} };
  for (const [k, v] of Object.entries(board)) if (!(k in copy)) here.board[k] = v;
  for (const list of LISTS) {
    const mine = board[list],
      shared = copy[list];
    if (!Array.isArray(mine) || !Array.isArray(shared)) continue;
    mine.forEach((card: unknown, i) => {
      const cut: unknown = shared[i];
      if (card === cut || !isRecord(card) || !isRecord(cut)) return;
      const part = cardPart(card, cut);
      if (part) here[list][keyOf(card, i)] = part;
    });
  }
  return { copy, here };
}

function readCard(x: unknown): HereCard | null {
  if (!isRecord(x) || !isRecord(x.put)) return null;
  const drop = Array.isArray(x.drop) ? x.drop.filter(k => typeof k === 'string') : [],
    original = readCard(x.original);
  return { put: x.put, ...(drop.length ? { drop } : {}), ...(original ? { original } : {}) };
}

const readCards = (x: unknown): Cards =>
  isRecord(x)
    ? Object.fromEntries(
        Object.entries(x).flatMap(([id, c]) => {
          const card = readCard(c);
          return card ? [[id, card]] : [];
        }),
      )
    : {};

/** This computer's part as read from its file, which may say anything; null when it isn't one. */
function readHere(x: unknown): HerePart | null {
  if (!isRecord(x) || !isRecord(x.board)) return null;
  return { v: 1, board: x.board, cards: readCards(x.cards), tray: readCards(x.tray) };
}

function joined(card: Record<string, unknown>, part: HereCard): Record<string, unknown> {
  const out = { ...card, ...part.put };
  for (const k of part.drop ?? []) delete out[k];
  if (part.original && isRecord(out.original)) out.original = joined(out.original, part.original);
  return out;
}

/** The board from its repo file and this computer's part. A card the part names that the file no longer has is left. */
export function joinBoard(copy: Record<string, unknown>, part: unknown): Record<string, unknown> {
  const here = readHere(part);
  if (!here) return copy;
  const out: Record<string, unknown> = { ...copy, ...here.board };
  for (const list of LISTS) {
    const cards = out[list],
      parts = here[list];
    if (!Array.isArray(cards) || !Object.keys(parts).length) continue;
    out[list] = cards.map((card: unknown, i) => {
      const p = isRecord(card) ? parts[keyOf(card, i)] : undefined;
      return p && isRecord(card) ? joined(card, p) : card;
    });
  }
  return out;
}
