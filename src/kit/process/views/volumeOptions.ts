import type { Flow } from '../engine/flow.ts';
import { type Limit, limitOf } from '../engine/limitTry.ts';
import { percent } from '../engine/numberWords.ts';
import { canRoute, type RouteTry } from '../engine/routeTry.ts';
import { sharesAt } from '../engine/shares.ts';
import { type ShareTry, shareChanges, shareFlow } from '../engine/shareTry.ts';
import { personName, stepName, targetName } from '../engine/words.ts';
import { choiceLabel } from './caseEdits.ts';
import { andList } from './roleWords.ts';
import type { Pick } from './tryOptions.ts';

// What the person can pick to try a limit, how often a choice is made and a shorter way, in the names the flow gives its
// parts and never an id, and what they typed read as the number it is. The shares and the shorter way are offered only where
// the flow has a volume, since only a simulation of many cases makes use of them. Pure, so Node can read it without drawing
// anything.

const wholeFrom = (text: string): number | undefined => {
  const n = Number(text);
  return text.trim() !== '' && Number.isInteger(n) && n >= 1 ? n : undefined;
};

/** A share typed as a percentage, above 0 and up to 100, as the part of the whole it is; 0 too when `zero`. */
export function percentFrom(text: string, zero = false): number | undefined {
  const n = Number(text);
  if (text.trim() === '' || !Number.isFinite(n) || n > 100 || n < 0 || (n === 0 && !zero)) return undefined;
  return Math.round(n * 1e4) / 1e6;
}

/** A share as the number a box holds, in per cent. */
export const percentBox = (of: number): string => String(Math.round(of * 1000) / 10);

/** The people who do a step, who have a line of cases to wait in. */
export const limitPeople = (flow: Flow): Pick[] =>
  flow.people
    .filter(p => flow.steps.some(s => s.by === p.id))
    .map(p => ({ value: p.id, label: `${p.name} · ${p.role}` }));

// what is typed for a limit: which of the four, and the boxes of the three that have numbers
export type LimitBoxes = {
  kind: Limit['kind'];
  cases: string;
  per: 'day' | 'week';
  everyWeeks: string;
  upTo: string;
  count: string;
};

export const LIMIT_KINDS: Pick[] = [
  { value: 'handles', label: 'Handles so many' },
  { value: 'meets', label: 'Meets every so many weeks' },
  { value: 'people', label: 'Are so many people' },
  { value: 'none', label: 'No limit' },
];

export const limitKind = (v: string): Limit['kind'] =>
  v === 'meets' || v === 'people' || v === 'none' ? v : 'handles';

/** The boxes for `person`, starting from the limit they have; with none the form starts on handling so many. A role with
 *  people starts with one person more, which is what trying it is most often for. */
export function limitBoxes(flow: Flow, person: string): LimitBoxes {
  const now = limitOf(flow, person);
  return {
    kind: now.kind === 'none' ? 'handles' : now.kind,
    cases: now.kind === 'handles' ? String(now.cases) : '',
    per: now.kind === 'handles' ? now.per : 'week',
    everyWeeks: now.kind === 'meets' ? String(now.everyWeeks) : '',
    upTo: now.kind === 'meets' ? String(now.upTo) : '',
    count: now.kind === 'people' ? String(now.count + 1) : '',
  };
}

/** The limit the boxes say, or nothing while a number is missing or isn't a whole number above 0. */
export function limitFrom(b: LimitBoxes): Limit | undefined {
  if (b.kind === 'none') return { kind: 'none' };
  if (b.kind === 'handles') {
    const cases = wholeFrom(b.cases);
    return cases === undefined ? undefined : { kind: 'handles', cases, per: b.per };
  }
  if (b.kind === 'people') {
    const count = wholeFrom(b.count);
    return count === undefined ? undefined : { kind: 'people', count };
  }
  const [everyWeeks, upTo] = [wholeFrom(b.everyWeeks), wholeFrom(b.upTo)];
  return everyWeeks === undefined || upTo === undefined ? undefined : { kind: 'meets', everyWeeks, upTo };
}

export type ShareOption = Pick & { step: string; choice: string; now: number };

/** Each choice whose share can be set, with its step and what it is now: those at a step that has another choice or a way on
 *  that needs none to give way. Nothing where the flow has no volume. */
export function shareOptions(flow: Flow): ShareOption[] {
  if (flow.volume === undefined) return [];
  const found = flow.steps.flatMap(s =>
    sharesAt(flow, s.id).flatMap(c => {
      const other = c.share === 0.5 ? 0.25 : 0.5;
      if (typeof shareFlow(flow, { kind: 'share', step: s.id, choice: c.choice, of: other }) === 'string') return [];
      const label = `${stepName(flow, s.id)}: ${choiceLabel(flow, s.id, c.choice)}, now ${percent(c.share)}`;
      return [{ label, step: s.id, choice: c.choice, now: c.share }];
    }),
  );
  return found.map((o, i) => ({ ...o, value: String(i) }));
}

/** What setting the choice does to the others at its step, in words: "Pass on goes from 45% to 65%." */
export function shareWords(flow: Flow, t: ShareTry): string {
  const made = shareFlow(flow, t);
  if (typeof made === 'string' || made === flow) return '';
  const others = shareChanges(flow, t).filter(c => c.choice !== t.choice);
  if (others.length === 0) return 'The others stay as they are.';
  return `${andList(others.map(c => `${c.choice} goes from ${percent(c.was)} to ${percent(c.now)}`))}.`;
}

const placed = (flow: Flow, id: string): string =>
  flow.steps.some(s => s.id === id)
    ? `${stepName(flow, id)} · ${personName(flow, flow.steps.find(s => s.id === id)?.by ?? '')}`
    : `${targetName(flow, id)} · end`;

/** Where a route out of the step, from the choice (or the one way on, with none), can go: the steps and the ends the engine
 *  accepts, steps first, so nothing here is left out when it is tried. */
export const routeTo = (flow: Flow, step: string, choice: string | undefined): Pick[] =>
  [...flow.steps.map(s => s.id), ...flow.ends.map(e => e.id)]
    .filter(id => canRoute(flow, step, choice, id))
    .map(id => ({ value: id, label: placed(flow, id) }));

/** What a route out of the step can leave from: the one way on when it has one and no choice, or each choice some case takes.
 *  Each has a place to go. The value is the choice, empty for the way on. */
export function routeFrom(flow: Flow, step: string): Pick[] {
  const ways = flow.moves.filter(m => m.from === step);
  const many = flow.volume?.many ?? 'cases';
  const [only] = ways;
  const options: { choice: string | undefined; label: string }[] =
    ways.length === 1 && only && only.choice === undefined
      ? [{ choice: undefined, label: `Go on to ${only.to.map(t => targetName(flow, t)).join(' and ')}` }]
      : sharesAt(flow, step)
          .filter(c => c.share > 0)
          .map(c => ({
            choice: c.choice,
            label: `${choiceLabel(flow, step, c.choice)} (${percent(c.share)} of the ${many} here)`,
          }));
  return options
    .filter(o => routeTo(flow, step, o.choice).length > 0)
    .map(o => ({ value: o.choice ?? '', label: o.label }));
}

/** The steps a route can leave from, which only a flow with a volume has. */
export const routeSteps = (flow: Flow): Pick[] =>
  flow.volume === undefined
    ? []
    : flow.steps
        .filter(s => routeFrom(flow, s.id).length > 0)
        .map(s => ({ value: s.id, label: `${stepName(flow, s.id)} · ${personName(flow, s.by)}` }));

/** The route the form has picked, as the try, or nothing while a number or the words are missing. */
export function routeOf(
  step: string,
  from: string,
  to: string,
  percentText: string,
  words: string,
): RouteTry | undefined {
  const of = percentFrom(percentText);
  if (of === undefined || words.trim() === '' || step === '' || to === '') return undefined;
  return { kind: 'route', step, ...(from === '' ? {} : { choice: from }), to, words: words.trim(), of };
}
