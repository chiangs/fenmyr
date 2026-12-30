// The process a Process prototype runs, as the builder writes it to src/flow.json and parseFlow reads it. This folder is
// copied into each process prototype as it is, so nothing in it imports from outside it (tests/kitAlone.ts).
//
// How a case runs, which the engine follows (run.ts):
// - The clock is hours since Monday 09:00 of the case's first week, so the weekday of hour h is floor((h + 9) / 24) % 7
//   with Monday 0, and a day turns over at midnight. A step with `days` reached on one of those days starts when it is
//   reached, and on another at the start of its person's hours (below) on the next of them; until then it waits and does
//   nothing. Its `takes` (the case's own where it has one) counts from when it starts, round the clock, and the step
//   finishes then, or later when its work is not yet done (below). A person's step that says no work has up to their working
//   day of its time done in their hours instead, as its work would be (below).
// - A case starts at the first step and holds a set of active steps. When a step starts, messages sent on entering it go
//   out and its person comes to know every field they can see (`sees`) that has a value. When it finishes, its `sets`
//   are applied and the first of its moves, in order, whose `choice` is the case's choice there (or has none) and whose
//   `if` holds is taken; the case's choice is the one listed for that visit, or the last one for any visit after. A move
//   to several steps starts them all at once. A step with no move that applies ends its branch quietly.
// - A step with `join` is held when it is reached: it does not start, nor wait for its days, while any other active step
//   can still reach it along the moves (any path, whatever the moves' conditions and choices). Reaching it again while it
//   is held adds nothing: one held step, one visit. Once nothing else can reach it, checked after every event so a branch
//   that stops quietly lets it go too, it starts as any step does, its days counting from that hour. A step that can
//   reach itself through a loop does not hold itself, and if the only steps left are held for each other, the first goes.
// - A step reached for the 51st time in one case stops the case there: a `loop` event, nothing left active, and no rule
//   `end` checked.
// - Reaching an end ends that branch and sends the messages sent on it, and the case ends when no step is active. Its
//   outcome is the last end reached.
// - A reminder sends its message `after` hours after its step starts, then every `every` hours while the step stays
//   active. At the same hour a finish comes first, so a reminder due as the step finishes is not sent.
// - A person knows a field once they act in a step and can see it (`sees`), or once a message to them names it as a
//   `{field}` slot that fills. A slot with no value is left as it is. `{waited}` in a reminder's message is how long the
//   step has waited. A money value is written with `currency` and thousands separators, to the penny when not whole.
// - A rule `when: 'end'` is checked as the case ends; `when: 'always'` after every event. Either breaks when its `if`
//   holds (or it has none) and its `must` does not, and says so the first time only in a case.
// - An optional move, `optional: true`, is what a dashed wire on the board becomes: a path taken only by choice. It has a
//   `choice` and no `if`, so by the rule above only a case that picks it takes it, and the step has a move that is not
//   optional, which every other case takes. It runs no differently from a move with a choice; the mark is how the views
//   say it is optional and how a check after a build sees that the dash was read. As the first move that applies is the
//   one taken, it is listed before the step's other moves. Walk through's Carry on finishes a step with the case's own
//   choice there, or with none when that is an optional move's, so it takes none of them.
// - Every part names the board cards it came from in `cards`, by id, so a change build can tell which parts no card
//   asked to change. A step or a move made from one card or wire takes that card's or wire's id.
// - `target` and `actual` are what a person said of the whole process's time, and are left out when nobody did. The target
//   is how long a case should take from its start to its end at most ("onboarding should take 7 days", 168 hours). The
//   actual is how long people say it takes today, from `from` to `to` hours, the same number for both when they gave one
//   (flow.json may write just `from` or just `to`; "two to three weeks" is 336 to 504). Both are clock hours like every
//   time here, so 5 working days is 7 days, since the clock runs through weekends. The engine never uses either to run
//   a case: they are what the views set a case's time against. A time said of one step is that step's `takes`, and is
//   neither.
// - Every step has a `takes`, since no case runs without it, and `takesSaid` says who gave it, as the numbers below say
//   who gave them: the board cards that said how long the step takes in `cards` ("Triage takes 2 hours", on the step's own
//   card or another), or a `source`. A step with no `takesSaid`, or one with no cards and no source, has a time nobody
//   gave: a guess, which the views call one and ask the people who know about. So a flow written before `takesSaid` reads
//   as it did, with every step time a guess. The card titled Start, where every case begins, says its step takes 0.
// - A step's time can vary from one visit to the next, and `takesRange` says how far: `from` is the hours the quickest tenth
//   of its visits take and `to` the hours the slowest tenth take, with who said it as `takesSaid` has. "2 to 5 days" is a
//   range, {"from": 48, "to": 120}, and `takes` is then the usual time within it, the one a card gives or else √(from × to)
//   (76 hours); a single figure is not a range, so leave it out. In a simulation each visit draws its time from a lognormal
//   whose median is `takes` and whose 10th and 90th percentiles are from and to, split at `takes` so that a range skewed
//   around it keeps both its ends (timeRange.ts). A step with no range varies a little all the same, a guess the views ask
//   about, and one that takes 0 takes 0. A visit's work keeps its share of the time drawn. A case run on its own, as Walk
//   through and Time run the flow's cases, takes each `takes`.
// - A step's `takes` is the time it takes from start to finish, waiting included. Its `work`, when it has one, is the part of
//   that someone is busy for, in hours from 0 to `takes`: "triage takes 2 hours of work" is `work: 2`, and "waits two days
//   for the supplier" is `takes: 48` with `work: 0`, a wait that keeps nobody busy. `workSaid` says who gave it, as
//   `takesSaid` does for `takes`, and a `work` with no `workSaid`, or one with no cards and no source, is a guess. Leave
//   both out when no card or request says how much is work. `work` keeps someone busy only when the step's person has
//   `people` (below); a step of theirs with no `work` keeps one of them busy for all of the hours they work in its `takes`,
//   which is a guess, and the views ask how much of the step is work. A case's own `takes` for a step caps its work at that.
//   A day of work is its role's working day and a week of it their working week, so a request's "2 days of work" is 16 hours
//   of an office day, as a build writes it, while "takes 2 days" is 48, since a step's time runs on the clock and its work
//   in its person's hours.
// - `allWork: true` says that guess is right: a card or the request says all of the step is someone's work ("all of the
//   review is work", "someone is on it the whole two days"), so one of the role's people works on it for all of their hours
//   in the step's `takes`, exactly as the guess has it, and it is no guess. It is the same as a `work` of those hours
//   (clock.ts's `workingIn`: 16 for 2 days of 09:00 to 17:00), which is how a run counts it. `workSaid` says who gave it,
//   as it does for `work`; an `allWork` with no `workSaid`, or one with no cards and no source, is still the guess. It is
//   never written with `work`, and is left out when nobody said it, as `work` is. Like `work`, it keeps someone busy only
//   when the step's person has `people`: on a step of anyone else it does nothing, and nothing lists it as said.
// - People work their `hours` on the days their role works (below): 09:00 to 17:00 unless a card says otherwise, and round
//   the clock, every day, for a system. `hours` is `from` and `to` in hours of the day, 0 to 24 with `from` before `to`
//   ("works 08:00 to 16:00" is {"from": 8, "to": 16}, "part-time, mornings only" {"from": 9, "to": 13}, 0 to 24 round the
//   clock), with who said it as a limit has; a day off is the step's `days`. A step's `work` is done only in its person's
//   hours, and waiting runs round the clock, so a step ends once its `takes` has gone by and its work is done: 8 hours of
//   work begun Monday 15:00 end Tuesday 15:00, after the night; one that takes 48 hours with 2 of work ends 48 hours on; a
//   wait (`work: 0`) counts its `takes` round the clock, and a step that takes time and is not a wait begins in its person's
//   hours, even one with no limit, as the next day's hours begin when it is reached outside them; a system works every hour,
//   so a step of theirs begins at once. A person's step that says no work has up to a working day of its time done in their
//   hours too, as work would be, and the rest of its time runs on the clock. That is the visit's own time: the case's where
//   it has one, and else the step's `takes`, or the time a visit is drawn at in a simulation. So an 8-hour step begun Monday
//   16:00 ends Tuesday 16:00, and so does one of 8.5 hours; one of 30 hours ends Tuesday 22:00, 30 hours on, by when its day
//   of work is done. No step ends sooner for taking longer. A wait and a system's step run on the clock.
//   The one exception is the step that brings a case in: the first step, when a person who is not a system and has no limit
//   (`handles`, `meets` or `people`, below) does it, since their submitting it is the case coming in (entry.ts). It begins as
//   the case comes in, at any hour, and its work is done round the clock. Its `days` still hold it, to the start of the next of
//   them, and a case sent back to it waits for its person's hours like any other. So a case that arrives by itself and is then
//   picked up by someone has a system's step first.
//   A step with no `work` whose person has `people` has the hours they work in its `takes` as its work. Hours nobody said
//   are one guess, for everyone who is not a system and does a step that begins in them (one that takes time and is not a
//   wait), since those begin in their hours; not for one whose steps are all waits or take no time, or bring a case in,
//   unless a case can be sent back to that step or be in progress at it as a run begins.
//   The flow's `office` is that office day when a person sets another in What this assumes (tweaks.ts): flow.json never
//   writes it, and with none it is 09:00 to 17:00.
// - `volume` and the numbers on parts, `mix`, `share`, `handles`, `meets` and `people`, are what a simulation makes many cases from.
//   Each is left out when nobody said it, names the board cards it came from in `cards`, and is never used to run a case
//   (the cases made from them are, by madeCases.ts). A number with no `cards` is a guess: nobody said it. `volume` is how
//   many cases start in a week (`perWeek`, above 0 and may be a fraction) for `weeks` (whole, 1 to 104, 26 when left out),
//   and what `one` and `many` are called ("case" and "cases" when left out), at most 2000 cases in all on average. Cases come
//   in as a Poisson process at that rate (arrivals.ts), in the hours of the first person on the main path who is not a
//   system and on every weekday, or in the office day when there is none, unless `arrive` says (arriveHours.ts), so the
//   count in a week varies and a run makes more or fewer than `perWeek` × `weeks`. A volume's `busy` lists the weeks
//   when another number comes in, each `fromWeek` to `toWeek` (whole, counted from 1, in order, never overlapping, each starting by week `weeks`) at its
//   own `perWeek` (0 or above), with its own `cards` or `source`: "busy weeks 10 to 14 at 6 a week" is
//   {"fromWeek": 10, "toWeek": 14, "perWeek": 6}, and "twice as many in March" counts week 1 as the first of January, so
//   weeks 9 to 13 at twice `perWeek`; one that runs past `weeks` stops there. Leave it out when no card says a period is
//   busier or quieter. A run starts empty, so its first weeks are quieter than the rest while the queues fill, and the
//   figures leave out the cases that start in the first quarter of the weeks (rounded down: 6 of 26). A volume's
//   `inProgress` is how many cases are already under way when a run begins, `count` whole and above 0 with its own `cards`
//   or `source`: "about 20 in progress at any time" is {"count": 20}. They start at hour 0 along the main path (mainPath.ts), as a
//   process that has run a while holds its cases: each in a step with part of its time and its work gone, the work first, for
//   that visit only, or in the line in front of one, as likely as a case is to spend its time there (simulate.ts). The flow
//   carries them on as it does any case, the figures leave them out, and then no weeks are left out. Leave it out when no
//   card says how many are in progress. A volume's
//   `arrive` says when in the week its cases come in, `at` being `office` for the office day, Monday to Friday, or `always`
//   for any hour of any day ("round the clock", "24/7"), with its own `cards` or `source`. With none they come in in the
//   hours of the first person on the main path who is not a system, on every weekday too, or in the office day when there is
//   no such person. Leave it out when no card says when they come in. A field's `mix` is how its value varies:
//   `shares` of the values of a choice or a yes or no (`true` and `false`) that add up to 1, or `from` and `to` for money and a number. A move's `share` is how often its `choice` is made at its step, 0 to 1; it
//   belongs to the choice, so the moves of a step that have one choice carry the one number, whichever of them says it.
//   A person's `handles` are how many cases the whole role begins at most in a day or a week, and `meets` is that cases
//   wait for a meeting every `everyWeeks` weeks and the role takes `upTo` of them at it. `people` is how many people the
//   role has (`count`, a whole number above 0: "Legal is two people" is `{"count": 2}`), each working on one case at a time.
//   A person has one of the three or none, never two, and with none has no limit. "Takes a day" is a step's `takes`, with
//   no `work`, and never one of these limits.
//   No limit is a guess too when the person does a step on the main path that takes time (mainPath.ts: the steps at least
//   half of a run's cases start), since nobody said that nothing waits for them there, and the views ask how many they can
//   take a week or how many people do it. A system, and someone only off the main path, has no limit and no guess. Leave
//   all three keys out all the same when no card says any.
// - A number no card says can still be one the person said: `source` is `request` for one the person gave in the words of
//   a build's request (flow.json writes it with empty `cards`), and `control` for one a control they moved set, which only
//   the flow the controls give has (tweaks.ts). A number with `cards` or a `source` was said; one with neither is a guess.
//   A step's `takesSaid` and `workSaid` hold the same `cards` and `source` for its `takes` and its `work`.
//   `moved` is a share that moved with one the person set so that the choices of its step still add up to 1 (shareMoves.ts),
//   which also only that flow has, and which keeps the cards that said what it was.
// - A person with a limit has a queue when many cases share one clock (simulate.ts; a case run alone has none). A step of
//   theirs waits in it from the hour it is reached, or a join lets it go, and has not started: no messages, reminders or
//   `takes` until it does. The first in the queue goes first, by the hour the step was reached and at one hour the case that
//   started first, and a step that may not begin that day doesn't hold up the person's others. A role works the days its
//   steps name when every one of them names days, and otherwise Monday to Friday and any day a step names. A role with a
//   limit begins a case only in its people's hours, on such a day, since someone has to be there to take it.
//   - `handles`: the role begins at most that many cases a day or a week, all its steps together, and a case that comes
//     back counts again. Begins are spread over the working hours of the days the role works and never come in a burst:
//     3 a week, on an office day, is one every 13 1/3 working hours, and a role that has been idle that long begins at
//     once. A step's own `takes` runs after it begins.
//   - `meets`: the role takes cases only at its meetings, at the start of its hours on the first day of the week its steps
//     allow (Monday when they name none), every `everyWeeks` weeks, the first `everyWeeks` weeks in. A meeting takes the
//     first `upTo` waiting that its day allows, and the rest wait for the next.
//   - `people`: a step waits until one of the role's people is free, and the one free longest takes it, in their hours on
//     a day the role works and the step allows. From then that person is busy for the step's work, done in their hours,
//     and the step finishes as any step does: the work comes first, and the rest of `takes` is waiting that keeps nobody
//     busy. So a step of 2 hours' work that takes 2 days holds a person for 2 working hours and the case for 2 days, and
//     one of 8 hours' work begun at 15:00 holds them until 15:00 the next working day. A step with no `work` holds them for
//     the hours they work in its `takes`, as if those were its `work`; `hold` (set only by a guess tried at less) holds
//     them for that share of those hours, and the step still ends when its `takes` do. The one person that a guess tries
//     someone with no limit as (`asTimed`) is held instead as it ran with no limit: for a step that says no work, the hours
//     of it in their hours, a working day of them at most. One with `work: 0` needs none of them, so it waits neither for
//     one nor for their day to begin: it starts when it is reached.

import type { Clock } from './clock.ts';

export type Hours = number;
export type Value = string | number | boolean;
export type Day = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
type Via = 'email' | 'letter' | 'portal' | 'call';
type FieldType = 'money' | 'number' | 'text' | 'choice' | 'yesno';
type Op = '<' | '<=' | '=' | '!=' | '>=' | '>' | 'set';

export type Cond =
  | { kind: 'all'; of: Cond[] }
  | { kind: 'any'; of: Cond[] }
  | { kind: 'not'; of: Cond }
  | { kind: 'field'; field: string; op: Op; value?: Value }
  | { kind: 'visited'; step: string }
  | { kind: 'ended'; end: string }
  | { kind: 'knows'; person: string; field: string };

export type Trigger =
  { kind: 'enter'; step: string } | { kind: 'reminder'; reminder: string } | { kind: 'end'; end: string };

type Part = { id: string; cards: string[] };

export type Org = Part & { name: string; internal: boolean };
export type Person = Part & {
  name: string;
  role: string;
  org?: string;
  system: boolean;
  authority: string[];
  sees: string[];
  // the hours of the day they work, when a card says; 09:00 to 17:00 when none does (clock.ts)
  hours?: WorkingHours;
  // set only by the guess that someone with no limit is one person (guesses.ts), which flow.json can't set: one of their
  // people is held for a step of theirs that doesn't say its work for the hours of it done in their hours when they have no
  // limit, a working day at most (work.ts `timedWork`), and not for all the hours they work in the step's time
  asTimed?: true;
} & Capacity;
export type Field = Part & { label: string; type: FieldType; options: string[]; mix?: Mix };
export type Step = Part & {
  name: string;
  by: string;
  needs?: string;
  uses: string[];
  days: Day[];
  takes: Hours;
  // who gave `takes`: none when nobody did, and it is a guess
  takesSaid?: Said;
  // how far `takes` varies from one visit to the next, from the quickest tenth of visits to the slowest, and who gave it
  takesRange?: TimeRange;
  // the hours of `takes` that someone is busy for, at most `takes`, and who gave them
  work?: Hours;
  // all of the step's time is someone's work, said, as `work` is: never with `work`
  allWork?: true;
  // the share of the hours its role works in its time that a step with no work holds one of them for, which only a guess
  // tried at less sets
  hold?: number;
  // who gave `work`, or `allWork`
  workSaid?: Said;
  join: boolean;
  sets: Record<string, Value>;
};
export type Move = Part & {
  from: string;
  to: string[];
  choice?: string;
  if?: Cond;
  label?: string;
  optional?: true;
  share?: Share;
};
export type End = Part & { name: string };
export type Reminder = Part & { at: string; after: Hours; every?: Hours; send: string };
export type Message = Part & { to: string; via: Via; on: Trigger; subject: string; text: string };
export type Rule = Part & { text: string; if?: Cond; must: Cond; when: 'end' | 'always' };
export type Case = Part & {
  name: string;
  values: Record<string, Value>;
  // the choice at each step, one per visit; the last is used again for any visit after
  choices: Record<string, string[]>;
  takes: Record<string, Hours>;
};

export type Target = { hours: Hours; cards: string[] };
export type Actual = { from: Hours; to: Hours; cards: string[] };

export type Source = 'request' | 'control' | 'moved';
export type Said = { cards: string[]; source?: Source };

/** Weeks `fromWeek` to `toWeek` of a volume, counted from 1, when `perWeek` come in and not the volume's own. */
export type Busy = Said & { fromWeek: number; toWeek: number; perWeek: number };
/** How many cases are already in progress when a run begins, as a card says ("about 20 in progress at any time"). */
export type InProgress = Said & { count: number };
export type Volume = Said & {
  perWeek: number;
  weeks: number;
  one: string;
  many: string;
  busy?: Busy[];
  inProgress?: InProgress;
  arrive?: Arrive;
};
/** When in the week cases come in, as a card says: in the office day, Monday to Friday (`office`), or at
 *  any hour of any day (`always`: "round the clock", "24/7", "any time"). */
export type Arrive = Said & { at: 'office' | 'always' };
// the values of a choice or a yes or no ("true", "false") with how often each comes, or the range of money or a number
export type Mix = Said & ({ shares: Record<string, number> } | { from: number; to: number });
export type Share = Said & { of: number };
export type Handles = Said & { cases: number; per: 'day' | 'week' };
export type Meets = Said & { everyWeeks: number; upTo: number };
export type People = Said & { count: number };
export type TimeRange = Said & { from: Hours; to: Hours };
/** The hours of the day a person works, on the days their role works: from `from` to `to`, hours of the day from 0 to 24, as
 *  a card says ("works 08:00 to 16:00" is {"from": 8, "to": 16}). */
export type WorkingHours = Said & { from: Hours; to: Hours };
/** What a role can take on: so many begun a day or a week, so many at a meeting, or so many people each on one case at a
 *  time. One of them or none, never two. */
export type Capacity =
  | { handles?: never; meets?: never; people?: never }
  | { handles: Handles; meets?: never; people?: never }
  | { handles?: never; meets: Meets; people?: never }
  | { handles?: never; meets?: never; people: People };

export type Flow = {
  v: 1;
  name: string;
  // written before a money value in a message or a view; £ when the flow names none
  currency: string;
  orgs: Org[];
  people: Person[];
  fields: Field[];
  steps: Step[];
  moves: Move[];
  ends: End[];
  reminders: Reminder[];
  messages: Message[];
  rules: Rule[];
  cases: Case[];
  target?: Target;
  actual?: Actual;
  volume?: Volume;
  // the hours of the day those with no `hours` of their own work, a system aside, when a control sets them (clock.ts)
  office?: WorkingHours;
  // when cases come in, set only in the flow a guess is tried in, which is made from the flow it is tried from so that the cases
  // keep coming in at its hours whatever the guess moves (guesses.ts, arriveHours.ts). flow.json never has it: parseFlow never
  // sets it and nothing writes it, and a person's control, which changes the flow itself, doesn't set it either
  arriving?: Clock;
};

export const DAYS: readonly Day[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const VIAS: readonly Via[] = ['email', 'letter', 'portal', 'call'];
export const FIELD_TYPES: readonly FieldType[] = ['money', 'number', 'text', 'choice', 'yesno'];
export const OPS: readonly Op[] = ['<', '<=', '=', '!=', '>=', '>', 'set'];
