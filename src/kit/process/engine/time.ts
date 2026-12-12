import type { Case, Flow, Hours } from './flow.ts';
import { reaches } from './reach.ts';
import { type Outcome, runCase } from './run.ts';
import { certain } from './sooner.ts';
import { applyTries, type Try } from './tries.ts';

// Where a case's time went, as pure functions of a flow and the run of one of its cases: its steps on a timeline, which of
// them ran only because the case was going round again, and what each thing that held the case up cost, found by running the
// case again without it. Views draw this and Node tests it.

// one visit to a step in a case: when it started and finished, and whether it ran only because the case was going round again
export type Span = { step: string; visit: number; start: Hours; end: Hours; again: boolean };

// - back    a choice sent the case back to a step it had been at: with its path turned off, it goes on with its next choice
// - sooner  a step could start right after an earlier one, as the `sooner` try does it
// - slow    a step took the hours the case gave it, not the step's usual
export type Holdup =
  | { kind: 'back'; move: string; saves: Hours }
  | { kind: 'sooner'; step: string; after: string; saves: Hours }
  | { kind: 'slow'; step: string; usual: Hours; took: Hours; saves: Hours };

// Hours are kept to the millionth, as the engine keeps them.
const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;

// A span with the span whose move led to it, and the move it took itself when it finished
type Link = { span: Span; cause: Link | undefined; move: string | undefined };

// the spans that led to `link` by their causes, oldest first: from `before` when it is one of them, else from the first
function lineage(link: Link, before: Link | undefined): Link[] {
  const chain: Link[] = [];
  for (let l: Link | undefined = link; l; l = l.cause) {
    chain.unshift(l);
    if (l === before) break;
  }
  return chain;
}

// The spans of a run in the order they started. A step can be active twice at once, so a finish is paired with the earliest
// start of its step still open, and the run's events carry no visit, so the starts of a step are counted. A move follows its
// step's finish; the step it leads to is caused by that span, and a step that waits for all (`join`) keeps the last move into
// it. A span still open when the run stopped, which only a case stopped for looping has, ends where the run does.
//
// A step reached again is going round. Of the spans from its visit before to the one before the revisit, the last whose step
// has more than one move out is the decision that sent the case round (the first span when none has); what comes after it,
// the revisit with it, is `again`. The decision is not: the check that sent the case back was going to happen anyway. When
// the visit before is not among the revisit's causes (the step was on another branch of a fork), the spans from the start
// of the case stand in for it, and without a decision among them nothing went round, so nothing is marked.
function trace(flow: Flow, o: Outcome): { links: Link[]; decisions: Link[] } {
  const links: Link[] = [];
  const open = new Map<string, Link[]>();
  const waiting = new Map<string, Link[]>();
  const starts = new Map<string, number>();
  const joins = new Set(flow.steps.filter(s => s.join).map(s => s.id));
  const moves = new Map(flow.moves.map(m => [m.id, m]));
  let finished: Link | undefined;
  for (const e of o.events) {
    if (e.kind === 'start') {
      const visit = (starts.get(e.step) ?? 0) + 1;
      starts.set(e.step, visit);
      const link: Link = {
        span: { step: e.step, visit, start: e.at, end: o.hours, again: false },
        cause: waiting.get(e.step)?.shift(),
        move: undefined,
      };
      links.push(link);
      open.set(e.step, [...(open.get(e.step) ?? []), link]);
    } else if (e.kind === 'finish') {
      finished = open.get(e.step)?.shift();
      if (finished) finished.span.end = e.at;
    } else if (e.kind === 'move' && finished) {
      finished.move = e.move;
      for (const to of moves.get(e.move)?.to ?? []) {
        if (!flow.steps.some(s => s.id === to)) continue;
        const causes = waiting.get(to) ?? [];
        if (joins.has(to) && causes.length > 0) causes[causes.length - 1] = finished;
        else causes.push(finished);
        waiting.set(to, causes);
      }
    }
  }
  const forks = (link: Link) => flow.moves.filter(m => m.from === link.span.step).length > 1;
  const decisions: Link[] = [];
  for (const link of links) {
    if (link.span.visit < 2) continue;
    const before = links.find(l => l.span.step === link.span.step && l.span.visit === link.span.visit - 1);
    const chain = lineage(link, before);
    const forked = chain.slice(0, -1).findLastIndex(forks);
    const at = forked < 0 && chain[0] === before ? 0 : forked;
    const decision = at < 0 ? undefined : chain[at];
    if (!decision) continue;
    decisions.push(decision);
    for (const again of chain.slice(at + 1)) again.span.again = true;
  }
  return { links, decisions };
}

/** The spans of a case's run in the order they started, each marked when it ran only because the case was going round again. */
export function spansOf(flow: Flow, o: Outcome): Span[] {
  return trace(flow, o).links.map(l => l.span);
}

/** The longest span, the earliest on a tie; undefined when there are none. */
export function longest(spans: Span[]): Span | undefined {
  return spans.reduce<Span | undefined>(
    (best, s) => (!best || s.end - s.start > best.end - best.start ? s : best),
    undefined,
  );
}

type Found = { holdup: Holdup; place: number };

/** What held a case up, most saved first and then in the flow's order of steps. Each is the case run again without it, and is
 *  left out when that saves nothing, reaches another end or breaks a rule the case did not break. A case that reaches no end,
 *  or stops for looping, has none. Only the hold-ups the case itself shows are looked for, and only these:
 *  - back: the path each decision that sent the case round took, turned off, when the move has a choice
 *  - sooner: for each step that ran, the earlier step that ran which saves most, the earliest on a tie. It has no `join`,
 *    can't reach itself, is certain once the earlier one is done, and no step between the two sets a field it uses
 *  - slow: a step the case gives its own `takes` above the step's usual, run with the usual */
export function holdups(flow: Flow, kase: Case): Holdup[] {
  const own: Flow = { ...flow, cases: [kase] };
  const base = runCase(own, kase);
  if (base.end === undefined || base.loop !== undefined) return [];
  const { links, decisions } = trace(own, base);
  const place = (step: string) => flow.steps.findIndex(s => s.id === step);

  // the hours the case saves in `variant`, which has the case as its only one; undefined when it doesn't save any
  const saves = (variant: Flow | undefined): Hours | undefined => {
    const k = variant?.cases[0];
    const run = variant && k && runCase(variant, k);
    if (!run || run.end !== base.end || run.loop !== undefined) return undefined;
    if (run.broken.some(rule => !base.broken.includes(rule))) return undefined;
    const saved = tick(base.hours - run.hours);
    return saved > 0 ? saved : undefined;
  };
  const tried = (...tries: Try[]): Flow | undefined => {
    const got = applyTries(own, tries);
    return got.ignored.length === 0 ? got.flow : undefined;
  };

  const found: Found[] = [];
  const sentBack = new Set(decisions.flatMap(d => (d.move === undefined ? [] : [d.move])));
  for (const move of flow.moves.filter(m => m.choice !== undefined && sentBack.has(m.id))) {
    const hours = saves(tried({ kind: 'off', move: move.id }));
    if (hours !== undefined)
      found.push({ holdup: { kind: 'back', move: move.id, saves: hours }, place: place(move.from) });
  }

  const ran = [...new Set(links.map(l => l.span.step))];
  for (const [i, id] of ran.entries()) {
    const step = flow.steps.find(s => s.id === id);
    if (!step || step.join || reaches(flow, id, id)) continue;
    let best: { after: string; saves: Hours } | undefined;
    for (const after of ran.slice(0, i)) {
      const between = flow.steps.some(
        s =>
          s.id !== after &&
          s.id !== id &&
          reaches(flow, after, s.id) &&
          reaches(flow, s.id, id) &&
          Object.keys(s.sets).some(field => step.uses.includes(field)),
      );
      if (between || !certain(flow, after, id)) continue;
      const hours = saves(tried({ kind: 'sooner', step: id, after }));
      if (hours !== undefined && (best === undefined || hours > best.saves)) best = { after, saves: hours };
    }
    if (best)
      found.push({ holdup: { kind: 'sooner', step: id, after: best.after, saves: best.saves }, place: place(id) });
  }

  for (const [id, took] of Object.entries(kase.takes)) {
    const usual = flow.steps.find(s => s.id === id)?.takes;
    if (usual === undefined || took <= usual) continue;
    const takes = Object.fromEntries(Object.entries(kase.takes).filter(([step]) => step !== id));
    const hours = saves({ ...own, cases: [{ ...kase, takes }] });
    if (hours !== undefined)
      found.push({ holdup: { kind: 'slow', step: id, usual, took, saves: hours }, place: place(id) });
  }

  return found.toSorted((a, b) => b.holdup.saves - a.holdup.saves || a.place - b.place).map(f => f.holdup);
}
