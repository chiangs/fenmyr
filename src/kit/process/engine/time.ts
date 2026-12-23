import type { Case, Flow, Hours } from './flow.ts';
import { reaches } from './reach.ts';
import { type Outcome, runCase } from './run.ts';
import { certain } from './sooner.ts';
import { applyTries, type Try } from './tries.ts';

// Where a case's time went, as pure functions of a flow and the run of one of its cases: its steps on a timeline, which of
// them ran only because the case was going round again, what each thing that held the case up cost, found by running the case
// again without it, and the send-backs that cost the case nothing because a later step waits for its day all the same. Views
// draw this and Node tests it.

// one visit to a step in a case: when it started and finished, and whether it ran only because the case was going round again
export type Span = { step: string; visit: number; start: Hours; end: Hours; again: boolean };

// - back    a choice sent the case back to a step it had been at: with its path turned off, it goes on with its next choice
// - sooner  a step could start right after an earlier one, as the `sooner` try does it
// - slow    a step took the hours the case gave it, not the step's usual
// `shares` is on a row among the first `MOST` whose saving is the same days as an earlier row's, or lies inside it: the place in
// the list of the first such row. Two rows share when the case run with both changes saves no more than the larger of them
// alone, plus an hour. The list is most saved first, so an earlier row never saves less than a later one.
export type Holdup =
  | { kind: 'back'; move: string; saves: Hours; shares?: number }
  | { kind: 'sooner'; step: string; after: string; saves: Hours; shares?: number }
  | { kind: 'slow'; step: string; usual: Hours; took: Hours; saves: Hours; shares?: number };

/** How many hold-ups there are to show, and so to look for what they share. */
export const MOST = 5;
/** Savings within this many hours of each other are the same days; a row that shares with an earlier one and saves more than
 *  this less is inside it. */
export const HOUR = 1;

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

// the moves of the decisions that sent a case round, in the order it took them, each once
const movesOf = (decisions: Link[]): string[] => [
  ...new Set(decisions.flatMap(d => (d.move === undefined ? [] : [d.move]))),
];

/** The ids of the moves that sent the case round, in the order it took them, each once, whether or not being sent back held it
 *  up and whether or not the move has a choice: each is the move a decision took when the case went back to a step it had
 *  been at. */
export const sentBack = (flow: Flow, o: Outcome): string[] => movesOf(trace(flow, o).decisions);

// the flow a variant of `own` with `tries` made is, or nothing when one of them can't be made
const tried = (own: Flow, ...tries: Try[]): Flow | undefined => {
  const got = applyTries(own, tries);
  return got.ignored.length === 0 ? got.flow : undefined;
};

// the run of `variant`, which has the case as its only one, when it can be set against `base`: it reaches the same end, doesn't
// stop for looping and breaks no rule the case did not break
function comparable(base: Outcome, variant: Flow | undefined): Outcome | undefined {
  const k = variant?.cases[0];
  const run = variant && k && runCase(variant, k);
  if (!run || run.end !== base.end || run.loop !== undefined) return undefined;
  return run.broken.some(rule => !base.broken.includes(rule)) ? undefined : run;
}

// the hours the case saves in `variant`; undefined when it doesn't save any
function savedIn(base: Outcome, variant: Flow | undefined): Hours | undefined {
  const run = comparable(base, variant);
  const saved = run && tick(base.hours - run.hours);
  return saved !== undefined && saved > 0 ? saved : undefined;
}

// the changes a row's saving was worked out with that are tries (a slow step's is the case without its own time for it)
const triesOf = (h: Holdup): Try[] => {
  if (h.kind === 'back') return [{ kind: 'off', move: h.move }];
  return h.kind === 'sooner' ? [{ kind: 'sooner', step: h.step, after: h.after }] : [];
};

/** What held a case up, most saved first and then in the flow's order of steps. Each is the case run again without it, and is
 *  left out when that saves nothing, reaches another end or breaks a rule the case did not break. A case that reaches no end,
 *  or stops for looping, has none. Only the hold-ups the case itself shows are looked for, and only these:
 *  - back: the path each decision that sent the case round took, turned off, when the move has a choice
 *  - sooner: for each step that ran, the earlier step that ran which saves most, the earliest on a tie. It has no `join`,
 *    can't reach itself, is certain once the earlier one is done, and no step between the two sets a field it uses
 *  - slow: a step the case gives its own `takes` above the step's usual, run with the usual
 *  Of the first `MOST`, each is run again with the change of every earlier one in turn, which is at most ten more runs of the
 *  case, to say which saves the same days as an earlier one (`shares`). */
export function holdups(flow: Flow, kase: Case): Holdup[] {
  const own: Flow = { ...flow, cases: [kase] };
  const base = runCase(own, kase);
  if (base.end === undefined || base.loop !== undefined) return [];
  const { links, decisions } = trace(own, base);
  const place = (step: string) => flow.steps.findIndex(s => s.id === step);

  const found: Found[] = [];
  const sent = new Set(movesOf(decisions));
  for (const move of flow.moves.filter(m => m.choice !== undefined && sent.has(m.id))) {
    const hours = savedIn(base, tried(own, { kind: 'off', move: move.id }));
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
      const hours = savedIn(base, tried(own, { kind: 'sooner', step: id, after }));
      if (hours !== undefined && (best === undefined || hours > best.saves)) best = { after, saves: hours };
    }
    if (best)
      found.push({ holdup: { kind: 'sooner', step: id, after: best.after, saves: best.saves }, place: place(id) });
  }

  for (const [id, took] of Object.entries(kase.takes)) {
    const usual = flow.steps.find(s => s.id === id)?.takes;
    if (usual === undefined || took <= usual) continue;
    const takes = Object.fromEntries(Object.entries(kase.takes).filter(([step]) => step !== id));
    const hours = savedIn(base, { ...own, cases: [{ ...kase, takes }] });
    if (hours !== undefined)
      found.push({ holdup: { kind: 'slow', step: id, usual, took, saves: hours }, place: place(id) });
  }

  const sorted = found.toSorted((a, b) => b.holdup.saves - a.holdup.saves || a.place - b.place).map(f => f.holdup);

  // the hours the case saves with the changes of both rows made
  const together = (a: Holdup, b: Holdup): Hours | undefined => {
    const made = tried(own, ...[a, b].flatMap(triesOf));
    const k = made?.cases[0];
    if (!made || !k) return undefined;
    const slow = [a, b].flatMap(h => (h.kind === 'slow' ? [h.step] : []));
    const takes = Object.fromEntries(Object.entries(k.takes).filter(([step]) => !slow.includes(step)));
    return savedIn(base, { ...made, cases: [{ ...k, takes }] });
  };
  return sorted.map((h, i) => {
    if (i >= MOST) return h;
    const shares = sorted.slice(0, i).findIndex(earlier => {
      const both = together(earlier, h);
      return both !== undefined && both <= Math.max(earlier.saves, h.saves) + HOUR;
    });
    return shares < 0 ? h : { ...h, shares };
  });
}

/** A send-back that the day of a later step takes back: without it `step` is reached `sooner` (at hour `reached`) but starts at
 *  the same hour `at`, after waiting for its day, so the case was sent back at no cost in time. */
export type Taken = { move: string; step: string; sooner: Hours; at: Hours; reached: Hours };

// the hour each step last started in a run, and the hour it was reached, which is when it started but for the hours it waited
// for its day
function lastStarts(o: Outcome): Map<string, { at: Hours; reached: Hours }> {
  const last = new Map<string, { at: Hours; reached: Hours }>();
  for (const e of o.events) if (e.kind === 'start') last.set(e.step, { at: e.at, reached: tick(e.at - (e.day ?? 0)) });
  return last;
}

/** For each send-back of the case whose removal saves under an hour, the first step the case reaches sooner without it that
 *  starts at the same hour as its last start in the case as it is, which it does only after waiting for its day. A send-back
 *  with no such step is left out, and so is a case that reaches no end or stops for looping. */
export function takenBack(flow: Flow, kase: Case): Taken[] {
  const own: Flow = { ...flow, cases: [kase] };
  const base = runCase(own, kase);
  if (base.end === undefined || base.loop !== undefined) return [];
  const was = lastStarts(base);
  return sentBack(own, base).flatMap((move): Taken[] => {
    const run = comparable(base, tried(own, { kind: 'off', move }));
    if (!run || tick(base.hours - run.hours) >= HOUR) return [];
    for (const e of run.events) {
      if (e.kind !== 'start') continue;
      const before = was.get(e.step);
      const reached = tick(e.at - (e.day ?? 0));
      if (before && tick(before.at) === tick(e.at) && reached < before.reached)
        return [{ move, step: e.step, sooner: tick(before.reached - reached), at: e.at, reached }];
    }
    return [];
  });
}
