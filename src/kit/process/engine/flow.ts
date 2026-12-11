// The process a Process prototype runs, as the builder writes it to src/flow.json and parseFlow reads it. This folder is
// copied into each process prototype as it is, so nothing in it imports from outside it (tests/kitAlone.ts).
//
// How a case runs, which the engine follows:
// - The clock is hours since Monday 09:00 of the case's first week. A step with `days` starts only on one of those days,
//   at 09:00 of the next one when it is reached on another, and its `takes` counts from when it starts.
// - A case starts at the first step and holds a set of active steps. When a step finishes, the first of its moves, in
//   order, whose `choice` is the case's choice there (or has none) and whose `if` holds is taken. A move to several
//   steps starts them all at once. A step with no move that applies ends its branch quietly.
// - A step with `join` starts once it has been reached and no other active step can still reach it.
// - Reaching an end ends that branch, and the case ends when no step is active. Its outcome is the last end reached.
// - A person knows a field once they act in a step and can see it (`sees`), or once a message to them names it as a
//   `{field}` slot. `{waited}` in a reminder's message is how long the step has waited.
// - A rule `when: 'end'` is checked as the case ends; `when: 'always'` after every event. Either breaks when its `if`
//   holds (or it has none) and its `must` does not.
// - Every part names the board cards it came from in `cards`, by id, so a change build can tell which parts no card
//   asked to change. A step or a move made from one card or wire takes that card's or wire's id.

type Hours = number;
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
export type Move = Part & { from: string; to: string[]; choice?: string; if?: Cond; label?: string };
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
};

export const DAYS: readonly Day[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const VIAS: readonly Via[] = ['email', 'letter', 'portal', 'call'];
export const FIELD_TYPES: readonly FieldType[] = ['money', 'number', 'text', 'choice', 'yesno'];
export const OPS: readonly Op[] = ['<', '<=', '=', '!=', '>=', '>', 'set'];
