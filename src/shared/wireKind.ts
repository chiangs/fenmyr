import type { Wire } from './model.ts';
import { type Arrow, arrowOf, setArrow } from './wireArrow.ts';

// What sort of connection a wire is: Flow (goes next), Hierarchy (is part of) or Plain (relates to). A wire stores it as
// `kind`, absent for plain, so a board saved before wires had a kind opens unchanged. A kind this build doesn't know is
// kept as it was, so a newer build's kind survives a save here, and reads as plain.
export type Kind = 'flow' | 'hierarchy' | 'plain';
export const KINDS: readonly Kind[] = ['flow', 'hierarchy', 'plain'];

export const isKind = (x: unknown): x is Kind => KINDS.some(k => k === x);

export const kindOf = (l: Pick<Wire, 'kind'>): Kind => (l.kind === 'flow' || l.kind === 'hierarchy' ? l.kind : 'plain');

/** Sets l's kind (plain deletes the field) and the look that goes with it: hierarchy makes it angled, flow gives it an
 *  arrowhead at b when it has none, plain changes no look. */
export function applyKind(l: Wire, k: Kind) {
  if (k === 'plain') delete l.kind;
  else l.kind = k;
  if (k === 'hierarchy') l.angled = true;
  if (k === 'flow' && arrowOf(l) === 'none') setArrow(l, 'end');
}

/** Where a wire's arrowheads are as listed: Arrow's values, and 'start', an arrowhead at a only, which only a Hierarchy
 *  wire listed parent first can show (one drawn from the child up, pointing at the parent). */
export type Heads = Arrow | 'start';
export type Listed = { wire: Wire; a: string; b: string; heads: Heads };

// a card's tops are rarely exactly level, so two within this of each other are one row
const LEVEL = 20;

/** A wire as Myra and the builder read it: a Hierarchy wire runs from its parent, the card higher up, or further left
 *  when their tops are within 20 px, whichever end it was drawn from. Any other wire, or one whose cards have no place,
 *  is listed as drawn. */
export function parentFirst(l: Wire, placeOf: (id: string) => { x: number; y: number } | undefined): Listed {
  const heads = arrowOf(l),
    asDrawn = { wire: l, a: l.a, b: l.b, heads };
  if (kindOf(l) !== 'hierarchy') return asDrawn;
  const pa = placeOf(l.a),
    pb = placeOf(l.b);
  if (!pa || !pb) return asDrawn;
  const bIsParent = pb.y < pa.y - LEVEL || (Math.abs(pb.y - pa.y) <= LEVEL && pb.x < pa.x);
  return bIsParent ? { wire: l, a: l.b, b: l.a, heads: heads === 'end' ? 'start' : heads } : asDrawn;
}
