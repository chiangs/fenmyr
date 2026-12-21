import { workUnits } from '../engine/clock.ts';
import { hoursText } from '../engine/cond.ts';
import { type Change, diffFlows } from '../engine/diff.ts';
import type { Flow, Step } from '../engine/flow.ts';
import { actualText, targetText } from '../engine/howLong.ts';
import { handlesWords, meetsWords, mixValues, peopleWords, percent, volumeWhole } from '../engine/numberWords.ts';
import { condText, endName, fieldLabel, orgName, personName, stepName, targetName } from '../engine/words.ts';
import { moveWords } from './caseWords.ts';
import { andList } from './roleWords.ts';

// What differs between an earlier version of the process and the one running, in the words a person would use: a line for
// each part added, removed or changed, and for each step whose paths out are tried in another order, which a comparison
// of the parts alone does not see. Where each case and each person stood in the earlier version, so the views can keep
// them there. Pure, so Node can read it without drawing anything.

type PartName = Exclude<Change['part'], 'flow'>;

// A part's name in a sentence: the kind of part and its name, as the flow where it stands has it
function phrase(flow: Flow, part: PartName, id: string): string {
  switch (part) {
    case 'orgs':
      return `the organisation ${orgName(flow, id)}`;
    case 'people':
      return `the person ${personName(flow, id)}`;
    case 'fields':
      return `the field ${fieldLabel(flow, id)}`;
    case 'steps':
      return `the step ${stepName(flow, id)}`;
    case 'ends':
      return `the end ${endName(flow, id)}`;
    case 'moves': {
      const m = flow.moves.find(x => x.id === id);
      return `the path ${m ? moveWords(flow, m).path : id}`;
    }
    case 'reminders': {
      const r = flow.reminders.find(x => x.id === id);
      return `the reminder at ${r ? stepName(flow, r.at) : id}`;
    }
    case 'messages':
      return `the message “${flow.messages.find(x => x.id === id)?.subject ?? id}”`;
    case 'rules':
      return `the rule “${flow.rules.find(x => x.id === id)?.text ?? id}”`;
    case 'cases':
      return `the case ${flow.cases.find(x => x.id === id)?.name ?? id}`;
    default: {
      const unhandled: never = part;
      return unhandled;
    }
  }
}

// What the condition on a path adds to its name, so two paths between the same steps can be told apart
function more(flow: Flow, part: PartName, id: string): string {
  const m = part === 'moves' ? flow.moves.find(x => x.id === id) : undefined;
  const how = m ? moveWords(flow, m).how : '';
  return how === '' ? '' : `, ${how}`;
}

// A key of a part as one version has it, in a few words, by the part and the key. A key with nothing better to say than
// that it differs has none.
type Says<T> = Record<string, (flow: Flow, item: T) => string>;
type Sayer = (flow: Flow, id: string) => string | undefined;
function sayer<T extends { id: string }>(
  items: (flow: Flow) => T[],
  says: Says<T>,
): (key: string) => Sayer | undefined {
  return key => {
    const say = says[key];
    if (!say) return undefined;
    return (flow, id) => {
      const item = items(flow).find(x => x.id === id);
      return item && say(flow, item);
    };
  };
}
const forStep = (f: Flow, id: string | undefined) => (id === undefined ? '' : stepName(f, id));

// how much of a step is work, whether its hours or all of it, which are one change when a step goes from one to the other. Its
// hours are in its role's working days, as the box where they are typed counts them
function workWords(flow: Flow, s: Step): string {
  if (s.work !== undefined) return `is ${hoursText(s.work, workUnits(flow, s.id).day)} of work`;
  return s.allWork === true ? 'is all work' : 'has no set work';
}

const SAYS: Record<PartName, (key: string) => Sayer | undefined> = {
  moves: sayer(f => f.moves, {
    if: (f, m) => (m.if === undefined ? 'taken whatever the case' : `taken when ${condText(m.if, f)}`),
    choice: (_, m) => (m.choice === undefined ? 'taken after any choice' : `taken after ${m.choice}`),
    optional: (_, m) => (m.optional ? 'an optional path' : 'not optional'),
    from: (f, m) => `leaves ${stepName(f, m.from)}`,
    to: (f, m) => `leads to ${andList(m.to.map(t => targetName(f, t)))}`,
    share: (_, m) =>
      m.share === undefined
        ? 'chosen as often as the other choices leave'
        : `chosen ${percent(m.share.of)} of the time`,
  }),
  steps: sayer(f => f.steps, {
    name: (_, s) => `called ${s.name}`,
    takes: (_, s) => `takes ${hoursText(s.takes)}`,
    takesRange: (_, s) =>
      s.takesRange === undefined
        ? 'has no range of its own'
        : `varies from ${hoursText(s.takesRange.from)} to ${hoursText(s.takesRange.to)}`,
    work: workWords,
    allWork: workWords,
    by: (f, s) => `done by ${personName(f, s.by)}`,
    days: (_, s) => (s.days.length === 0 ? 'works on any day' : `works on ${s.days.join(', ')}`),
    join: (_, s) => (s.join ? 'waits for every step before it' : 'does not wait for other steps'),
    needs: (_, s) => (s.needs === undefined ? 'needs no authority' : `needs “${s.needs}”`),
  }),
  reminders: sayer(f => f.reminders, {
    after: (_, r) => `goes ${hoursText(r.after)} after its step starts`,
    every: (_, r) => (r.every === undefined ? 'is sent once' : `is sent every ${hoursText(r.every)}`),
    at: (f, r) => `is at ${forStep(f, r.at)}`,
  }),
  rules: sayer(f => f.rules, {
    text: (_, r) => `says “${r.text}”`,
    must: (f, r) => `needs ${condText(r.must, f)}`,
    if: (f, r) => (r.if === undefined ? 'applies to every case' : `applies when ${condText(r.if, f)}`),
    when: (_, r) => (r.when === 'always' ? 'is checked after every event' : 'is checked as a case ends'),
  }),
  people: sayer(f => f.people, {
    name: (_, p) => `called ${p.name}`,
    role: (_, p) => `has the role ${p.role}`,
    authority: (_, p) => (p.authority.length === 0 ? 'has no authority' : `may ${andList(p.authority)}`),
    org: (f, p) => (p.org === undefined ? 'is in no organisation' : `is in ${orgName(f, p.org)}`),
    handles: (_, p) => (p.handles === undefined ? 'handles no set number' : handlesWords(p.handles)),
    meets: (_, p) => (p.meets === undefined ? 'has no meeting' : meetsWords(p.meets)),
    people: (_, p) => (p.people === undefined ? 'has no set number of people' : peopleWords(p.people)),
  }),
  cases: sayer(f => f.cases, { name: (_, k) => `called ${k.name}` }),
  orgs: sayer(f => f.orgs, { name: (_, o) => `called ${o.name}` }),
  ends: sayer(f => f.ends, { name: (_, e) => `called ${e.name}` }),
  fields: sayer(f => f.fields, {
    label: (_, x) => `called ${x.label}`,
    mix: (f, x) => (x.mix === undefined ? 'has no spread of its own' : `varies as ${mixValues(f, x, x.mix)}`),
  }),
  messages: sayer(f => f.messages, {
    subject: (_, m) => `has the subject “${m.subject}”`,
    to: (f, m) => `goes to ${personName(f, m.to)}`,
  }),
};

// the keys a person never wrote about: which board cards a part came from, and who gave a step's time and its work
const HIDDEN = new Set(['cards', 'takesSaid', 'workSaid']);
// a number a part holds: the same words say the same number, whichever cards or person said it
const NUMBERS = new Set(['share', 'mix', 'handles', 'meets', 'people', 'takesRange']);

function changed(was: Flow, now: Flow, part: PartName, id: string, fields: string[]): string | undefined {
  const bits = fields
    .filter(k => !HIDDEN.has(k))
    .flatMap(k => {
      const say = SAYS[part](k);
      const [to, from] = [say?.(now, id), say?.(was, id)];
      if (to === from && NUMBERS.has(k)) return [];
      if (to === undefined || from === undefined || to === from) return [`its ${k} changed`];
      // "is all work (was 4 h of work)", and never "(was is 4 h of work)"
      return [`${to} (was ${from.replace(/^is /, '')})`];
    });
  if (bits.length === 0) return undefined;
  return `Changed ${phrase(now, part, id)}: ${[...new Set(bits)].join('; ')}.`;
}

// The target or the actual said again as the person would: that there is one now, that it went, or what it is now and was.
// Which cards said it is not a change a person needs told, so a line only where the time itself differs.
function timeLine(
  was: string | undefined,
  now: string | undefined,
  lines: { added: (t: string) => string; gone: (t: string) => string; changed: (t: string, was: string) => string },
): string[] {
  if (was === now) return [];
  if (was === undefined) return now === undefined ? [] : [lines.added(now)];
  return [now === undefined ? lines.gone(was) : lines.changed(now, was)];
}

function ownLine(was: Flow, now: Flow, fields: string[]): string[] {
  return fields.flatMap(k => {
    if (k === 'name') return [`The process is now called “${now.name}” (was “${was.name}”).`];
    if (k === 'currency') return [`Money is now written with ${now.currency} (was ${was.currency}).`];
    if (k === 'target')
      return timeLine(was.target && targetText(was.target), now.target && targetText(now.target), {
        added: t => `There is now a target of ${t}.`,
        gone: t => `The target of ${t} is gone.`,
        changed: (t, before) => `The target is now ${t} (was ${before}).`,
      });
    if (k === 'volume')
      return timeLine(was.volume && volumeWhole(was.volume), now.volume && volumeWhole(now.volume), {
        added: t => `There is now a volume of ${t}.`,
        gone: t => `The volume of ${t} is gone.`,
        changed: (t, before) => `The volume is now ${t} (was ${before}).`,
      });
    if (k === 'actual')
      return timeLine(was.actual && actualText(was.actual), now.actual && actualText(now.actual), {
        added: t => `It takes ${t} today.`,
        gone: t => `The time it takes today, ${t}, is gone.`,
        changed: (t, before) => `It takes ${t} today (was ${before}).`,
      });
    return [];
  });
}

// the steps both versions have, whose moves out of them that both have are not in the same order
export function reordered(was: Flow, now: Flow): string[] {
  const idsOut = (flow: Flow, step: string, keep: Set<string>) =>
    flow.moves.filter(m => m.from === step && keep.has(m.id)).map(m => m.id);
  const kept = new Set(was.moves.filter(m => now.moves.some(x => x.id === m.id)).map(m => m.id));
  return was.steps
    .filter(s => now.steps.some(x => x.id === s.id))
    .filter(s => idsOut(was, s.id, kept).join() !== idsOut(now, s.id, kept).join())
    .map(s => s.id);
}

/** The lines of what changed from `was` to `now`, in the order the flow lists its parts. */
export function changeLines(was: Flow, now: Flow): string[] {
  const parts = diffFlows(was, now).flatMap((c): string[] => {
    if (c.part === 'flow') return ownLine(was, now, c.fields);
    switch (c.kind) {
      case 'added':
        return [`Added ${phrase(now, c.part, c.id)}${more(now, c.part, c.id)}.`];
      case 'removed':
        return [`Removed ${phrase(was, c.part, c.id)}${more(was, c.part, c.id)}.`];
      case 'changed': {
        const line = changed(was, now, c.part, c.id, c.fields);
        return line === undefined ? [] : [line];
      }
      default: {
        const unhandled: never = c;
        return unhandled;
      }
    }
  });
  const first = (flow: Flow) => flow.steps[0]?.id;
  const start =
    first(was) !== first(now) && first(now) !== undefined
      ? [`The process now starts at ${stepName(now, first(now) ?? '')} (was ${stepName(was, first(was) ?? '')}).`]
      : [];
  const order = reordered(was, now).map(s => `The paths out of ${stepName(now, s)} are tried in another order.`);
  return [...parts, ...start, ...order];
}

export type Place = { id: string; mark: 'kept' | 'new' | 'gone' };

/** Where each one stands when the later version is drawn in the earlier one's order: those the earlier had, in its order,
 *  each `kept` or `gone` when the later has none like it, then those only the later has, `new`, in the later's order. */
export function placeLike(was: string[], now: string[]): Place[] {
  const has = new Set(now);
  const had = new Set(was);
  return [
    ...was.map((id): Place => ({ id, mark: has.has(id) ? 'kept' : 'gone' })),
    ...now.filter(id => !had.has(id)).map((id): Place => ({ id, mark: 'new' })),
  ];
}
