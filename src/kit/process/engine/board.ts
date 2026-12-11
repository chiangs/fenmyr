// src/board.json is the board as a build was sent it: the cards and wires the builder read, in the order it was given
// them, each as the page briefs it. Fenmyr writes it before each build and the builder never changes it, so it says what
// the flow was made from, whatever the flow has become since. It is read here, once, and what isn't one is refused.

// "start" is an arrowhead pointing back at the card the wire is listed on: a hierarchy wire is always listed on its parent
const ARROWS = ['none', 'end', 'both', 'start'] as const;
type Arrow = (typeof ARROWS)[number];
const KINDS = ['flow', 'hierarchy'] as const;
type Kind = (typeof KINDS)[number];

// a wire drawn from a card to another, the way its card lists it, with its kind when it has one
type BriefWire = { to: string; arrow: Arrow; kind?: Kind; label?: string; optional?: true };

// a card's own words (a note's title and body, a checklist's items, a section's name) stay as they were sent, beside the
// parts every card has: its id and type, the section it sits in when it sits in one, and its wires
type BriefCard = { id: string; type: string; in?: string; wires?: BriefWire[]; [words: string]: unknown };

export type BoardBrief = { v: 1; cards: BriefCard[] };

type Raw = Record<string, unknown>;
const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isArrow = (x: unknown): x is Arrow => ARROWS.some(a => a === x);
const isKind = (x: unknown): x is Kind => KINDS.some(k => k === x);
const isText = (x: unknown): x is string => typeof x === 'string' && x !== '';

function readWire(x: unknown): BriefWire | null {
  if (!isRecord(x) || !isText(x.to) || !isArrow(x.arrow)) return null;
  if (x.label !== undefined && typeof x.label !== 'string') return null;
  if (x.optional !== undefined && x.optional !== true) return null;
  if (x.kind !== undefined && !isKind(x.kind)) return null;
  return {
    to: x.to,
    arrow: x.arrow,
    ...(x.kind !== undefined ? { kind: x.kind } : {}),
    ...(x.label !== undefined ? { label: x.label } : {}),
    ...(x.optional ? { optional: true } : {}),
  };
}

function readCard(x: unknown): BriefCard | null {
  if (!isRecord(x) || !isText(x.id) || !isText(x.type)) return null;
  if (x.in !== undefined && !isText(x.in)) return null;
  if (x.wires === undefined) return { ...x, id: x.id, type: x.type };
  if (!Array.isArray(x.wires)) return null;
  const wires = x.wires.map(readWire);
  return wires.every(w => w !== null) ? { ...x, id: x.id, type: x.type, wires } : null;
}

/** A board brief from parsed JSON, or null when it isn't one: not version 1, no list of cards, or a card without its id
 *  and type, with a section that isn't an id, or with a wire that doesn't go to a card with an arrow, a label that is
 *  words and `optional` only when true. */
export function readBoardBrief(x: unknown): BoardBrief | null {
  if (!isRecord(x) || x.v !== 1 || !Array.isArray(x.cards)) return null;
  const cards = x.cards.map(readCard);
  return cards.every(c => c !== null) ? { v: 1, cards } : null;
}
