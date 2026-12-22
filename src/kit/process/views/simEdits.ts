import type { Flow } from '../engine/flow.ts';
import { ALL } from '../engine/numberControls.ts';
import { isFull } from '../engine/shareMoves.ts';
import { sharesAt } from '../engine/shares.ts';
import { withTweaks } from '../engine/tweaks.ts';
import { MOST_EVERY, MOST_WEEKS } from '../engine/volume.ts';
import type { Edit } from './simAssume.ts';
import { CLOCK, hoursIn, inUnit, type Scale, type Unit, unitFor } from './simTime.ts';

// What a number typed into Simulate's panel does: the words read as a number or refused with why, the controls it sets (one
// control for a number, a pair for what a person handles or when they meet, and the others at a step that moves with a share),
// what puts a number back to what the flow said, and whether the flow the controls would give takes it. Pure.

/** The controls a change sets: each key after `flow.` as engine/tweaks.ts has it, with its value. */
export type Update = Record<string, unknown>;

/** What the page keeps of the process to change it: the flow as written (before any control), the flow as the controls set it
 *  with nothing being tried, the controls, and what they changed nothing of. */
export type Edits = { written: Flow; base: Flow; controls: Record<string, unknown>; ignored: string[] };

type Kind = 'perWeek' | 'weeks' | 'percent' | 'cases' | 'everyWeeks' | 'upTo' | 'time' | 'hour';
const WHOLE = /^\d+$/;
const DECIMAL = /^\d+(\.\d+)?$|^\.\d+$/;
// an hour of the day as a clock says it, 9, 09:00 or 17:30
const HOUR_TEXT = /^(\d{1,2})(?:[:.](\d{2}))?$/;

// `t` as an hour of the day from 0 to 24, 17:30 being 17.5, or nothing when it is none
function hourOf(t: string): number | undefined {
  const m = HOUR_TEXT.exec(t);
  if (!m) return undefined;
  const [h, min] = [Number(m[1]), Number(m[2] ?? 0)];
  return min < 60 && h * 60 + min <= 24 * 60 ? Math.round((h + min / 60) * 1e6) / 1e6 : undefined;
}

/** `text` as the number a box of this kind holds, or why it isn't one. A percentage takes its sign or not. */
export function readNumber(text: string, kind: Kind): number | string {
  const t = text.trim().replace(/%$/, '').trim();
  switch (kind) {
    case 'perWeek': {
      const v = DECIMAL.test(t) ? Number(t) : Number.NaN;
      return v > 0 ? v : 'Use a number above 0, such as 6 or 2.5.';
    }
    case 'percent': {
      const v = DECIMAL.test(t) ? Number(t) : Number.NaN;
      return v >= 0 && v <= 100 ? Math.round(v * 1e4) / 1e6 : 'Use a percentage from 0 to 100, such as 35.';
    }
    case 'weeks': {
      const v = WHOLE.test(t) ? Number(t) : Number.NaN;
      return v >= 1 && v <= MOST_WEEKS ? v : `Use a whole number of weeks from 1 to ${MOST_WEEKS}.`;
    }
    case 'everyWeeks': {
      const v = WHOLE.test(t) ? Number(t) : Number.NaN;
      return v >= 1 && v <= MOST_EVERY ? v : `Use a whole number of weeks from 1 to ${MOST_EVERY}.`;
    }
    case 'time': {
      const v = DECIMAL.test(t) ? Number(t) : Number.NaN;
      return v >= 0 ? v : 'Use a number of 0 or more, such as 2 or 1.5.';
    }
    case 'hour':
      return hourOf(t) ?? 'Use an hour of the day from 00:00 to 24:00, such as 9, 08:30 or 17:00.';
    case 'cases':
    case 'upTo': {
      const v = WHOLE.test(t) ? Number(t) : Number.NaN;
      return v >= 1 ? v : 'Use a whole number above 0.';
    }
    default: {
      const unhandled: never = kind;
      return unhandled;
    }
  }
}

const people = (id: string, field: string): string => `flow.people.${id}.${field}`;

/** How a step's time is shown in its box: in the unit the person chose while it reads exactly in it to a tenth, and else in
 *  the one it reads best in, so a time put back is never shown rounded into a unit it doesn't fit. A step's work is shown on
 *  the `scale` of its role's working days. */
export function timeShown(hours: number, chosen?: Unit, scale: Scale = CLOCK): { figure: number; unit: Unit } {
  const fits = (u: Unit) => Math.abs(inUnit(hours, u, scale) * hoursIn(u, scale) - hours) < 1e-6;
  const unit = chosen !== undefined && fits(chosen) ? chosen : unitFor(hours, scale);
  return { figure: inUnit(hours, unit, scale), unit };
}

/** The control that sets how long a step takes, `figure` of `unit`. */
export const takesUpdate = (step: string, figure: number, unit: Unit): Update => ({
  [`flow.steps.${step}.takes`]: Math.round(figure * hoursIn(unit) * 1e6) / 1e6,
});

/** The control that sets how much of a step's time is work, `figure` of `unit` on the `scale` of the working days it is done
 *  in. */
export const workUpdate = (step: string, figure: number, unit: Unit, scale: Scale = CLOCK): Update => ({
  [`flow.steps.${step}.work`]: Math.round(figure * hoursIn(unit, scale) * 1e6) / 1e6,
});

/** The control that says all of a step's time is work, one of its role's people busy for all of the hours they work in it, as
 *  the guess has it, but said. */
export const allWorkUpdate = (step: string): Update => ({ [`flow.steps.${step}.work`]: ALL });

/** The controls that set the hours 8 in 10 visits to a step take, from the quickest to the slowest, as `figure`s of `unit`. */
export const rangeUpdate = (step: string, from: number, to: number, unit: Unit): Update => ({
  [`flow.steps.${step}.takesRange.from`]: Math.round(from * hoursIn(unit) * 1e6) / 1e6,
  [`flow.steps.${step}.takesRange.to`]: Math.round(to * hoursIn(unit) * 1e6) / 1e6,
});

/** The controls that set the hours of the day a role works, or with no role (''), everyone with no hours of their own. */
export const dayUpdate = (person: string, from: number, to: number): Update =>
  person === ''
    ? { 'flow.office.from': from, 'flow.office.to': to }
    : { [people(person, 'hours.from')]: from, [people(person, 'hours.to')]: to };

/** The control that sets how many people a role has. */
export const peopleUpdate = (person: string, count: number): Update => ({ [people(person, 'people.count')]: count });

/** The controls that set how many start in a week, or for how many weeks. */
export const volumeUpdate = (field: 'perWeek' | 'weeks', v: number): Update => ({ [`flow.volume.${field}`]: v });

/** The controls that give a role a limit of this kind, or change it: both numbers of the pair, so that neither is filled with
 *  the least that reads. */
export const limitUpdate = (
  person: string,
  kind: 'handles' | 'meets',
  a: number,
  b: number | 'day' | 'week',
): Update =>
  kind === 'handles'
    ? { [people(person, 'handles.cases')]: a, [people(person, 'handles.per')]: b }
    : { [people(person, 'meets.everyWeeks')]: a, [people(person, 'meets.upTo')]: b };

/** The controls that take a role's limit away. */
export const awayUpdate = (person: string, kind: 'handles' | 'meets' | 'people'): Update =>
  kind === 'handles'
    ? { [people(person, 'handles.cases')]: null, [people(person, 'handles.per')]: null }
    : kind === 'meets'
      ? { [people(person, 'meets.everyWeeks')]: null, [people(person, 'meets.upTo')]: null }
      : { [people(person, 'people.count')]: null };

const shareKeys = (flow: Flow, step: string): Record<string, string> =>
  Object.fromEntries(
    sharesAt(flow, step).flatMap(s => {
      const move = flow.moves.find(m => m.from === step && m.choice === s.choice);
      return move ? [[s.choice, `flow.moves.${move.id}.share`]] : [];
    }),
  );

// parts to a millionth that add up to exactly `total`, the rounding given to the largest
function wholeOf(parts: number[], total: number): number[] {
  const out = parts.map(p => Math.round(p * 1e6) / 1e6);
  const at = out.indexOf(Math.max(...out));
  out[at] = Math.round(((out[at] ?? 0) + total - out.reduce((a, b) => a + b, 0)) * 1e6) / 1e6;
  return out;
}

/** The controls that set how often a choice is made. Where the step's shares move together the others follow the one set, but
 *  when every other is one the person set already there is none left to follow, so they move with it in proportion here. */
export function shareUpdate(edits: Edits, edit: Extract<Edit, { kind: 'share' }>, of: number): Update {
  const { written, base } = edits;
  const update: Update = { [edit.key]: of };
  if (!isFull(written.moves, edit.step)) return update;
  const others = sharesAt(base, edit.step).filter(s => s.choice !== edit.choice);
  if (others.length === 0 || others.some(s => s.from !== 'control')) return update;
  const keys = shareKeys(base, edit.step);
  const held = others.reduce((sum, s) => sum + s.share, 0);
  const parts = wholeOf(
    others.map(s => (held > 0 ? (s.share * (1 - of)) / held : (1 - of) / others.length)),
    1 - of,
  );
  others.forEach((s, i) => {
    const key = keys[s.choice];
    if (key) update[key] = parts[i];
  });
  return update;
}

// the same controls, each taking its number away
const nulls = (update: Update): Update => Object.fromEntries(Object.keys(update).map(key => [key, null]));

/** The controls that put a number back to what the flow said. A share takes the others at its step with it, since they only
 *  moved with it; a role's limit goes back to the whole of what it was, handles, meets, people or none. */
export function putBackUpdate(edits: Edits, edit: Edit | { kind: 'limit'; person: string }): Update {
  const { written, controls } = edits;
  switch (edit.kind) {
    case 'volume': {
      const was = written.volume;
      return was ? { ...volumeUpdate('perWeek', was.perWeek), ...volumeUpdate('weeks', was.weeks) } : {};
    }
    case 'takes': {
      const was = written.steps.find(s => s.id === edit.step);
      return was ? { [`flow.steps.${edit.step}.takes`]: was.takes } : {};
    }
    case 'work': {
      const was = written.steps.find(s => s.id === edit.step);
      return was ? { [`flow.steps.${edit.step}.work`]: was.allWork === true ? ALL : (was.work ?? null) } : {};
    }
    case 'spread': {
      const was = written.steps.find(s => s.id === edit.step)?.takesRange;
      const [from, to] = [`flow.steps.${edit.step}.takesRange.from`, `flow.steps.${edit.step}.takesRange.to`];
      return { [from]: was?.from ?? null, [to]: was?.to ?? null };
    }
    case 'hours': {
      const was = edit.person === '' ? written.office : written.people.find(p => p.id === edit.person)?.hours;
      return was ? dayUpdate(edit.person, was.from, was.to) : nulls(dayUpdate(edit.person, 0, 0));
    }
    case 'share': {
      const keys = shareKeys(written, edit.step);
      const all = isFull(written.moves, edit.step);
      return Object.fromEntries(
        sharesAt(written, edit.step).flatMap(s => {
          const key = keys[s.choice];
          return key && (all || s.choice === edit.choice) ? [[key, s.share]] : [];
        }),
      );
    }
    case 'handles':
    case 'meets':
    case 'people':
    case 'nolimit':
    case 'limit': {
      const was = written.people.find(p => p.id === edit.person);
      const want: [string, unknown][] = [
        ['handles.cases', was?.handles?.cases],
        ['handles.per', was?.handles?.per],
        ['meets.everyWeeks', was?.meets?.everyWeeks],
        ['meets.upTo', was?.meets?.upTo],
        ['people.count', was?.people?.count],
      ];
      return Object.fromEntries(
        want.flatMap(([field, value]) => {
          const key = people(edit.person, field);
          if (value !== undefined) return [[key, value]];
          return controls[key] === undefined || controls[key] === null ? [] : [[key, null]];
        }),
      );
    }
    default: {
      const unhandled: never = edit;
      return unhandled;
    }
  }
}

/** Why the controls of `update`, set on top of the ones there are, would change nothing, or nothing when the flow takes them. */
export function refusal(edits: Edits, update: Update): string | undefined {
  const { ignored } = withTweaks(edits.written, { ...edits.controls, ...update });
  const keys = Object.keys(update);
  const hit = ignored.find(i => keys.some(k => i.startsWith(`${k}: `)));
  return hit?.slice(hit.indexOf(': ') + 2);
}
