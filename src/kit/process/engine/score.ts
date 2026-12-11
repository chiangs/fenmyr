import type { Flow, Hours } from './flow.ts';
import type { Outcome } from './run.ts';

// How a process did on its cases, and how one version of it did against another on the same cases, as pure functions of a
// flow and the runs of its cases, so the panel can draw them and Node can test them. A flow's runs are in the order of its
// cases: runs[i] is the run of flow.cases[i].

// Hours are kept to the millionth, as the engine keeps them.
const tick = (h: Hours): Hours => Math.round(h * 1e6) / 1e6;

// - typical: the middle of the hours the runs that reached an end took (the mean of the two middle ones when there is no
//   one middle), 0 when none did
// - handovers: the moves a case takes from a step to a step done by someone else, averaged over the runs. A move to
//   several steps counts each that someone else does, as the Roles view's handsOff does
// - silence: for the person who does the first step, the longest time in a case, from hour 0 to its end, without a message
//   to them, the longest over the cases
// - breaks: the rules broken, counted for each case, summed over the runs
export type Score = { typical: Hours; handovers: number; silence: { person: string; hours: Hours }; breaks: number };

export function scoreOf(flow: Flow, runs: Outcome[]): Score {
  return {
    typical: typical(runs),
    handovers: handovers(flow, runs),
    silence: silence(flow, runs),
    breaks: runs.reduce((n, o) => n + o.broken.length, 0),
  };
}

function typical(runs: Outcome[]): Hours {
  const took = runs.flatMap(o => (o.end === undefined ? [] : [o.hours])).toSorted((a, b) => a - b);
  const low = took.at(Math.ceil(took.length / 2) - 1) ?? 0;
  const high = took.at(Math.floor(took.length / 2)) ?? 0;
  return tick((low + high) / 2);
}

function handovers(flow: Flow, runs: Outcome[]): number {
  const by = new Map(flow.steps.map(s => [s.id, s.by]));
  const moves = new Map(flow.moves.map(m => [m.id, m]));
  let handed = 0;
  for (const o of runs)
    for (const e of o.events) {
      const m = e.kind === 'move' ? moves.get(e.move) : undefined;
      handed += m?.to.filter(to => by.has(to) && by.get(to) !== by.get(m.from)).length ?? 0;
    }
  return handed / Math.max(runs.length, 1);
}

function silence(flow: Flow, runs: Outcome[]): Score['silence'] {
  const person = flow.steps[0]?.by ?? '';
  let longest = 0;
  for (const o of runs) {
    let last = 0;
    for (const e of o.events) {
      if (e.kind !== 'message' || e.to !== person) continue;
      longest = Math.max(longest, e.at - last);
      last = e.at;
    }
    longest = Math.max(longest, o.hours - last);
  }
  return { person, hours: tick(longest) };
}

// - stops: the case reached an end before and now stops short of one, which says more than any rule it breaks on the way
// - holds: no rule is broken, before or after
// - still-breaks: a rule is broken after, all of them broken before too (`rules` are those)
// - now-breaks: a rule is broken after that was not before (`rules` are the new ones)
// - no-longer-breaks: rules were broken before and none is now (`rules` are those)
export type CaseChange = {
  kase: string;
  before: Outcome;
  after: Outcome;
  check: 'stops' | 'holds' | 'still-breaks' | 'now-breaks' | 'no-longer-breaks';
  rules: string[];
};

// Each case both versions have, by its id and in the order of the later version, with what each run did and what changed
// in the rules it broke. A case in only one of them is left out.
export function compareRuns(
  before: { flow: Flow; runs: Outcome[] },
  after: { flow: Flow; runs: Outcome[] },
): CaseChange[] {
  return after.flow.cases.flatMap((k, i): CaseChange[] => {
    const j = before.flow.cases.findIndex(x => x.id === k.id);
    const was = j < 0 ? undefined : before.runs[j];
    const now = after.runs[i];
    if (!(was && now)) return [];
    const stops = was.end !== undefined && now.end === undefined;
    return [
      {
        kase: k.id,
        before: was,
        after: now,
        ...(stops ? { check: 'stops', rules: [] } : checked(was.broken, now.broken)),
      },
    ];
  });
}

function checked(was: string[], now: string[]): Pick<CaseChange, 'check' | 'rules'> {
  const added = now.filter(r => !was.includes(r));
  if (added.length > 0) return { check: 'now-breaks', rules: added };
  if (now.length > 0) return { check: 'still-breaks', rules: now };
  if (was.length > 0) return { check: 'no-longer-breaks', rules: was };
  return { check: 'holds', rules: [] };
}

// The rules a case breaks that it did not break before, each once, in the order the cases come: where a change puts the
// process against its own rules
export const newBreaks = (changes: CaseChange[]): string[] => [
  ...new Set(changes.filter(c => c.check === 'now-breaks').flatMap(c => c.rules)),
];
