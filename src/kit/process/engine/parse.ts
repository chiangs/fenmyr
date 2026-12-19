import {
  type Case,
  type Cond,
  DAYS,
  type Day,
  type End,
  FIELD_TYPES,
  type Field,
  type Flow,
  type Message,
  type Move,
  OPS,
  type Org,
  type Person,
  type Reminder,
  type Rule,
  type Step,
  type Trigger,
  type Value,
  VIAS,
} from './flow.ts';
import { readHours } from './hours.ts';
import { readHowLong } from './howLong.ts';
import { optionalProblems } from './optionalMoves.ts';
import { shareProblems } from './shares.ts';
import { readCapacity, readMix, readShare, readStepTime, readVolume } from './volume.ts';

// flow.json comes from the builder, so it is read once here and every reference checked: a person, field, step, end,
// reminder or message named anywhere must exist. Each problem is reported with where it is, in words the builder and
// the person can act on, and a flow with any problem is not run. A flow with a name and no parts, which is how every new
// process prototype starts, is blank: it has no problem, and nothing in it to run yet. A target, an actual or a volume with
// no parts is still blank, since there is no process to hold them against, though one that is wrong is refused.

export type Parsed = { kind: 'ok'; flow: Flow } | { kind: 'empty' } | { kind: 'bad'; errors: string[] };

type Raw = Record<string, unknown>;
const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const ID = /^[\w-]{1,64}$/;
const SLOT = /\{([\w-]+)\}/g;
const MOST_ERRORS = 50;
const DEEPEST = 20;

type Item = { raw: Raw; id: string; at: string };
type Ids = {
  orgs: Set<string>;
  people: Set<string>;
  fields: Set<string>;
  steps: Set<string>;
  ends: Set<string>;
  reminders: Set<string>;
  messages: Set<string>;
};

// `v` as a value of `field`, or nothing where it is not one: a number for money and numbers, a yes or no, and for a choice
// one of its options. The checks on a case and on a control read a value through this too.
export function fitValue(field: Field | undefined, v: unknown): Value | undefined {
  const fits =
    field?.type === 'money' || field?.type === 'number'
      ? typeof v === 'number' && Number.isFinite(v)
      : field?.type === 'yesno'
        ? typeof v === 'boolean'
        : typeof v === 'string' && (field?.type !== 'choice' || field.options.includes(v));
  return fits && (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') ? v : undefined;
}

export function parseFlow(x: unknown): Parsed {
  const errors: string[] = [];
  const say = (at: string, what: string) => {
    if (errors.length < MOST_ERRORS) errors.push(`${at}: ${what}`);
  };
  if (!isRecord(x)) return { kind: 'bad', errors: ['flow.json does not hold an object'] };
  if (x.v !== 1) say('v', 'must be 1');
  const r = reader(say);
  const name = r.text(x, 'name', 'flow');
  const currency = typeof x.currency === 'string' && x.currency.trim() ? x.currency.trim() : '£';

  const items = (key: string): Item[] => {
    const list = x[key];
    if (list === undefined) return [];
    if (!Array.isArray(list)) {
      say(key, 'must be a list');
      return [];
    }
    const seen = new Set<string>();
    return list.flatMap((raw: unknown, i): Item[] => {
      const at = `${key}[${i}]`;
      if (!isRecord(raw)) {
        say(at, 'must be an object');
        return [];
      }
      const id = raw.id;
      if (typeof id !== 'string' || !ID.test(id)) {
        say(at, 'needs an id of letters, digits, - or _');
        return [];
      }
      if (seen.has(id)) {
        say(`${key}.${id}`, 'has the same id as another');
        return [];
      }
      seen.add(id);
      return [{ raw, id, at: `${key}.${id}` }];
    });
  };
  const all = {
    orgs: items('orgs'),
    people: items('people'),
    fields: items('fields'),
    steps: items('steps'),
    moves: items('moves'),
    ends: items('ends'),
    reminders: items('reminders'),
    messages: items('messages'),
    rules: items('rules'),
    cases: items('cases'),
  };
  const set = (list: Item[]) => new Set(list.map(i => i.id));
  const ids: Ids = {
    orgs: set(all.orgs),
    people: set(all.people),
    fields: set(all.fields),
    steps: set(all.steps),
    ends: set(all.ends),
    reminders: set(all.reminders),
    messages: set(all.messages),
  };
  for (const id of ids.ends) if (ids.steps.has(id)) say(`ends.${id}`, 'has the same id as a step');
  const blank = Object.values(all).every(list => list.length === 0);
  if (!all.steps.length && !blank) say('steps', 'needs at least one step');

  const ref = (at: string, key: string, id: unknown, within: { has(id: string): boolean }, what: string) => {
    if (typeof id === 'string' && within.has(id)) return id;
    say(at, `${key} names ${what} that doesn't exist (${String(id)})`);
    return '';
  };
  const refs = (o: Raw, at: string, key: string, within: { has(id: string): boolean }, what: string) =>
    r.list(o, key, at).filter(id => ref(at, key, id, within, what) !== '');
  const slots = (text: string, at: string) => {
    for (const [, slot] of text.matchAll(SLOT))
      if (slot && slot !== 'waited' && !ids.fields.has(slot)) say(at, `{${slot}} names a field that doesn't exist`);
  };

  const orgs = all.orgs.map(
    ({ raw, id, at }): Org => ({
      id,
      name: r.text(raw, 'name', at),
      internal: raw.internal !== false,
      cards: r.list(raw, 'cards', at),
    }),
  );
  const people = all.people.map(({ raw, id, at }): Person => {
    const org = raw.org === undefined ? undefined : ref(at, 'org', raw.org, ids.orgs, 'an organisation');
    return {
      id,
      name: r.text(raw, 'name', at),
      role: typeof raw.role === 'string' ? raw.role : '',
      ...(org ? { org } : {}),
      system: raw.system === true,
      authority: r.list(raw, 'authority', at),
      sees: refs(raw, at, 'sees', ids.fields, 'a field'),
      ...readCapacity(raw, at, say, r.list),
      ...readHours(raw, at, say, r.list),
      cards: r.list(raw, 'cards', at),
    };
  });
  const fields = all.fields.map(({ raw, id, at }): Field => {
    const type = FIELD_TYPES.find(t => t === raw.type);
    if (!type) say(at, `type must be one of ${FIELD_TYPES.join(', ')}`);
    const options = r.list(raw, 'options', at);
    if (type === 'choice' && !options.length) say(at, 'a choice field needs options');
    const cards = r.list(raw, 'cards', at);
    const field: Field = { id, label: r.text(raw, 'label', at), type: type ?? 'text', options, cards };
    return { ...field, ...readMix(field, raw, at, say, r.list) };
  });
  const fieldById = new Map(fields.map(f => [f.id, f]));
  const value = (at: string, field: string, v: unknown): Value | undefined => {
    const got = fitValue(fieldById.get(field), v);
    if (got === undefined) say(at, `${field} can't be ${JSON.stringify(v)}`);
    return got;
  };
  const values = (o: Raw, key: string, at: string): Record<string, Value> => {
    const m = o[key];
    if (m === undefined) return {};
    if (!isRecord(m)) {
      say(at, `${key} must be an object`);
      return {};
    }
    const out: Record<string, Value> = {};
    for (const [k, v] of Object.entries(m)) {
      if (!ref(at, key, k, ids.fields, 'a field')) continue;
      const got = value(`${at}.${key}`, k, v);
      if (got !== undefined) out[k] = got;
    }
    return out;
  };

  const cond = (c: unknown, at: string, depth = 0): Cond | undefined => {
    if (depth > DEEPEST) {
      say(at, 'nests conditions too deeply');
      return undefined;
    }
    if (!isRecord(c)) {
      say(at, 'a condition must be an object');
      return undefined;
    }
    const many = (list: unknown): Cond[] => {
      if (Array.isArray(list)) return list.flatMap((e: unknown) => cond(e, at, depth + 1) ?? []);
      say(at, 'all and any take a list');
      return [];
    };
    if ('all' in c) return { kind: 'all', of: many(c.all) };
    if ('any' in c) return { kind: 'any', of: many(c.any) };
    if ('not' in c) {
      const of = cond(c.not, at, depth + 1);
      return of && { kind: 'not', of };
    }
    if ('visited' in c) return { kind: 'visited', step: ref(at, 'visited', c.visited, ids.steps, 'a step') };
    if ('ended' in c) return { kind: 'ended', end: ref(at, 'ended', c.ended, ids.ends, 'an end') };
    if ('knows' in c)
      return {
        kind: 'knows',
        person: ref(at, 'knows', c.knows, ids.people, 'a person'),
        field: ref(at, 'field', c.field, ids.fields, 'a field'),
      };
    if ('field' in c) {
      const field = ref(at, 'field', c.field, ids.fields, 'a field');
      const op = OPS.find(o => o === c.op);
      if (!op) {
        say(at, `op must be one of ${OPS.join(' ')}`);
        return undefined;
      }
      if (op === 'set') return { kind: 'field', field, op };
      const v = field ? value(at, field, c.value) : undefined;
      return v === undefined ? undefined : { kind: 'field', field, op, value: v };
    }
    say(at, 'a condition needs all, any, not, field, visited, ended or knows');
    return undefined;
  };
  const steps = all.steps.map(({ raw, id, at }): Step => {
    const days = r.list(raw, 'days', at).flatMap((d): Day[] => {
      const day = DAYS.find(x => x === d);
      if (day) return [day];
      say(at, `${d} is not a day (${DAYS.join(' ')})`);
      return [];
    });
    const needs = typeof raw.needs === 'string' && raw.needs ? raw.needs : undefined;
    if (raw.join !== undefined && raw.join !== 'all')
      say(
        at,
        `join must be "all" or left out, not ${JSON.stringify(raw.join)}: write "join": "all", or take "join" off`,
      );
    return {
      id,
      name: r.text(raw, 'name', at),
      by: ref(at, 'by', raw.by, ids.people, 'a person'),
      ...(needs ? { needs } : {}),
      uses: refs(raw, at, 'uses', ids.fields, 'a field'),
      days,
      ...readStepTime(r.hours(raw, 'takes', at) ?? 0, raw, at, say, r.list),
      join: raw.join === 'all',
      sets: values(raw, 'sets', at),
      cards: r.list(raw, 'cards', at),
    };
  });
  const targets = { has: (id: string) => ids.steps.has(id) || ids.ends.has(id) };
  const choicesAt = new Map<string, Set<string>>();
  const moves = all.moves.map(({ raw, id, at }): Move => {
    const from = ref(at, 'from', raw.from, ids.steps, 'a step');
    const to = (Array.isArray(raw.to) ? raw.to : [raw.to]).filter(t => ref(at, 'to', t, targets, 'a step or an end'));
    if (!to.length) say(at, 'needs somewhere to go');
    const choice = typeof raw.choice === 'string' && raw.choice ? raw.choice : undefined;
    if (choice && from) choicesAt.set(from, (choicesAt.get(from) ?? new Set()).add(choice));
    const when = raw.if === undefined ? undefined : cond(raw.if, `${at}.if`);
    const label = typeof raw.label === 'string' && raw.label ? raw.label : undefined;
    if (raw.optional !== undefined && raw.optional !== true) say(at, 'optional must be true, or left out');
    return {
      id,
      from,
      to: to.filter(t => typeof t === 'string'),
      ...(choice ? { choice } : {}),
      ...(when ? { if: when } : {}),
      ...(label ? { label } : {}),
      ...(raw.optional === true ? { optional: true } : {}),
      ...readShare(raw, choice, at, say, r.list),
      cards: r.list(raw, 'cards', at),
    };
  });
  for (const p of [...optionalProblems(moves), ...shareProblems(moves)]) say(p.at, p.what);
  const ends = all.ends.map(
    ({ raw, id, at }): End => ({ id, name: r.text(raw, 'name', at), cards: r.list(raw, 'cards', at) }),
  );
  const reminders = all.reminders.map(({ raw, id, at }): Reminder => {
    const every = raw.every === undefined ? undefined : r.hours(raw, 'every', at, true);
    return {
      id,
      at: ref(at, 'at', raw.at, ids.steps, 'a step'),
      after: r.hours(raw, 'after', at, true) ?? 0,
      ...(every ? { every } : {}),
      send: ref(at, 'send', raw.send, ids.messages, 'a message'),
      cards: r.list(raw, 'cards', at),
    };
  });
  const trigger = (on: unknown, at: string): Trigger => {
    const o = isRecord(on) ? on : {};
    if ('enter' in o) return { kind: 'enter', step: ref(at, 'on.enter', o.enter, ids.steps, 'a step') };
    if ('reminder' in o)
      return { kind: 'reminder', reminder: ref(at, 'on.reminder', o.reminder, ids.reminders, 'a reminder') };
    if ('end' in o) return { kind: 'end', end: ref(at, 'on.end', o.end, ids.ends, 'an end') };
    say(at, 'on needs enter, reminder or end');
    return { kind: 'enter', step: '' };
  };
  const messages = all.messages.map(({ raw, id, at }): Message => {
    const via = VIAS.find(v => v === raw.via);
    if (!via) say(at, `via must be one of ${VIAS.join(', ')}`);
    const subject = r.text(raw, 'subject', at),
      text = typeof raw.text === 'string' ? raw.text : '';
    slots(`${subject} ${text}`, at);
    return {
      id,
      to: ref(at, 'to', raw.to, ids.people, 'a person'),
      via: via ?? 'email',
      on: trigger(raw.on, at),
      subject,
      text,
      cards: r.list(raw, 'cards', at),
    };
  });
  const rules = all.rules.map(({ raw, id, at }): Rule => {
    const when = raw.if === undefined ? undefined : cond(raw.if, `${at}.if`);
    const must = cond(raw.must, `${at}.must`) ?? { kind: 'all', of: [] };
    if (raw.when !== undefined && raw.when !== 'end' && raw.when !== 'always') say(at, 'when must be end or always');
    return {
      id,
      text: r.text(raw, 'text', at),
      ...(when ? { if: when } : {}),
      must,
      when: raw.when === 'always' ? 'always' : 'end',
      cards: r.list(raw, 'cards', at),
    };
  });
  const cases = all.cases.map(({ raw, id, at }): Case => {
    const choices: Record<string, string[]> = {};
    const picked = isRecord(raw.choices) ? raw.choices : {};
    for (const [step, c] of Object.entries(picked)) {
      if (!ref(at, 'choices', step, ids.steps, 'a step')) continue;
      const list = (Array.isArray(c) ? c : [c]).filter(x => typeof x === 'string');
      const offered = choicesAt.get(step);
      for (const x of list)
        if (!offered?.has(x)) say(`${at}.choices.${step}`, `no move from ${step} is chosen by "${x}"`);
      if (list.length) choices[step] = list;
    }
    const takes: Record<string, number> = {};
    const timed = isRecord(raw.takes) ? raw.takes : {};
    for (const [step, h] of Object.entries(timed)) {
      if (!ref(at, 'takes', step, ids.steps, 'a step')) continue;
      if (typeof h === 'number' && Number.isFinite(h) && h >= 0) takes[step] = h;
      else say(`${at}.takes.${step}`, 'must be a number of hours');
    }
    return {
      id,
      name: r.text(raw, 'name', at),
      values: values(raw, 'values', at),
      choices,
      takes,
      cards: r.list(raw, 'cards', at),
    };
  });

  const howLong = { ...readHowLong(x, say, r.list), ...readVolume(x, say, r.list) };
  const lists = { orgs, people, fields, steps, moves, ends, reminders, messages, rules, cases };
  if (errors.length) return { kind: 'bad', errors };
  if (blank) return { kind: 'empty' };
  return { kind: 'ok', flow: { v: 1, name, currency, ...lists, ...howLong } };
}

// the readers for one flow, each reporting what it can't read through `say`
function reader(say: (at: string, what: string) => void) {
  return {
    text(o: Raw, key: string, at: string) {
      const v = o[key];
      if (typeof v === 'string' && v.trim()) return v;
      say(at, `${key} must be text`);
      return '';
    },
    list(o: Raw, key: string, at: string): string[] {
      const v = o[key];
      if (v === undefined) return [];
      if (Array.isArray(v) && v.every(e => typeof e === 'string')) return v.filter(e => typeof e === 'string');
      say(at, `${key} must be a list of text`);
      return [];
    },
    hours(o: Raw, key: string, at: string, above = false) {
      const v = o[key];
      if (typeof v === 'number' && Number.isFinite(v) && (above ? v > 0 : v >= 0)) return v;
      say(at, `${key} must be a number of hours${above ? ' above 0' : ''}`);
      return undefined;
    },
  };
}
