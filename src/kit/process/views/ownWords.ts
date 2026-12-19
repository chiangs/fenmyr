import { show } from '../engine/cond.ts';
import type { Case, Flow } from '../engine/flow.ts';
import type { Checked, Lost } from '../engine/ownCases.ts';
import type { Outcome } from '../engine/run.ts';
import { endName, fieldLabel, overCap, personName, stepName, valueText } from '../engine/words.ts';
import { andList } from './roleWords.ts';

// What the Cases view and Simulate say of the person's own cases (engine/ownCases.ts): whether each went as they expect, what
// it named that this version of the flow doesn't have, the note they can send Myra about one that didn't, and the line
// Simulate shows while any didn't. Pure, so Node can read the words.

const quoted = (s: string): string => `“${s}”`;

/** The path a case took, by the steps' names: "Triage the idea → Assess the pilot". */
export const pathText = (flow: Flow, run: Outcome): string => run.path.map(s => stepName(flow, s)).join(' → ');

// where a run stopped short of an end
function stopped(flow: Flow, run: Outcome): string {
  if (run.loop !== undefined) return `was cut off, as ${overCap(flow, run.loop)}`;
  const last = run.path.at(-1);
  return last === undefined ? 'reached no end' : `stopped at ${stepName(flow, last)} before any end`;
}

// the rules a run broke, by their words: "broke “a”", "broke “a” and 1 more"
function broke(flow: Flow, rules: string[], verb: 'broke' | 'breaks' = 'broke'): string {
  const [first] = rules.map(id => flow.rules.find(r => r.id === id)?.text ?? id);
  const more = rules.length - 1;
  return `${verb} ${quoted(first ?? '')}${more > 0 ? ` and ${more} more` : ''}`;
}

/** Whether a case went as the person expects, as one line, and whether it did. */
export function verdictLine(flow: Flow, c: Checked): { ok: boolean; text: string } {
  const v = c.verdict;
  const expected = c.own.expect?.name ?? '';
  const ended =
    c.run.end === undefined || c.run.loop !== undefined ? stopped(flow, c.run) : `ended at ${endName(flow, c.run.end)}`;
  switch (v.kind) {
    case 'unsaid':
      return { ok: true, text: 'Choose the end you expect it to reach.' };
    case 'expected':
      return { ok: true, text: `As expected: ${ended}${c.own.keepsRules ? ', keeping every rule' : ''}.` };
    case 'elsewhere':
      return { ok: false, text: `Not as expected: ended at ${endName(flow, v.ended)}, you expected ${expected}.` };
    case 'unended':
      return { ok: false, text: `Not as expected: ${ended}, you expected ${expected}.` };
    case 'broke':
      return {
        ok: false,
        text: `Not as expected: ${ended}, but ${broke(flow, v.rules)}, and you expected every rule kept.`,
      };
    case 'gone':
      return { ok: false, text: `Not as expected: this version has no end called ${expected}, and the case ${ended}.` };
    default: {
      const unhandled: never = v;
      return unhandled;
    }
  }
}

function lostWords(flow: Flow, l: Lost): string {
  switch (l.kind) {
    case 'field':
      return `the field ${l.field}`;
    case 'value':
      return `${quoted(show(l.value, false, flow.currency))} as ${fieldLabel(flow, l.field)}`;
    case 'step':
      return `the step ${l.step}`;
    case 'choice':
      return `the choice ${quoted(l.choice)} at ${stepName(flow, l.step)}`;
    default: {
      const unhandled: never = l;
      return unhandled;
    }
  }
}

/** What a case names that this version of the flow doesn't have, which the run leaves out, or nothing when it names none. */
export function lostLine(flow: Flow, lost: readonly Lost[]): string | undefined {
  if (lost.length === 0) return undefined;
  return `This version doesn’t have ${andList(lost.map(l => lostWords(flow, l)))}, so the case runs without ${lost.length === 1 ? 'it' : 'them'}. Your case keeps ${lost.length === 1 ? 'it' : 'them'}.`;
}

// what a case gives, the values and then each person's choices: "Budget £60,000; Assessors: Decline"
function givenText(flow: Flow, kase: Case): string {
  const values = Object.entries(kase.values).map(([f, v]) => `${fieldLabel(flow, f)} ${valueText(flow, f, v)}`);
  const choices = flow.steps.flatMap(s => {
    const picks = kase.choices[s.id];
    return picks ? [`${personName(flow, s.by)}: ${picks.join(' then ')}`] : [];
  });
  return [...values, ...choices].join('; ');
}

/** The note the person can send Myra about a case that didn't go as they expect, in their own words, or nothing for one
 *  that did. */
export function myraNote(flow: Flow, c: Checked): string | undefined {
  const v = c.verdict;
  const given = givenText(flow, c.own);
  const name = `My case ‘${c.own.name}’${given === '' ? '' : ` (${given})`}`;
  const expect = c.own.expect?.name ?? '';
  const path = c.run.path.length > 0 ? ` It goes ${pathText(flow, c.run)}.` : '';
  switch (v.kind) {
    case 'unsaid':
    case 'expected':
      return undefined;
    case 'elsewhere':
      return `${name} ends at ${endName(flow, v.ended)}, but I expect it to end at ${expect}.${path}`;
    case 'unended':
      return `${name} ${stopped(flow, c.run)}, but I expect it to end at ${expect}.${path}`;
    case 'broke':
      return `${name} ${broke(flow, v.rules, 'breaks')}, but I expect it to keep every rule.${path}`;
    case 'gone':
      return `${name} should end at ${expect}, but the process has no end called that now.${path}`;
    default: {
      const unhandled: never = v;
      return unhandled;
    }
  }
}

/** Simulate's line while any of the person's own cases doesn't go as they expect, or nothing while all do. */
export function doubtLine(off: number, of: number): string | undefined {
  if (off === 0) return undefined;
  const who = of === 1 ? 'Your own case doesn’t' : `${off} of your ${of} cases ${off === 1 ? 'doesn’t' : 'don’t'}`;
  return `${who} go as you expect, so the board may have been misread.`;
}
