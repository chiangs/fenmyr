import type { Flow, Move } from './flow.ts';

// An optional move, one a dashed wire on the board makes (`optional: true`, see flow.ts), is taken only by a case that picks
// its choice. What parseFlow refuses of them is here, each said so that the builder can act on it, and so is what the
// views and the engine ask of one.

type Problem = { at: string; what: string };

/** What is wrong with the optional moves among `moves`, each with where it is: one with no choice or with an `if`, two from
 *  one step that the same choice picks, so the second can never be taken, and a step that has an optional move and none
 *  that isn't, so a case that picks no optional move stops there. */
export function optionalProblems(moves: readonly Move[]): Problem[] {
  const optional = moves.filter(m => m.optional === true);
  const problems: Problem[] = [];
  const picked = new Map<string, string>();
  for (const m of optional) {
    const at = `moves.${m.id}`;
    if (m.choice === undefined)
      problems.push({
        at,
        what: 'an optional move needs a "choice": the wire\'s words, or the name of the step or end it leads to',
      });
    if (m.if !== undefined)
      problems.push({
        at,
        what: 'an optional move can\'t have an "if": only a case that picks its choice takes it, so take the "if" off',
      });
    if (m.choice === undefined) continue;
    const key = `${m.from}\n${m.choice}`;
    const first = picked.get(key);
    if (first === undefined) picked.set(key, m.id);
    else
      problems.push({
        at,
        what: `${m.from} already has an optional move picked by "${m.choice}" (${first}), so this one could never be taken: give each optional move from a step its own choice`,
      });
  }
  for (const from of new Set(optional.map(m => m.from)))
    if (from !== '' && !moves.some(m => m.from === from && m.optional !== true))
      problems.push({
        at: `steps.${from}`,
        what: 'has an optional move and no move that isn\'t optional, so a case that takes none of its optional moves stops here: add a move with no "choice" from it, to where such a case goes',
      });
  return problems;
}

/** Whether `choice` at `step` is the choice of an optional move of it. */
export const isOptionalChoice = (flow: Flow, step: string, choice: string | undefined): boolean =>
  choice !== undefined && flow.moves.some(m => m.from === step && m.optional === true && m.choice === choice);

/** Whether a case at `step` can pass its optional moves by and still go on with no choice made. A step that only asks for a
 *  choice besides (Approve or Reject, with an optional Escalate) has a decision to make, so there is nothing to carry on to. */
export const canCarryOn = (flow: Flow, step: string): boolean => {
  const ways = flow.moves.filter(m => m.from === step);
  return ways.some(m => m.optional) && ways.some(m => !m.optional && m.choice === undefined);
};
