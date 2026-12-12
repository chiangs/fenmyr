// The process a Process prototype runs, as the builder writes it to src/flow.json and parseFlow reads it. This folder is
// copied into each process prototype as it is, so nothing in it imports from outside it (tests/kitAlone.ts).
//
// How a case runs, which the engine follows (run.ts):
// - The clock is hours since Monday 09:00 of the case's first week, so the weekday of hour h is floor((h + 9) / 24) % 7
//   with Monday 0, and a day turns over at midnight. A step with `days` reached on one of those days starts when it is
//   reached, and on another at 09:00 of the next of them; until then it waits and does nothing. Its `takes` (the case's
//   own where it has one) counts from when it starts, and the step finishes then.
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
  | { kind: 'enter'; step: string }
  | { kind: 'reminder'; reminder: string }
  | { kind: 'end'; end: string };

type Part = { id: string; cards: string[] };

export type Org = Part & { name: string; internal: boolean };
export type Person = Part & {
  name: string;
  role: string;
  org?: string;
  system: boolean;
  authority: string[];
  sees: string[];
};
export type Field = Part & { label: string; type: FieldType; options: string[] };
export type Step = Part & {
  name: string;
  by: string;
  needs?: string;
  uses: string[];
  days: Day[];
  takes: Hours;
  join: boolean;
  sets: Record<string, Value>;
};
export type Move = Part & { from: string; to: string[]; choice?: string; if?: Cond; label?: string; optional?: true };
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
};

export const DAYS: readonly Day[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const VIAS: readonly Via[] = ['email', 'letter', 'portal', 'call'];
export const FIELD_TYPES: readonly FieldType[] = ['money', 'number', 'text', 'choice', 'yesno'];
export const OPS: readonly Op[] = ['<', '<=', '=', '!=', '>=', '>', 'set'];
