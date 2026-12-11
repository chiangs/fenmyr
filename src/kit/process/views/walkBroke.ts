import { named } from '../engine/cond.ts';
import type { Cond, Rule } from '../engine/flow.ts';
import type { Event, State } from '../engine/run.ts';
import { endName, personName, stepName } from '../engine/words.ts';
import { clockText, stepBy, stepOf } from './walkWords.ts';

// The rules a case has broken so far, each with when and what was happening at that hour that broke it. Pure, so Node can
// read it.

export type Broke = { id: string; when: string; rule: string; cause: string };

// what a rule's conditions are about
type Mentions = { fields: string[]; steps: string[]; ends: string[]; knows: { person: string; field: string }[] };

const merge = (parts: Mentions[]): Mentions => ({
  fields: parts.flatMap(p => p.fields),
  steps: parts.flatMap(p => p.steps),
  ends: parts.flatMap(p => p.ends),
  knows: parts.flatMap(p => p.knows),
});

function mentionsOf(c: Cond): Mentions {
  switch (c.kind) {
    case 'all':
    case 'any':
      return merge(c.of.map(mentionsOf));
    case 'not':
      return mentionsOf(c.of);
    case 'field':
      return { fields: [c.field], steps: [], ends: [], knows: [] };
    case 'visited':
      return { fields: [], steps: [c.step], ends: [], knows: [] };
    case 'ended':
      return { fields: [], steps: [], ends: [c.end], knows: [] };
    case 'knows':
      return { fields: [], steps: [], ends: [], knows: [{ person: c.person, field: c.field }] };
    default: {
      const unhandled: never = c;
      return unhandled;
    }
  }
}

// How much an event looks like what broke the rule: a message that tells someone a field the rule says they must not
// know, a step that sets a field it reads or that it is about, an end it names.
function score(s: State, m: Mentions, e: Event): number {
  switch (e.kind) {
    case 'message': {
      const sent = s.flow.messages.find(x => x.id === e.message);
      const told = sent ? named(`${sent.subject} ${sent.text}`, s) : [];
      return m.knows.some(k => k.person === e.to && told.includes(k.field)) ? 3 : 0;
    }
    case 'finish': {
      const sets = Object.keys(stepOf(s.flow, e.step)?.sets ?? {});
      return sets.some(f => m.fields.includes(f)) ? 3 : m.steps.includes(e.step) ? 2 : 0;
    }
    case 'start': {
      const sees = s.flow.people.find(p => p.id === stepBy(s.flow, e.step))?.sees ?? [];
      const learns = m.knows.some(k => k.person === stepBy(s.flow, e.step) && sees.includes(k.field));
      return learns ? 3 : m.steps.includes(e.step) ? 2 : 0;
    }
    case 'end':
      return m.ends.includes(e.end) ? 3 : 0;
    default:
      return 0;
  }
}

function describe(s: State, e: Event): string {
  switch (e.kind) {
    case 'message': {
      const sent = s.flow.messages.find(x => x.id === e.message);
      const how = sent?.via ?? 'message';
      return `The ${how} “${e.subject}” to ${personName(s.flow, e.to)} went out.`;
    }
    case 'finish': {
      const who = personName(s.flow, stepBy(s.flow, e.step) ?? '');
      return `${who} finished ${stepName(s.flow, e.step)}${e.choice === undefined ? '' : ` and chose ${e.choice}`}.`;
    }
    case 'start':
      return `${personName(s.flow, stepBy(s.flow, e.step) ?? '')} started ${stepName(s.flow, e.step)}.`;
    case 'end':
      return `The case ended ${endName(s.flow, e.end)}.`;
    default:
      return '';
  }
}

// The event at the hour a rule broke that most looks like the cause: the best score, and the later one of two. Moves and
// reminders are only how the case got there.
function causeOf(s: State, rule: Rule, broke: number): string {
  const at = s.events[broke]?.at;
  const about = merge([rule.if, rule.must].flatMap(c => (c ? [mentionsOf(c)] : [])));
  let best: { e: Event; points: number } | undefined;
  for (const e of s.events.slice(0, broke)) {
    if (e.at !== at || !['message', 'finish', 'start', 'end'].includes(e.kind)) continue;
    const points = score(s, about, e);
    if (!best || points >= best.points) best = { e, points };
  }
  return best ? describe(s, best.e) : '';
}

export function brokenRules(s: State): Broke[] {
  return s.events.flatMap((e, i) => {
    const rule = e.kind === 'broke' ? s.flow.rules.find(r => r.id === e.rule) : undefined;
    return rule ? [{ id: rule.id, when: clockText(e.at), rule: rule.text, cause: causeOf(s, rule, i) }] : [];
  });
}
