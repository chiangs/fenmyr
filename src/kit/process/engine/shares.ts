import type { Flow, Move, Share } from './flow.ts';
import { notOne, overOne } from './volume.ts';

// How often each choice at a step is made, as a simulation draws it. A choice belongs to the step, not to a move: several
// moves of a step may have one choice with different conditions, and then one of them carries its share or all carry the
// same number. What parseFlow refuses of the shares is here, each said so that the builder can act on it, and so is what
// sharesAt makes of the ones nobody said. Pure.

type Problem = { at: string; what: string };

/** Where a choice's share is from: `control` one the person set with a control, `cards` a number the cards said, `request`
 *  one the person gave in a request that no card says, `guess` one with none of them behind it, `rest` the only choice with
 *  none given getting what the others leave, and `even` several with none given sharing that evenly. A guess and `even` are
 *  guesses. */
export type ShareFrom = 'control' | 'cards' | 'request' | 'guess' | 'rest' | 'even';
export type ChoiceShare = { choice: string; share: number; from: ShareFrom; cards: string[] };

type Group = { choice: string; optional: boolean; says: { move: string; share: Share }[] };

const round = (v: number): number => Math.round(v * 1e9) / 1e9;
const total = (groups: Group[]): number => round(groups.reduce((sum, g) => sum + (g.says[0]?.share.of ?? 0), 0));
const unique = (list: string[]): string[] => [...new Set(list)];

/** What the shares said for the choices of the moves out of `step` add up to, the number each choice said once. */
export const saidAt = (moves: readonly Move[], step: string): number => total(choicesOf(moves, step));
/** The share said for the choice of `move`, which its moves carry as one number: the first of them that says one. */
export const saidFor = (moves: readonly Move[], move: Move): Share | undefined =>
  choicesOf(moves, move.from).find(g => g.choice === move.choice)?.says[0]?.share;

// each choice of the moves from `step`, once, in the order its first move is listed
function choicesOf(moves: readonly Move[], step: string): Group[] {
  const groups = new Map<string, Group>();
  for (const m of moves) {
    if (m.from !== step || m.choice === undefined) continue;
    const group = groups.get(m.choice) ?? { choice: m.choice, optional: false, says: [] };
    if (m.optional === true) group.optional = true;
    if (m.share) group.says.push({ move: m.id, share: m.share });
    groups.set(m.choice, group);
  }
  return [...groups.values()];
}

/** What is wrong with the shares of the choices at each step of `moves`, each with where it is: a choice whose moves carry
 *  different numbers, shares that add up to more than 1, and shares that all say how often and don't add up to 1 when no
 *  move leaves the step without a choice to take what is left. */
export function shareProblems(moves: readonly Move[]): Problem[] {
  const problems: Problem[] = [];
  for (const step of new Set(moves.flatMap(m => (m.from !== '' && m.choice !== undefined ? [m.from] : [])))) {
    const at = `steps.${step}`;
    const groups = choicesOf(moves, step);
    for (const g of groups)
      if (new Set(g.says.map(s => s.share.of)).size > 1)
        problems.push({
          at,
          what: `the moves for "${g.choice}" carry different shares (${g.says.map(s => `${s.move} says ${s.share.of}`).join(', ')}): a choice has one share, so make them the same, or put it on one of them`,
        });
    const sum = total(groups);
    const told = groups.some(g => g.says[0] !== undefined);
    const taken = groups.every(g => g.says[0] !== undefined || g.optional);
    const rest = moves.some(m => m.from === step && m.choice === undefined);
    if (overOne(sum)) problems.push({ at, what: `the shares of its choices add up to ${sum}, more than 1: lower one` });
    else if (told && taken && !rest && notOne(sum))
      problems.push({
        at,
        what: `every choice has a share and they add up to ${sum}, not 1: change one so that they do, or leave one without a share to take what is left`,
      });
  }
  return problems;
}

/** Each choice at `step`, in the order of its moves, with how often it is made. A share nobody said is what the said ones
 *  leave: all of it for the only such choice, an equal part of it for each of several. An optional choice nobody gave a
 *  share to is made by none, and is not among the several. */
export function sharesAt(flow: Flow, step: string): ChoiceShare[] {
  const groups = choicesOf(flow.moves, step);
  const left = Math.max(0, round(1 - total(groups)));
  const open = groups.filter(g => g.says[0] === undefined && !g.optional).length;
  return groups.map((g): ChoiceShare => {
    const said = g.says[0];
    if (said) {
      const cards = unique(g.says.flatMap(s => s.share.cards));
      const sources = g.says.map(s => s.share.source);
      const from = sources.includes('control')
        ? 'control'
        : cards.length > 0
          ? 'cards'
          : sources.includes('request')
            ? 'request'
            : 'guess';
      return { choice: g.choice, share: said.share.of, from, cards };
    }
    if (g.optional) return { choice: g.choice, share: 0, from: 'guess', cards: [] };
    return open === 1
      ? { choice: g.choice, share: left, from: 'rest', cards: [] }
      : { choice: g.choice, share: left / open, from: 'even', cards: [] };
  });
}
