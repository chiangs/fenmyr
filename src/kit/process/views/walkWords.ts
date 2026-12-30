import { openAt, workEnd } from '../engine/clock.ts';
import { hoursText } from '../engine/cond.ts';
import { clockAt } from '../engine/entry.ts';
import type { Flow, Hours, Org, Person, Step } from '../engine/flow.ts';
import { canCarryOn, isOptionalChoice } from '../engine/optionalMoves.ts';
import { heldFor } from '../engine/reach.ts';
import type { State } from '../engine/run.ts';
import { endName, fieldLabel, overCap, personName, stepName, valueText } from '../engine/words.ts';
import { andList } from './roleWords.ts';

// What the Walk through view says about a case partway through, worked out from the engine's State as pure functions so Node can
// read it without drawing anything: the clock, who the case is waiting on, and for each person what they are doing, know
// and were last told.

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// the clock starts on Monday at 09:00, as the engine counts it
const START = 9 * 60;
const pad = (n: number) => String(n).padStart(2, '0');

export const stepOf = (flow: Flow, id: string): Step | undefined => flow.steps.find(s => s.id === id);
export const stepBy = (flow: Flow, id: string): string | undefined => stepOf(flow, id)?.by;

// "Wed 09:00" in the first week, "Week 5 · Tue 10:00" after it
export function clockText(h: Hours): string {
  const minutes = Math.round(h * 60) + START;
  const day = Math.floor(minutes / 1440);
  const inDay = minutes % 1440;
  const text = `${WEEKDAYS[day % 7] ?? ''} ${pad(Math.floor(inDay / 60))}:${pad(inDay % 60)}`;
  return day < 7 ? text : `Week ${Math.floor(day / 7) + 1} · ${text}`;
}

const dayNumber = (h: Hours): number => Math.floor((Math.round(h * 60) + START) / 1440) + 1;

// the people a case is with, each once and with the longest they have had it
function waits(s: State): { person: string; hours: Hours }[] {
  const longest = new Map<string, Hours>();
  for (const a of s.active) {
    const by = stepBy(s.flow, a.step);
    if (!a.held && by !== undefined) longest.set(by, Math.max(longest.get(by) ?? 0, s.at - a.reached));
  }
  return [...longest].map(([person, hours]) => ({ person, hours }));
}

// "Day 3 · waiting on Priya for 2 days", "Day 30 · waiting on 2 at once: Records checks and Referee 2"
export function waitingLine(s: State): string {
  const day = `Day ${dayNumber(s.at)}`;
  if (s.done) return `${day} · ${s.ended.length > 0 ? 'finished' : 'stopped'}`;
  const all = waits(s);
  const [one] = all;
  if (one === undefined) return day;
  if (all.length > 1) {
    const names = all.map(w => personName(s.flow, w.person));
    return `${day} · waiting on ${all.length} at once: ${andList(names)}`;
  }
  const long = one.hours > 0 ? ` for ${hoursText(one.hours)}` : '';
  return `${day} · waiting on ${personName(s.flow, one.person)}${long}`;
}

// "Now: Access interim": the fields the steps that have finished set, with what they are now
export function nowText(s: State): string | undefined {
  const finished = new Set(s.events.flatMap(e => (e.kind === 'finish' ? [e.step] : [])));
  const set = new Set(s.flow.steps.filter(x => finished.has(x.id)).flatMap(x => Object.keys(x.sets)));
  const parts = s.flow.fields.flatMap(f => {
    const v = s.values[f.id];
    return set.has(f.id) && v !== undefined && v !== '' ? [`${f.label} ${valueText(s.flow, f.id, v)}`] : [];
  });
  return parts.length === 0 ? undefined : `Now: ${parts.join(', ')}`;
}

// how the case ended and how long it took; nothing while it runs
export function endText(s: State): { outcome: string; took: string } | undefined {
  if (!s.done) return undefined;
  const took = `Took ${hoursText(s.at)}`;
  const loop = s.events.find(e => e.kind === 'loop');
  if (loop) return { outcome: `Cut off: ${overCap(s.flow, loop.step)}`, took };
  const end = s.ended.at(-1);
  if (end !== undefined) return { outcome: endName(s.flow, end), took };
  // a case with nowhere to go stops at the step it last finished, which says more than that no end came
  const stopped = s.events.findLast(e => e.kind === 'stopped');
  return { outcome: stopped ? `Stopped at ${stepName(s.flow, stopped.step)}: no way on` : 'No end reached', took };
}

type Check = { who: string; done: boolean };
export type Doing = { text: string; checks: Check[] };

// What a held step is waiting for: each step still active that can lead to it, as the engine says (heldFor), and each step
// that leads straight into it and has been. A person who does two of them is named by the step instead, so the names stay
// apart.
function checksFor(s: State, held: string): Check[] {
  const waiting = heldFor(s, held);
  const into = s.flow.moves.filter(m => m.to.includes(held)).map(m => m.from);
  const rows = [...new Set([...into, ...waiting])].flatMap(id => {
    const by = stepBy(s.flow, id);
    const done = !waiting.includes(id);
    if (by === undefined || (done && (s.visits[id] ?? 0) === 0)) return [];
    return [{ id, who: personName(s.flow, by), done }];
  });
  return rows.map(r => ({
    who: rows.filter(x => x.who === r.who).length > 1 ? stepName(s.flow, r.id) : r.who,
    done: r.done,
  }));
}

// "Adjudicator decides, held until Records checks and Referee 2 replies can no longer reach it": why a step that waits for
// every branch (`join`) has not started, by the steps the engine holds it for
function heldText(s: State, step: Step): string {
  const by = heldFor(s, step.id).map(id => stepName(s.flow, id));
  return by.length > 0 ? `${step.name}, held until ${andList(by)} can no longer reach it` : `${step.name}, held`;
}

// ", paused until Tue 09:00": a step whose work is done in its person's hours (engine/clock.ts), now outside them with some
// of its work still to do
function pausedText(s: State, step: Step, visit: number, starts: Hours): string {
  if (step.work === undefined) return '';
  const clock = clockAt(s.flow, step, visit, s.from);
  const open = openAt(clock, s.at);
  const work = Math.min(step.work, s.kase.takes[step.id] ?? step.takes);
  return open > s.at && workEnd(clock, starts, work) > s.at ? `, paused until ${clockText(open)}` : '';
}

// What a person is doing now, a line for each step of theirs that is active: one they have, paused outside their hours
// while its work waits for them, one that starts when its days allow, and one held until the steps that can still reach
// it are done, which names them.
export function doingOf(s: State, person: string): Doing[] {
  return s.active.flatMap(a => {
    const step = stepOf(s.flow, a.step);
    if (step?.by !== person) return [];
    if (a.held) return [{ text: heldText(s, step), checks: checksFor(s, a.step) }];
    if (!a.started) return [{ text: `${step.name}, starts ${clockText(a.starts)}`, checks: [] }];
    const so = s.at - a.reached;
    const paused = pausedText(s, step, a.visit, a.starts);
    return [{ text: `${step.name}, ${so > 0 ? `${hoursText(so)} so far` : 'just started'}${paused}`, checks: [] }];
  });
}

// whether the case is with them: a step of theirs that is not held
export const isWaitedOn = (s: State, person: string): boolean =>
  s.active.some(a => !a.held && stepBy(s.flow, a.step) === person);

// optional: the choice is an optional path, which a case takes only by choosing it
type Option = { choice: string; own: boolean; optional: boolean };
// carryOn: the step can be finished without its optional path and with no choice made, and `own` says the case does that
export type Running = { step: string; name: string; options: Option[]; carryOn?: { own: boolean } };

// The steps of theirs that are running with a choice to make, and the choices, with the one this case makes marked. A step
// whose other way on needs no choice can also carry on, which finishes it without taking an optional path.
export function runningOf(s: State, person: string): Running[] {
  return s.active.flatMap(a => {
    const step = stepOf(s.flow, a.step);
    if (step?.by !== person || !a.started) return [];
    const choices = [...new Set(s.flow.moves.flatMap(m => (m.from === a.step && m.choice ? [m.choice] : [])))];
    const picks = s.kase.choices[a.step];
    const own = picks?.[Math.min(a.visit, picks.length) - 1];
    if (choices.length === 0) return [];
    const options = choices.map(choice => ({
      choice,
      own: choice === own,
      optional: isOptionalChoice(s.flow, a.step, choice),
    }));
    return [
      {
        step: a.step,
        name: step.name,
        options,
        ...(canCarryOn(s.flow, a.step) ? { carryOn: { own: own === undefined } } : {}),
      },
    ];
  });
}

// the fields they know, by label, in the flow's order
export function knownLabels(s: State, known: string[]): string[] {
  return s.flow.fields.filter(f => known.includes(f.id)).map(f => fieldLabel(s.flow, f.id));
}

// "Last told Mon 09:01, “Your expense is with Priya”"
export const toldText = (told: { at: Hours; subject: string } | undefined): string =>
  told === undefined ? 'Last told nothing' : `Last told ${clockText(told.at)}, “${told.subject}”`;

export type Group = { heading?: string; people: Person[] };

// The people under their organisation's name, with whether it is internal; people with none come last, and with no
// heading when the flow has no organisations at all.
export function groupsOf(flow: Flow): Group[] {
  const heading = (o: Org) => `${o.name} · ${o.internal ? 'internal' : 'external'}`;
  const named = flow.orgs
    .map(o => ({ heading: heading(o), people: flow.people.filter(p => p.org === o.id) }))
    .filter(g => g.people.length > 0);
  const rest = flow.people.filter(p => !flow.orgs.some(o => o.id === p.org));
  if (rest.length === 0) return named;
  return [...named, named.length > 0 ? { heading: 'No organisation', people: rest } : { people: rest }];
}
