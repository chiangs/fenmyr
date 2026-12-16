// What the review says about a clash (#518): which card, wire or part of the board, which part of it, the words each
// computer has there when they are words, and what the two choices are called. Pure, so Node tests it.
import { cardName, partsOf } from './cardTypes.ts';
import type { KeptClash } from './clashes.ts';
import type { Board } from './model.ts';

export type ClashWords = {
  // what it is about, as a heading: "“Plan” · Body", "A wire · Words", "This board · Name"
  what: string;
  // what happened, in a sentence
  how: string;
  // the words on each side, when the part holds words
  ours?: string;
  theirs?: string;
  // the two choices: this computer's side, and the other computer's
  keep: string;
  take: string;
};

// a card's own place and look, which the parts table doesn't name since no words are in them
const LOOKS: Record<string, string> = {
  x: 'Place',
  y: 'Place',
  w: 'Size',
  h: 'Size',
  color: 'Colour',
  tilt: 'Tilt',
  ord: 'Order',
  '@in': 'Place',
  parent: 'Place',
  onFrame: 'Place',
};
const BOARD_PARTS: Record<string, string> = { name: 'Name', color: 'Colour', tags: 'Tags', bg: 'Background' };
const INSIDE: Record<string, string> = { item: 'An item', column: 'A column', kid: 'A card inside' };

const ROOM = 160;
const words = (v: unknown) =>
  typeof v === 'string' ? (v.length > ROOM ? `${v.slice(0, ROOM - 1).trimEnd()}…` : v) : undefined;

const quoted = (name: string) => `“${name}”`;

function partOf(type: string, key: string) {
  return partsOf(type).find(p => p.key === key || p.also?.includes(key))?.name ?? LOOKS[key] ?? 'Look';
}

type Named = { type: string } & Record<string, unknown>;

/** The card a clash names: on this computer's board, or, gone here, as the other computer's edits would put it back. */
function cardIn(board: Board, clash: KeptClash, id: string): Named | undefined {
  const here = [...board.cards, ...board.tray].find(c => c.id === id);
  if (here) return { ...here };
  const fields = Object.fromEntries(
    clash.take.flatMap(e => (e.path[0] === 'card' && e.path[1] === id && e.path[2] ? [[e.path[2], e.now]] : [])),
  );
  return typeof fields.type === 'string' ? { ...fields, type: fields.type } : undefined;
}

/** What the review says about `clash` on `board`, this computer's version. */
export function clashWords(board: Board, clash: KeptClash): ClashWords {
  const [at = '', a = '', b = ''] = clash.at,
    keep = 'Keep this computer’s',
    take = 'Take the other computer’s';
  const theirs = clash.take.find(e => e.path.join() === clash.at.join())?.now;
  switch (clash.kind) {
    case 'unrelated':
      return {
        what: 'This board',
        how: 'Both computers have this board, with nothing in common since it was made.',
        keep,
        take,
      };
    case 'removedThere':
      return {
        what: 'This board',
        how: 'The other computer took this board out of the project.',
        keep: 'Keep here',
        take: 'Remove here',
      };
    case 'droppedThere':
    case 'droppedHere': {
      const card = at === 'card' ? cardIn(board, clash, a) : undefined,
        name = card ? quoted(cardName(card)) : at === 'wire' ? 'A wire' : 'A card';
      return clash.kind === 'droppedThere'
        ? {
            what: name,
            how: 'The other computer removed it, and this one changed it.',
            keep: 'Keep it',
            take: 'Remove it',
          }
        : {
            what: name,
            how: 'This computer removed it, and the other one changed it.',
            keep: 'Leave it removed',
            take: 'Put it back',
          };
    }
    case 'field':
      break;
    default: {
      const never: never = clash.kind;
      return never;
    }
  }
  const how = 'Both computers changed this.';
  if (at === 'board') {
    const ours = Reflect.get(board, a);
    return {
      what: `This board · ${BOARD_PARTS[a] ?? 'Look'}`,
      how,
      ours: words(ours),
      theirs: words(theirs),
      keep,
      take,
    };
  }
  if (at === 'wire') return { what: `A wire · ${b === 'label' ? 'Words' : 'Look'}`, how, keep, take };
  const card = cardIn(board, clash, a),
    name = card ? quoted(cardName(card)) : 'A card';
  if (at in INSIDE) return { what: `${name} · ${INSIDE[at]}`, how, keep, take };
  const key = b,
    ours = card ? Reflect.get(card, key) : undefined,
    part = card ? partOf(card.type, key) : (LOOKS[key] ?? 'Look');
  return { what: `${name} · ${part}`, how, ours: words(ours), theirs: words(theirs), keep, take };
}
