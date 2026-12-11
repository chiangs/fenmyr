import type { Wire } from './model.ts';
import { arrowOf, setArrow } from './wireArrow.ts';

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
