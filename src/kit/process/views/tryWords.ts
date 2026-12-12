import { hoursText } from '../engine/cond.ts';
import type { Flow } from '../engine/flow.ts';
import type { Outcome } from '../engine/run.ts';
import { type Score, scoreOf } from '../engine/score.ts';
import { personName, stepName } from '../engine/words.ts';
import { outcomeText, waitOf } from './caseWords.ts';
import { andList, roleRows } from './roleWords.ts';
import { within } from './targetWords.ts';
import type { Entry, Trial } from './tryRun.ts';

// What the views say when the person is trying changes: the scorecard over the cases, what each case did before and now, what
// each person carries before and now, and the words of a rule a try goes against. Pure, so Node can read it without drawing
// anything. Each "before" is the flow with no tries, run on the same cases.

const perCase = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// one number of the scorecard, as it was and as it is, with whether it moved and whether it moved for the worse
export type Card = { label: string; was: string; now: string; changed: boolean; worse: boolean };

const stopped = (runs: Outcome[]): number => runs.filter(o => o.end === undefined).length;

function card(label: string, was: string, now: string, worse = false): Card {
  return { label, was, now, changed: was !== now, worse };
}

// typical time, the cases within the target when there is one, handovers, how long the first person hears nothing, rule
// breaks, and the cases that stop short of an end, the last only when some case does
export function scorecard({ before, after }: Trial): Card[] {
  const was: Score = scoreOf(before.flow, before.runs);
  const now: Score = scoreOf(after.flow, after.runs);
  const [stopsWas, stopsNow] = [stopped(before.runs), stopped(after.runs)];
  const by = was.silence.person === now.silence.person ? '' : ` (${personName(before.flow, was.silence.person)})`;
  // the cases within the target, when the process has one, set against the same target before and after
  const target = after.flow.target?.hours;
  const [inWas, inNow] = target === undefined ? [0, 0] : [within(target, before.runs), within(target, after.runs)];
  const cards = [
    card('Typical case takes', hoursText(was.typical), hoursText(now.typical)),
    ...(target === undefined ? [] : [card('Cases within the target', String(inWas), String(inNow), inNow < inWas)]),
    card('Handovers per case', perCase(was.handovers), perCase(now.handovers)),
    card(
      `Longest ${personName(after.flow, now.silence.person)} hears nothing`,
      hoursText(was.silence.hours) + by,
      hoursText(now.silence.hours),
    ),
    card('Rule breaks', String(was.breaks), String(now.breaks), now.breaks > was.breaks),
  ];
  if (stopsWas + stopsNow > 0)
    cards.push(card('Cases that stop short', String(stopsWas), String(stopsNow), stopsNow > stopsWas));
  return cards;
}

// What one case did with the changes against what it did before. Anything that is not as it was has its old words beside it,
// or is '' when it is as it was.
// - path: "(was via Finance checks)", the steps it no longer goes through, or the whole path it had when it still goes
//   through every step it did
// - outcome and took: what they were
// - check: what the rules say of it, a line for each, `good` when none is broken that was not before, `bad` when one is
// - waited: the wait past a reminder as it is now, with what it was when that changed
export type Note = {
  changed: boolean;
  path: string;
  outcome: string;
  took: string;
  check: { lines: string[]; tone: 'good' | 'bad' };
  waited: string | undefined;
};

// A step the changes took out of the flow, as it was named in the flow before them, which is the one that has it
function wasPath(before: Flow, after: Flow, was: string[], now: string[]): string {
  if (was.join() === now.join()) return '';
  const names = (ids: string[]) => ids.map(s => stepName(after.steps.some(x => x.id === s) ? after : before, s));
  const dropped = [...new Set(was.filter(s => !now.includes(s)))];
  return dropped.length > 0 ? `(was via ${andList(names(dropped))})` : `(was ${names(was).join(' → ')})`;
}

const waitLine = (flow: Flow, w: { person: string; hours: number }): string =>
  `${hoursText(w.hours)} with ${personName(flow, w.person)}`;

// "Waited 2 days with Priya, was 3 days": the same person is not said twice
function waitNote(before: { flow: Flow; o: Outcome }, after: { flow: Flow; o: Outcome }): string | undefined {
  const was = waitOf(before.flow, before.o);
  const now = waitOf(after.flow, after.o);
  if (!now) return was && `No longer waits past a reminder, was ${waitLine(before.flow, was)}`;
  const text = `Waited ${waitLine(after.flow, now)}`;
  if (!was) return `${text}, no reminder before`;
  if (waitLine(before.flow, was) === waitLine(after.flow, now)) return text;
  const same = was.person === now.person;
  return `${text}, was ${same ? hoursText(was.hours) : waitLine(before.flow, was)}`;
}

function checkLines(trial: Trial, c: Trial['changes'][number]): string[] {
  const flow = trial.after.flow;
  // a rule the later version has dropped is quoted from the earlier one
  const quoted = (ids: string[]) =>
    ids.map(
      id => `“${(flow.rules.find(r => r.id === id) ?? trial.before.flow.rules.find(r => r.id === id))?.text ?? id}”`,
    );
  const stop = c.after.events.find(e => e.kind === 'loop' || e.kind === 'stopped');
  switch (c.check) {
    case 'holds':
      return ['Holds, as before'];
    case 'still-breaks':
      return quoted(c.rules).map(r => `Still breaks ${r}`);
    case 'now-breaks': {
      const rest = c.after.broken.filter(r => !c.rules.includes(r));
      return [...quoted(c.rules).map(r => `Now breaks ${r}`), ...quoted(rest).map(r => `Still breaks ${r}`)];
    }
    case 'no-longer-breaks':
      return quoted(c.rules).map(r => `No longer breaks ${r}`);
    case 'stops': {
      if (!stop) return ['Stops short of an end'];
      const why = stop.kind === 'loop' ? 'reached too often' : 'no way on';
      return [`Stops at ${stepName(flow, stop.step)}: ${why}`];
    }
    default: {
      const unhandled: never = c.check;
      return unhandled;
    }
  }
}

// each case the changes were run on, by its id
export function caseNotes(trial: Trial): Map<string, Note> {
  const { before, after } = trial;
  return new Map(
    trial.changes.map(c => {
      const path = wasPath(before.flow, after.flow, c.before.path, c.after.path);
      const was = outcomeText(before.flow, c.before);
      const outcome = was === outcomeText(after.flow, c.after) ? '' : was;
      const hours = hoursText(c.before.hours);
      const took = hours === hoursText(c.after.hours) ? '' : hours;
      const waited = waitNote({ flow: before.flow, o: c.before }, { flow: after.flow, o: c.after });
      const wait = waitOf(after.flow, c.after);
      const waitMoved = (waited ?? '') !== (wait ? `Waited ${waitLine(after.flow, wait)}` : '');
      const moved = c.check !== 'holds' && c.check !== 'still-breaks';
      const tone = c.check === 'holds' || c.check === 'no-longer-breaks' ? 'good' : 'bad';
      const note: Note = {
        changed: moved || waitMoved || path + outcome + took !== '',
        path,
        outcome,
        took,
        check: { lines: checkLines(trial, c), tone },
        waited,
      };
      return [c.kase, note];
    }),
  );
}

export type Cell = 'steps' | 'decides' | 'authority' | 'handsOff' | 'time' | 'told';
const CELLS: Cell[] = ['steps', 'decides', 'authority', 'handsOff', 'time', 'told'];

// For each person, what a cell of their row said before when it says something else now
export function roleWas({ before, after }: Trial): Map<string, Partial<Record<Cell, string>>> {
  const was = new Map(roleRows(before.flow, before.runs).map(r => [r.id, r]));
  return new Map(
    roleRows(after.flow, after.runs).map(r => {
      const old = was.get(r.id);
      return [r.id, Object.fromEntries(CELLS.flatMap(k => (old && old[k] !== r[k] ? [[k, old[k]]] : [])))];
    }),
  );
}

// "“Finance checks over £5,000” goes against a rule on the board: “Over £1,000 is paid only after finance approves.”", with a
// full stop after the rule's words unless they end in one already
export function conflictText(entry: Entry, rules: string[]): string {
  const said = andList(rules.map(r => `“${r}”`));
  const stop = /[.!?]”$/.test(said) ? '' : '.';
  return `“${entry.what}” goes against ${rules.length === 1 ? 'a rule' : 'rules'} on the board: ${said}${stop}`;
}
