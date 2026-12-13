import type { Flow } from './flow.ts';
import { percent } from './numberWords.ts';
import { sharesAt } from './shares.ts';
import { byTry } from './volume.ts';
import { stepName } from './words.ts';

// The `share` try (tries.ts): how often a choice is made at its step, which a simulation draws its cases' choices by. The
// others at the step make room. A choice nobody gave a share takes what is left, so those follow by themselves; when every
// choice has one they change in proportion, so the step still adds up to 1, and a step with a way on that needs no choice
// leaves what is over to it. A try is a proposal, so a number it sets reads as the person's own: `source: 'control'` and none
// of the cards that said the old one. Pure, and never changes the flow it is given.

export type ShareTry = { kind: 'share'; step: string; choice: string; of: number };

const EPSILON = 1e-6;
const round = (v: number): number => Math.round(v * 1e6) / 1e6;
const norm = (choice: string): string => choice.trim().toLowerCase();
/** Whether two names are the same choice, whatever the case and the spaces round them. */
export const sameChoice = (a: string, b: string): boolean => norm(a) === norm(b);

// a choice's number was said (by a card, a request or a control), and is not what the others leave
const hasShare = (flow: Flow, step: string, choice: string): boolean =>
  flow.moves.some(m => m.from === step && m.choice === choice && m.share !== undefined);

/** `flow` with each choice at `step` given the share in `to`, as the person's own: on every move of the choice that says one,
 *  or on its first when none does, so a choice still has one number. */
export function withShares(flow: Flow, step: string, to: ReadonlyMap<string, number>): Flow {
  const onto = new Set(
    [...to.keys()].flatMap(choice => {
      const group = flow.moves.filter(m => m.from === step && m.choice === choice);
      const said = group.filter(m => m.share !== undefined);
      return said.length > 0 ? said : group.slice(0, 1);
    }),
  );
  const moves = flow.moves.map(m => {
    const of = m.choice === undefined ? undefined : to.get(m.choice);
    return of !== undefined && onto.has(m) && m.from === step ? { ...m, share: { of, ...byTry() } } : m;
  });
  return { ...flow, moves };
}

/** The flow in which the choice is made `of` of the time at the step, or why it can't be. The flow itself when it is already,
 *  so that a try that changes nothing says so. */
export function shareFlow(flow: Flow, t: ShareTry): Flow | string {
  const { step, choice, of } = t;
  if (!flow.steps.some(s => s.id === step)) return `names no step ${step}`;
  const shares = sharesAt(flow, step);
  const own = shares.find(s => s.choice === choice);
  if (!own) return `has no choice “${choice}” at ${stepName(flow, step)}`;
  if (!Number.isFinite(of) || of < 0 || of > 1) return 'needs a share from 0% to 100%';
  if (Math.abs(own.share - of) < EPSILON) return flow;
  const to = new Map([[choice, of]]);
  const others = shares.filter(s => s !== own);
  const fixed = others.filter(s => hasShare(flow, step, s.choice));
  const open = others.filter(s => s.from === 'rest' || s.from === 'even');
  const sum = fixed.reduce((n, s) => n + s.share, 0);
  const room = 1 - of;
  const free = flow.moves.some(m => m.from === step && m.choice === undefined);
  // A choice nobody gave a number takes what the numbers leave, and so does a way on that needs no choice, so the others need
  // to give way only when what they say passes what is left. With neither the step has to add up to 1 and they change in
  // proportion, whether more or less is left.
  const mustAdd = open.length === 0 && !free;
  if (mustAdd ? Math.abs(sum - room) > EPSILON : sum > room + EPSILON) {
    if (fixed.length === 0) return 'is the only choice there, so it is made every time';
    for (const s of fixed) {
      const now = round(sum > 0 ? (s.share * room) / sum : room / fixed.length);
      if (Math.abs(now - s.share) >= EPSILON) to.set(s.choice, now);
    }
  }
  return withShares(flow, step, to);
}

/** Each choice at the step whose share the try changes, with what it was and what it is, the one tried first. Nothing when
 *  the try can't be made. */
export function shareChanges(flow: Flow, t: ShareTry): { choice: string; was: number; now: number; said: boolean }[] {
  const made = shareFlow(flow, t);
  if (typeof made === 'string') return [];
  const [was, now] = [sharesAt(flow, t.step), sharesAt(made, t.step)];
  return now.flatMap(n => {
    const before = was.find(w => w.choice === n.choice)?.share ?? 0;
    return Math.abs(before - n.share) < EPSILON
      ? []
      : [
          {
            choice: n.choice,
            was: before,
            now: n.share,
            said: hasShare(flow, t.step, n.choice) || n.choice === t.choice,
          },
        ];
  });
}

// whether another step has a choice of the same name, which "Decline" is at two steps of the pilots flow
const ambiguous = (flow: Flow, t: ShareTry): boolean =>
  flow.moves.some(m => m.from !== t.step && m.choice !== undefined && sameChoice(m.choice, t.choice));

/** The try in words, with the share it had: "Sent back 15% of the time", "Was 35%". The step is named when another has the same
 *  choice. */
export function shareText(t: ShareTry, flow: Flow): { what: string; was: string } {
  const own = sharesAt(flow, t.step).find(s => s.choice === t.choice);
  const where = ambiguous(flow, t) ? `, after ${stepName(flow, t.step)}` : '';
  return { what: `${t.choice} ${percent(t.of)} of the time${where}`, was: own ? `Was ${percent(own.share)}` : '' };
}

/** The choice at the step of the flow `after` as the try says: made `of` of the time, as the cards can say it to the penny. A
 *  step is tried by its id and by the id of any that stands in for it (the caller's `ids`). */
export function shareMade(t: ShareTry, after: Flow, ids: string[]): boolean {
  return ids.some(id =>
    sharesAt(after, id).some(s => sameChoice(s.choice, t.choice) && Math.abs(s.share - t.of) <= 0.006),
  );
}
