import type { Move, Share } from './flow.ts';
import { percent } from './numberWords.ts';
import { notOne, overOne } from './volume.ts';

// What the other choices at a step do when a control sets how often one is made (numberControls.ts). Where some choice has
// no share it takes what is left, so the others stay as they are and the shares may not pass 1. Where every choice says how
// often, as the cards had them adding up to 1, the ones the person did not set move with the one they did, each keeping its
// proportion to the others, so the step still adds up to 1: they are worked out again from what the cards said each time, so
// the controls can be set in any order and put back one by one. A share that moved is marked `moved`. Pure.

const round = (v: number): number => Math.round(v * 1e9) / 1e9;
const sixth = (v: number): number => Math.round(v * 1e6) / 1e6;

// the moves of each choice at `step`, one list for a choice, in the order of its first move
function groupsAt(moves: readonly Move[], step: string): Move[][] {
  const groups = new Map<string, Move[]>();
  for (const m of moves)
    if (m.from === step && m.choice !== undefined) groups.set(m.choice, [...(groups.get(m.choice) ?? []), m]);
  return [...groups.values()];
}
const shareOf = (g: readonly Move[]): Share | undefined => g.find(m => m.share)?.share;
const sum = (groups: readonly (readonly Move[])[]): number =>
  round(groups.reduce((total, g) => total + (shareOf(g)?.of ?? 0), 0));

/** Whether every choice at `step` of `moves` says how often it is made and they add up to 1, with no move out of the step that
 *  has no choice to take what is left: the steps whose shares move together. */
export function isFull(moves: readonly Move[], step: string): boolean {
  const groups = groupsAt(moves, step);
  const told = groups.filter(g => shareOf(g) !== undefined);
  const taken = groups.every(g => shareOf(g) !== undefined || g.some(m => m.optional === true));
  const left = moves.some(m => m.from === step && m.choice === undefined);
  return told.length >= 2 && taken && !left && !notOne(sum(told));
}

const more = (name: string, total: number): string =>
  `would make the shares of the choices at ${name} add up to ${percent(total)}, more than 100%: lower another choice first`;

/** `moves`, which hold the control just set at `step`, with the other choices there made to follow it, or why it can't be:
 *  the shares passing 1, or a step whose choices are all set by the person adding up to less than 1. `was` is the moves
 *  before any control, which say what each choice was. */
export function settle(moves: readonly Move[], was: readonly Move[], step: string, name: string): Move[] | string {
  const before = new Map(was.map(m => [m.id, m]));
  // what moved is worked out again from what the cards said, so only the controls are held
  const base = moves.map((m): Move => {
    if (m.from !== step || m.share?.source !== 'moved') return m;
    const { share: _moved, ...rest } = m;
    const said = before.get(m.id)?.share;
    return said ? { ...rest, share: said } : rest;
  });
  const groups = groupsAt(base, step);
  const total = sum(groups);
  const open = groups.some(g => shareOf(g) === undefined && !g.some(m => m.optional === true));
  if (!isFull(was, step) || open) return overOne(total) ? more(name, total) : base;
  const held = groups.filter(g => g.some(m => m.share?.source === 'control'));
  const heldTotal = sum(held);
  if (overOne(heldTotal)) return more(name, heldTotal);
  const free = groups.filter(g => !held.includes(g) && shareOf(g) !== undefined);
  if (free.length === 0)
    return notOne(heldTotal)
      ? `would leave the shares of the choices at ${name} adding up to ${percent(heldTotal)}, not 100%: change another choice there too`
      : base;
  const left = Math.max(0, round(1 - heldTotal));
  const weights = free.map(g => shareOf(g)?.of ?? 0);
  const all = weights.reduce((a, b) => a + b, 0);
  const parts = weights.map(w => sixth(all > 0 ? (left * w) / all : left / free.length));
  // the rounding is given to the largest, so they add up to what is left
  const biggest = parts.indexOf(Math.max(...parts));
  parts[biggest] = sixth((parts[biggest] ?? 0) + left - parts.reduce((a, b) => a + b, 0));
  const moved = new Map<string, number>();
  free.forEach((g, i) => {
    const to = parts[i] ?? 0;
    if (Math.abs(to - (weights[i] ?? 0)) > 1e-9) for (const m of g) if (m.share) moved.set(m.id, to);
  });
  return base.map(m => {
    const to = moved.get(m.id);
    return to === undefined || !m.share ? m : { ...m, share: { ...m.share, of: to, source: 'moved' } };
  });
}

/** `moves` with the controls that changed nothing taken off: at a step whose shares move together, a share the person set to
 *  what it was is held where it is while another is set, but when every one they set is what it was, nothing is changed. */
export function tidy(moves: Move[], was: readonly Move[]): Move[] {
  const before = new Map(was.map(m => [m.id, m]));
  const steps = new Set(moves.flatMap(m => (m.share?.source === 'control' ? [m.from] : [])));
  const same = new Set(
    [...steps].filter(step =>
      groupsAt(moves, step)
        .filter(g => g.some(m => m.share?.source === 'control'))
        .every(g => g.every(m => m.share === undefined || before.get(m.id)?.share?.of === m.share.of)),
    ),
  );
  if (same.size === 0) return moves;
  return moves.map(m => {
    const said = before.get(m.id);
    return same.has(m.from) && said && m.share?.source === 'control' && isFull(was, m.from) ? said : m;
  });
}
