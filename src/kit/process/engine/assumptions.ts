import { ALWAYS } from './arrivals.ts';
import { arrivalClock, arrivesWith } from './arriveHours.ts';
import { type Clock, officeOf } from './clock.ts';
import { bringsIn } from './entry.ts';
import type {
  Arrive,
  Busy,
  Cond,
  Flow,
  Handles,
  Hours,
  InProgress,
  Meets,
  Mix,
  People,
  Person,
  Source,
  Step,
  Volume,
} from './flow.ts';
import { mainPath } from './mainPath.ts';
import { reaches } from './reach.ts';
import { type ShareFrom, sharesAt } from './shares.ts';
import { DEFAULT_SIGMA, evenly, rangeAt } from './timeRange.ts';
import { isSaid } from './volume.ts';
import { allWorkSaid, startsInHours, withWork } from './work.ts';

// Every number a simulation of a flow uses, with where it came from, so that a person can see which were said and which
// were guessed. Data only: a view words it. Pure.

/** What an assumption is of, by `kind` and `id`: the flow's volume, each of its busy periods, how many are in progress as
 *  a run begins and when its cases come in (the office day, Monday to Friday, or any hour of any day, which are a guess unless a
 *  card says them, or else the hours of the first person on the main path who is not a system, `who`, which is always a guess
 *  and is left out when they keep the office day, and `office` when it is a guess that they come in in the office day and
 *  nobody's hours matter, which says the office day's hours too), how long the step `id`
 *  takes, how far that varies (the times 8 in 10 visits take, from its own range, `given`, or else the spread every step with
 *  a single figure has, which is a guess; none for a step that takes no time) and how much of it someone is busy for, a field's mix (null when it has none, so its value comes from the flow's own cases), a choice at the step `id`
 *  and how often it is made, and for the person `id` what they handle, when they meet, how many people they are or that they
 *  have no limit. A step's work is listed where it has one, and where its person has people and it has none and takes some
 *  time, when one of them is taken to be busy for all of it (`whole`), which is a guess unless a card, the request or a control
 *  said so (`allWork`). `cards` are the board cards that
 *  said it, `source` is who said it when no card did (the person in a request, or with a control they moved), and `guess` is that
 *  nobody did: a number with no cards and no source, or an even share of what is left. No limit is a guess for someone who
 *  does a step on the main path that takes time (mainPath.ts), and `steps` are those steps; nobody else's is, since a person
 *  only off it, a system and a step that takes no time leave nothing waiting that a typical case would meet. The hours a
 *  person works are listed for everyone who is not a system and does at least one step that begins in them, which is one that
 *  takes some time and is not a wait (work.ts `startsInHours`), whether they have a limit, who lets cases go only in them, or
 *  say some work or none; not for one whose steps are all waits or take no time, which run on the clock, nor for one whose only
 *  such step brings the case in, which begins at any hour (entry.ts), unless a case can be sent back to it or be in progress at it.
 *  Their own `hours` are listed with
 *  them, `people` being them alone, and an office day for all those nobody said hours of, a system aside, is one guess,
 *  listed last, whose `people` are those it is for, with an empty `id`: one question asked once, of the hours a place keeps. It is listed too
 *  when a card says cases come in in the office day, with no `people` when nobody's hours matter, since the hours cases come in
 *  are the office day's whoever works them; it is left out when they come in at any hour or in the hours of someone who keeps
 *  their own, which read nothing of it. When no card says, cases come in in the office day because their first person keeps
 *  it or every step on the main path is a system's, and nobody's hours matter, it is no row of its own: the row of when they
 *  come in says it (`office`), and its control sets it. It is no guess once a control sets it (the flow's `office`), when it
 *  has a row. */
export type Assumption = { cards: string[]; source?: Source; guess: boolean } & (
  | { kind: 'volume'; value: Volume }
  | { kind: 'busy'; value: Busy }
  | { kind: 'inProgress'; value: InProgress }
  | { kind: 'arrive'; value: Arrive['at']; who?: string; office?: true }
  | { kind: 'takes'; id: string; value: Hours }
  | { kind: 'spread'; id: string; value: { from: Hours; to: Hours }; given: boolean }
  | { kind: 'work'; id: string; value: Hours; whole: boolean }
  | { kind: 'field'; id: string; value: Mix | null }
  | { kind: 'choice'; id: string; choice: string; value: number; from: ShareFrom }
  | { kind: 'handles'; id: string; value: Handles }
  | { kind: 'meets'; id: string; value: Meets }
  | { kind: 'people'; id: string; value: People }
  | { kind: 'nolimit'; id: string; value: null; steps: string[] }
  | { kind: 'hours'; id: string; value: { from: Hours; to: Hours }; people: string[] }
);

const sourceOf = (n: { source?: Source }): { source?: Source } => (n.source === undefined ? {} : { source: n.source });

/** Whether the hours `p` works change what a simulation of `flow` gives: they are not a system and do a step that begins in
 *  them (work.ts `startsInHours`, of the step with its work written out, as a case meets it), whatever it says of work, since a
 *  step of a day or more with no work begins in them too. One whose steps are all waits or take no time runs on the clock, and
 *  so does the step that brings a case in (entry.ts), unless a case can be sent back to it or be in progress at it as a run
 *  begins. */
const hoursMatter = (flow: Flow, p: Person): boolean =>
  !p.system &&
  flow.steps.some(
    s =>
      s.by === p.id &&
      startsInHours(withWork(flow, s)) &&
      (s.id !== bringsIn(flow) || reaches(flow, s.id, s.id) || flow.volume?.inProgress !== undefined),
  );

/** Whether `p` takes cases in at any hour and does nothing else in hours of their own, so that a limit, which makes them staff
 *  (entry.ts), takes any hour away. */
export function anyHour(flow: Flow, p: Person): boolean {
  const first = flow.steps[0];
  return (
    first?.by === p.id && first.id === bringsIn(flow) && startsInHours(withWork(flow, first)) && !hoursMatter(flow, p)
  );
}

// The work of a step: its own, said or a guess, or for a person with people when it has none, the hours its role works in its
// time, which is a guess unless it says so itself (`allWork`, flow.ts). None for a step with no work whose person has no
// people, or that takes no time, since nobody is kept busy.
function workOf(step: Step, by: Person | undefined): Assumption | undefined {
  const said = step.workSaid ?? { cards: [] };
  if (step.work !== undefined) {
    const { work: value, id } = step;
    return { kind: 'work', id, value, whole: false, cards: said.cards, ...sourceOf(said), guess: !isSaid(said) };
  }
  if (!by?.people || step.takes === 0) return undefined;
  const all = step.allWork === true;
  const who = all ? { cards: said.cards, ...sourceOf(said) } : { cards: [] };
  return { kind: 'work', id: step.id, value: step.takes, whole: true, ...who, guess: !allWorkSaid(step) };
}

// how far a step's time varies: its own range, or the spread a single figure is given, which nobody said
function spreadOf(step: Step): Assumption | undefined {
  if (step.takes <= 0) return undefined;
  const r = step.takesRange;
  if (!r)
    return {
      kind: 'spread',
      id: step.id,
      value: rangeAt(step.takes, evenly(DEFAULT_SIGMA)),
      given: false,
      cards: [],
      guess: true,
    };
  const value = { from: r.from, to: r.to };
  return { kind: 'spread', id: step.id, value, given: true, cards: r.cards, ...sourceOf(r), guess: !isSaid(r) };
}

// the steps in the order a case meets them: the first, then those it can go to from each in the order of the moves
function metInOrder(flow: Flow): Step[] {
  const first = flow.steps[0];
  const met: Step[] = first ? [first] : [];
  for (let i = 0; i < met.length; i++)
    for (const m of flow.moves.filter(x => x.from === met[i]?.id))
      for (const to of m.to) {
        const step = flow.steps.find(s => s.id === to);
        if (step && !met.includes(step)) met.push(step);
      }
  return met;
}

const fieldsRead = (c: Cond): string[] => {
  switch (c.kind) {
    case 'all':
    case 'any':
      return c.of.flatMap(fieldsRead);
    case 'not':
      return fieldsRead(c.of);
    case 'field':
      return [c.field];
    case 'visited':
    case 'ended':
    case 'knows':
      return [];
    default: {
      const unhandled: never = c;
      return unhandled;
    }
  }
};

const going = (g: InProgress): Assumption => ({
  kind: 'inProgress',
  value: g,
  cards: g.cards,
  ...sourceOf(g),
  guess: !isSaid(g),
});

const sameClock = (a: Clock, b: Clock): boolean =>
  a.from === b.from && a.to === b.to && a.days.length === b.days.length && a.days.every((d, i) => d === b.days[i]);

// the office day on Monday to Friday, which is when cases come in unless a card or the hours of someone say another
const officeClock = (flow: Flow): Clock => ({ days: [0, 1, 2, 3, 4], ...officeOf(flow) });

// when cases come in: what the volume says, or else the hours of the first person on the main path who is not a system, which
// nobody said and so is a guess; `who` names them unless they keep the office day, Monday to Friday
function arriving(flow: Flow, a: Arrive | undefined): Assumption {
  const said = { cards: a?.cards ?? [], ...(a ? sourceOf(a) : {}), guess: !a || !isSaid(a) };
  if (a) return { kind: 'arrive', value: a.at, ...said };
  const clock = arrivalClock(flow);
  const who = arrivesWith(flow);
  const own = who !== undefined && !sameClock(clock, officeClock(flow));
  return { kind: 'arrive', value: sameClock(clock, ALWAYS) ? 'always' : 'office', ...(own ? { who } : {}), ...said };
}

/** The numbers a simulation of `flow` uses, each once: its volume and its busy periods, then step by step as a case meets
 *  them how long the step takes, how far that varies and its work, the mix of each field the conditions of the step's moves read, how often each of its choices is
 *  made, and what its person handles, when they meet or how many people they are. A flow with no volume has no simulation,
 *  so none. */
export function assumptions(flow: Flow): Assumption[] {
  const { volume } = flow;
  if (volume === undefined) return [];
  const out: Assumption[] = [
    { kind: 'volume', value: volume, cards: volume.cards, ...sourceOf(volume), guess: !isSaid(volume) },
    ...(volume.busy ?? []).map(
      (b): Assumption => ({ kind: 'busy', value: b, cards: b.cards, ...sourceOf(b), guess: !isSaid(b) }),
    ),
    ...(volume.inProgress ? [going(volume.inProgress)] : []),
    arriving(flow, volume.arrive),
  ];
  const fields = new Set<string>();
  const people = new Set<string>();
  const main = mainPath(flow);
  for (const step of metInOrder(flow)) {
    const said = step.takesSaid ?? { cards: [] };
    out.push({
      kind: 'takes',
      id: step.id,
      value: step.takes,
      cards: said.cards,
      ...sourceOf(said),
      guess: !isSaid(said),
    });
    const spread = spreadOf(step);
    if (spread) out.push(spread);
    const by = flow.people.find(p => p.id === step.by);
    const work = workOf(step, by);
    if (work) out.push(work);
    for (const m of flow.moves.filter(x => x.from === step.id && x.if !== undefined))
      for (const id of m.if ? fieldsRead(m.if) : []) {
        const mix = flow.fields.find(f => f.id === id)?.mix;
        if (fields.has(id)) continue;
        fields.add(id);
        out.push({
          kind: 'field',
          id,
          value: mix ?? null,
          cards: mix?.cards ?? [],
          ...(mix ? sourceOf(mix) : {}),
          guess: !mix || !isSaid(mix),
        });
      }
    for (const s of sharesAt(flow, step.id))
      out.push({
        kind: 'choice',
        id: step.id,
        choice: s.choice,
        value: s.share,
        from: s.from,
        cards: s.cards,
        ...(s.from === 'control' || s.from === 'request' || s.from === 'moved' ? { source: s.from } : {}),
        guess: s.from === 'guess' || s.from === 'even',
      });
    const person = by;
    if (!person || people.has(person.id)) continue;
    people.add(person.id);
    const { handles, meets } = person;
    if (handles)
      out.push({
        kind: 'handles',
        id: person.id,
        value: handles,
        cards: handles.cards,
        ...sourceOf(handles),
        guess: !isSaid(handles),
      });
    else if (meets)
      out.push({
        kind: 'meets',
        id: person.id,
        value: meets,
        cards: meets.cards,
        ...sourceOf(meets),
        guess: !isSaid(meets),
      });
    else if (person.people)
      out.push({
        kind: 'people',
        id: person.id,
        value: person.people,
        cards: person.people.cards,
        ...sourceOf(person.people),
        guess: !isSaid(person.people),
      });
    else {
      const steps = person.system
        ? []
        : flow.steps.flatMap(s => (s.by === person.id && s.takes > 0 && main.has(s.id) ? [s.id] : []));
      out.push({ kind: 'nolimit', id: person.id, value: null, steps, cards: [], guess: steps.length > 0 });
    }
    const { hours } = person;
    if (hours && hoursMatter(flow, person))
      out.push({
        kind: 'hours',
        id: person.id,
        value: { from: hours.from, to: hours.to },
        people: [person.id],
        cards: hours.cards,
        ...sourceOf(hours),
        guess: !isSaid(hours),
      });
  }
  const office = flow.people.flatMap(p =>
    people.has(p.id) && !p.hours && !p.system && hoursMatter(flow, p) ? [p.id] : [],
  );
  const set = flow.office;
  const follows = sameClock(arrivalClock(flow), officeClock(flow));
  // cases coming in in the office day follow it too, so when nobody's hours matter it is for them alone: said on the row of when
  // they come in, with its control, if no card says, and a row of its own when one does, since the card gave no hours. It is
  // not listed at all when they come in at any hour or in the hours of someone who keeps their own, which read nothing of it
  const at = out.findIndex(a => a.kind === 'arrive');
  const arrive = out[at];
  if (arrive?.kind === 'arrive' && arrive.guess && arrive.value === 'office' && follows && office.length === 0) {
    out[at] = { ...arrive, office: true };
    return out;
  }
  if (office.length > 0 || follows)
    out.push({
      kind: 'hours',
      id: '',
      value: { ...officeOf(flow) },
      people: office,
      cards: set?.cards ?? [],
      ...(set ? sourceOf(set) : {}),
      guess: !set || !isSaid(set),
    });
  return out;
}

/** The same for the same number in another flow of the process, and for a row that shows it. */
export const keyOf = (a: Assumption): string => {
  switch (a.kind) {
    case 'volume':
      return 'volume';
    case 'busy':
      return `busy:${a.value.fromWeek}`;
    case 'inProgress':
      return 'inProgress';
    case 'arrive':
      return 'arrive';
    case 'takes':
      return `takes:${a.id}`;
    case 'spread':
      return `spread:${a.id}`;
    case 'work':
      return `work:${a.id}`;
    case 'field':
      return `field:${a.id}`;
    case 'choice':
      return `choice:${a.id}:${a.choice}`;
    case 'handles':
    case 'meets':
    case 'people':
    case 'nolimit':
      return `limit:${a.id}`;
    case 'hours':
      return `hours:${a.id}`;
    default: {
      const unhandled: never = a;
      return unhandled;
    }
  }
};
