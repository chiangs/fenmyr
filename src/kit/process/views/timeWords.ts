import { hoursText } from '../engine/cond.ts';
import type { Case, Flow, Hours } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { HOUR, type Holdup, holdups, longest, MOST, type Span, spansOf, takenBack } from '../engine/time.ts';
import type { Try } from '../engine/tries.ts';
import { overCap, personName, stepName, targetName } from '../engine/words.ts';
import { andList } from './roleWords.ts';
import { spanPieces, spanWork, splitWords, workCell, workingLine } from './workWords.ts';

// What the Time view says of one case: its headline, its steps as rows of bars with the words each bar carries, the hold-ups it
// would save the most by leaving out, and the send-backs a later step's day takes back. Pure, so Node can read it without
// drawing anything.

// `work` is the hours of the visit someone works on, and none for a step that doesn't say (workWords.ts); `pieces` are when
// that work is done, from an hour to a later one, so that the time between them, outside working hours, reads as a pause
type Bar = Span & { words: string; work?: Hours; pieces?: [Hours, Hours][] };
export type Lane = { step: string; name: string; who: string; bars: Bar[] };
// one visit to a step, as a row of the table that has the chart's facts
type Fact = { name: string; who: string; time: string; starts: string; finishes: string; took: string; work: string };
// `fix` is the very change the saving was worked out with, so trying it takes off what the row says (a slow step has none),
// with the words on its button and the name a screen reader gives it, which starts with those words, so voice control finds
// the button by them, and says which step or path
export type Saving = { what: string; happened: string; saves: string; fix?: { try: Try; label: string; name: string } };

export type CaseTime = {
  headline: string;
  // "Took 14.3 days", and with changes tried or an earlier version compared with "Took 4.8 days, was 14.3 days". A case
  // that stops short says when it stopped, since a short time there is no time saved
  took: string;
  // the hours the timeline runs to
  hours: Hours;
  // how much of its time someone is working on it, and none when the flow says nothing of work, whose bars and table then
  // read as they always did
  working?: string;
  lanes: Lane[];
  facts: Fact[];
  // at most five, most saved first; none when the case has none or stops short of an end
  savings: Saving[];
  // a line for each send-back that costs the case nothing because a later step waits for its day all the same, which is no
  // row of the table since it saves nothing
  taken: string[];
};

// A case is told in days, or in hours when it is under two days long, to a tenth, so it reads the same at any length.
type Unit = 'hours' | 'days';
const unitOf = (hours: Hours): Unit => (hours < 48 ? 'hours' : 'days');
const figure = (h: Hours, unit: Unit): number => Math.round((unit === 'days' ? h / 24 : h) * 10) / 10;
const quantity = (n: number, unit: Unit): string => `${n} ${n === 1 ? unit.slice(0, -1) : unit}`;
// a saving shows at least a tenth, not a nought
const saved = (h: Hours, unit: Unit): number => Math.max(0.1, figure(h, unit));

const SAME = 1e-6;

/** The case that takes longest, the first on a tie; undefined with no cases. */
export function longestCase(flow: Flow, runs: Outcome[]): string | undefined {
  let best: { id: string; hours: Hours } | undefined;
  for (const [i, k] of flow.cases.entries()) {
    const hours = runs[i]?.hours;
    if (hours !== undefined && (best === undefined || hours > best.hours)) best = { id: k.id, hours };
  }
  return best?.id;
}

/** The step a case sent back goes to, by id: it had been at it, so it is the move's end it came to twice, the one it was sent
 *  to first. */
export function sentBackStep(flow: Flow, move: string, spans: Span[]): string {
  const m = flow.moves.find(x => x.id === move);
  const visits = (id: string) => spans.filter(s => s.step === id).length;
  const ends = m ? [...m.to, m.from] : [];
  return ends.find(id => visits(id) > 1) ?? ends[0] ?? move;
}
const sentBackTo = (flow: Flow, move: string, spans: Span[]): string => stepName(flow, sentBackStep(flow, move, spans));

// what a send-back is called: the step the case was sent back to, and when another of the rows the case shows is a send-back
// to the same step, the step that sent it back too, so that no two rows are called the same
function backName(flow: Flow, h: Extract<Holdup, { kind: 'back' }>, found: Holdup[], spans: Span[]): string {
  const to = sentBackStep(flow, h.move, spans);
  const alike = found.slice(0, MOST).filter(o => o.kind === 'back' && sentBackStep(flow, o.move, spans) === to);
  const from = flow.moves.find(m => m.id === h.move)?.from;
  const name = stepName(flow, to);
  return alike.length > 1 && from !== undefined ? `${name} from ${stepName(flow, from)}` : name;
}

// where a case that reached no end stopped
function stoppedText(flow: Flow, o: Outcome): string {
  if (o.loop !== undefined) return `Stops short of an end: ${overCap(flow, o.loop)}`;
  const at = [...new Set(o.events.flatMap(e => (e.kind === 'stopped' ? [stepName(flow, e.step)] : [])))];
  return at.length > 0 ? `Stops short of an end: nothing leads on from ${andList(at)}` : 'Stops short of an end';
}

function headlineOf(flow: Flow, o: Outcome, spans: Span[], found: Holdup[], unit: Unit, total: string): string {
  if (o.end === undefined) return stoppedText(flow, o);
  const first = found[0];
  if (first?.kind === 'back')
    return `Being sent back to ${backName(flow, first, found, spans)} cost ${saved(first.saves, unit)} of the ${total}`;
  if (first?.kind === 'sooner') return `${stepName(flow, first.step)} waits for steps it may not need`;
  if (first?.kind === 'slow')
    return `${stepName(flow, first.step)} took ${hoursText(first.took)}, not its usual ${hoursText(first.usual)}`;
  const long = longest(spans);
  return long
    ? `Nothing held this case up. Its longest step is ${stepName(flow, long.step)}, ${hoursText(long.end - long.start)}`
    : 'Nothing held this case up';
}

// what a hold-up is called by a later row that saves the same days
function calledBy(flow: Flow, h: Holdup, found: Holdup[], spans: Span[]): string {
  switch (h.kind) {
    case 'back':
      return `not being sent back to ${backName(flow, h, found, spans)}`;
    case 'sooner':
      return `starting ${stepName(flow, h.step)} sooner`;
    case 'slow':
      return `${stepName(flow, h.step)} taking its usual time`;
    default: {
      const unhandled: never = h;
      return unhandled;
    }
  }
}

// the sentence a row that shares its saving with an earlier row ends with, or nothing when it doesn't. When the two save the
// same days, within an hour of each other, it says so with the days; when the row saves more than an hour less, its days are
// inside the earlier row's, so it says that doing both saves no more than that one does
function sharedWords(flow: Flow, h: Holdup, found: Holdup[], spans: Span[], unit: Unit): string {
  const earlier = h.shares === undefined ? undefined : found[h.shares];
  if (!earlier) return '';
  const called = calledBy(flow, earlier, found, spans);
  if (earlier.saves - h.saves > HOUR) return ` Together with ${called}, it saves no more than that does alone.`;
  return ` These are the same ${quantity(saved(earlier.saves, unit), unit)} that ${called} saves.`;
}

// one hold-up as a row: what held the case up, what happened, and the time it takes off
function savingOf(flow: Flow, h: Holdup, found: Holdup[], spans: Span[], unit: Unit): Saving[] {
  const saves = `−${quantity(saved(h.saves, unit), unit)}`;
  const shared = sharedWords(flow, h, found, spans, unit);
  switch (h.kind) {
    case 'back': {
      const move = flow.moves.find(m => m.id === h.move);
      if (!move) return [];
      const to = andList(move.to.map(t => targetName(flow, t)));
      const choice = move.choice === undefined ? '' : `“${move.choice}” `;
      return [
        {
          what: `Being sent back to ${backName(flow, h, found, spans)}`,
          happened: `At ${stepName(flow, move.from)}, ${choice}sent the case to ${to}.${shared}`,
          saves,
          fix: {
            try: { kind: 'off', move: h.move },
            label: 'Turn this path off',
            name: `Turn this path off: ${stepName(flow, move.from)} to ${to}`,
          },
        },
      ];
    }
    case 'sooner': {
      const start = spans.find(s => s.step === h.step)?.start ?? 0;
      const name = stepName(flow, h.step);
      return [
        {
          what: `${name} waits for steps it may not need`,
          happened: `${name} starts after ${quantity(figure(start, unit), unit)}. If it doesn’t need what comes before it, it could start right after ${stepName(flow, h.after)}.${shared}`,
          saves,
          fix: {
            try: { kind: 'sooner', step: h.step, after: h.after },
            label: 'Start it sooner',
            name: `Start it sooner: ${name}`,
          },
        },
      ];
    }
    case 'slow': {
      const who = whoDoes(flow, h.step) || 'It';
      return [
        {
          what: `${stepName(flow, h.step)} took longer than usual`,
          happened: `${who} took ${hoursText(h.took)}, not the usual ${hoursText(h.usual)}.${shared}`,
          saves,
        },
      ];
    }
    default: {
      const unhandled: never = h;
      return unhandled;
    }
  }
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
// the day of an hour of the clock, which begins on Monday at 09:00, with Monday 0
const dayOf = (h: Hours): number => Math.floor((h + 9) / 24);

// A line for each send-back that cost the case nothing: taken away, a later step is reached sooner but starts when it does
// all the same, since its person's day, or the day its step may start on, comes no sooner. It is no row of the table, which
// is of what saves time.
function takenLines(flow: Flow, kase: Case, spans: Span[], unit: Unit): string[] {
  return takenBack(flow, kase).map(t => {
    const sooner = quantity(saved(t.sooner, unit), unit);
    const waits =
      dayOf(t.reached) === dayOf(t.at)
        ? `for ${whoDoes(flow, t.step)}’s day to begin`
        : `until ${DAY_NAMES[dayOf(t.at) % 7] ?? ''}`;
    return `Being sent back to ${sentBackTo(flow, t.move, spans)} costs nothing here: without it, ${stepName(flow, t.step)} is reached ${sooner} sooner and waits ${waits} all the same.`;
  });
}

const timeOf = (s: Span): string => (s.again ? 'Going round again' : 'First time');
const into = (h: Hours): string => (h === 0 ? 'at the start' : `${hoursText(h)} in`);

// who does a step, or nobody when the step is not in the flow
const whoDoes = (flow: Flow, step: string): string => {
  const by = flow.steps.find(s => s.id === step)?.by;
  return by === undefined ? '' : personName(flow, by);
};

// the lanes of the timeline: a row for each step in the order it was first reached, with a bar for each visit
function lanesOf(flow: Flow, spans: Span[], own: Case['takes']): Lane[] {
  const lanes = new Map<string, Lane>();
  for (const s of spans) {
    const name = stepName(flow, s.step);
    const who = whoDoes(flow, s.step);
    const lane = lanes.get(s.step) ?? { step: s.step, name, who, bars: [] };
    const work = spanWork(flow, s, own[s.step]);
    const { pieces, paused } = spanPieces(flow, s, own[s.step]);
    const split = splitWords(work, s.end - s.start, paused);
    const words = `${name}, ${who}, ${timeOf(s).toLowerCase()}: starts ${into(s.start)}, finishes ${into(s.end)}, takes ${hoursText(s.end - s.start)}${split === '' ? '' : `, ${split}`}`;
    lane.bars.push({ ...s, words, ...(work ? { work: work.hours, pieces } : {}) });
    lanes.set(s.step, lane);
  }
  return [...lanes.values()];
}

const factOf = (flow: Flow, s: Span, own: Case['takes']): Fact => ({
  name: stepName(flow, s.step),
  who: whoDoes(flow, s.step),
  time: timeOf(s),
  starts: hoursText(s.start),
  finishes: hoursText(s.end),
  took: hoursText(s.end - s.start),
  work: workCell(spanWork(flow, s, own[s.step]), s.end - s.start),
});

function tookText(run: Outcome, was: Outcome | undefined, unit: Unit): string {
  const time = (o: Outcome) => quantity(figure(o.hours, unit), unit);
  const now = run.end === undefined ? `Stopped after ${hoursText(run.hours)}` : `Took ${time(run)}`;
  if (was === undefined) return now;
  const ended = (run.end === undefined) === (was.end === undefined);
  if (ended && Math.abs(was.hours - run.hours) < SAME) return `${now}, as before`;
  if (was.end === undefined) return run.end === undefined ? now : `${now}, stopped short before`;
  return run.end === undefined ? `${now}, reached an end in ${time(was)} before` : `${now}, was ${time(was)}`;
}

/** What the Time view says of `kase`, run as `run`. `was` is its run before the changes tried or the version compared with. */
export function caseTime(flow: Flow, kase: Case, run: Outcome, was?: Outcome): CaseTime {
  const spans = spansOf(flow, run);
  const hours = Math.max(run.hours, ...spans.map(s => s.end));
  const unit = unitOf(Math.max(hours, was?.hours ?? 0));
  const total = quantity(figure(hours, unit), unit);
  const found = holdups(flow, kase);
  const lanes = lanesOf(flow, spans, kase.takes);
  const working = workingLine(flow, spans, run.hours, kase.takes);
  return {
    headline: headlineOf(flow, run, spans, found, unit, total),
    took: tookText(run, was, unit),
    hours,
    ...(working ? { working } : {}),
    lanes,
    facts: spans.map(s => factOf(flow, s, kase.takes)),
    savings: found.slice(0, MOST).flatMap(h => savingOf(flow, h, found, spans, unit)),
    taken: takenLines(flow, kase, spans, unit),
  };
}
