import type { Cond, Flow, Hours, Message, Value } from './flow.ts';

// What a condition or a message slot reads of a case so far. The engine's State has all of it.
type Look = {
  flow: Pick<Flow, 'fields' | 'currency'>;
  values: Record<string, Value>;
  visits: Record<string, number>;
  ended: string[];
  known: Record<string, string[]>;
};

type FieldCond = Extract<Cond, { kind: 'field' }>;

const SLOT = /\{([\w-]+)\}/g;

// a field with nothing typed in is as good as missing, whether it is compared as set, written into a message or known
const present = (v: Value | undefined): v is Value => v !== undefined && v !== '';

export function holds(c: Cond, look: Look): boolean {
  switch (c.kind) {
    case 'all':
      return c.of.every(x => holds(x, look));
    case 'any':
      return c.of.some(x => holds(x, look));
    case 'not':
      return !holds(c.of, look);
    case 'field':
      return compare(c, look.values[c.field]);
    case 'visited':
      return (look.visits[c.step] ?? 0) > 0;
    case 'ended':
      return look.ended.includes(c.end);
    case 'knows':
      return look.known[c.person]?.includes(c.field) ?? false;
    default: {
      const unhandled: never = c;
      return unhandled;
    }
  }
}

// A field with no value fails every comparison except !=, and only numbers are put in order.
function compare({ op, value }: FieldCond, got: Value | undefined): boolean {
  if (op === 'set') return present(got);
  if (got === undefined) return op === '!=';
  if (op === '=') return got === value;
  if (op === '!=') return got !== value;
  if (typeof got !== 'number' || typeof value !== 'number') return false;
  switch (op) {
    case '<':
      return got < value;
    case '<=':
      return got <= value;
    case '>':
      return got > value;
    case '>=':
      return got >= value;
    default: {
      const unhandled: never = op;
      return unhandled;
    }
  }
}

// `text` with each {field} written out from the values; a slot with nothing to write stays as it is. `waited`, for a
// reminder, is what {waited} says.
export function fill(text: string, look: Look, waited?: Hours): string {
  return text.replace(SLOT, (slot, name: string) => {
    if (name === 'waited' && waited !== undefined) return hoursText(waited);
    const v = look.values[name];
    return present(v) ? show(v, look.flow.fields.find(f => f.id === name)?.type === 'money', look.flow.currency) : slot;
  });
}

// the fields in `fields` that have a value
export const filled = (fields: string[], look: Look): string[] => fields.filter(f => present(look.values[f]));

// the fields `text` names in its slots, each once
function slotsIn(text: string): string[] {
  const names = [...text.matchAll(SLOT)].flatMap(m => (m[1] && m[1] !== 'waited' ? [m[1]] : []));
  return [...new Set(names)];
}

// the fields `text` names whose slots fill, each once, for the person it is sent to to come to know
export const named = (text: string, look: Look): string[] => filled(slotsIn(text), look);

const slots = new WeakMap<Message, string[]>();
/** The fields a message names whose slots fill, as `named` says, with its slots read once for each message, since a
 *  simulation sends the same ones many times over. */
export function told(m: Message, look: Look): string[] {
  const names = slots.get(m) ?? slotsIn(`${m.subject} ${m.text}`);
  slots.set(m, names);
  return filled(names, look);
}

export function show(v: Value, money: boolean, currency: string): string {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v !== 'number' || !money) return String(v);
  const [whole = '', pence] = Math.abs(v)
    .toFixed(Number.isInteger(v) ? 0 : 2)
    .split('.');
  return `${v < 0 ? '-' : ''}${currency}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${pence ? `.${pence}` : ''}`;
}

// "3 days 4 h 30 min": days, hours and minutes, each left out when none, to the nearest minute, so the sum of lengths
// that don't add up exactly still reads as a whole one; "0 h" for no time at all. A day is `day` hours: 24 on the clock, or a
// role's working day for its work, so the hours and minutes are those left in the day.
export function hoursText(h: Hours, day: Hours = 24): string {
  const minutes = Math.round(h * 60);
  const inDay = Math.round(day * 60);
  const days = Math.floor(minutes / inDay);
  const rest = minutes % inDay;
  const hours = Math.floor(rest / 60);
  const parts = [
    days ? `${days} ${days === 1 ? 'day' : 'days'}` : '',
    hours ? `${hours} h` : '',
    rest % 60 ? `${rest % 60} min` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : '0 h';
}
