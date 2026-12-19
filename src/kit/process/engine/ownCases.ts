import type { Case, Flow, Value } from './flow.ts';
import { fitValue } from './parse.ts';
import { type Outcome, runCase } from './run.ts';

// The person's own cases: each a case as flow.json writes one, with the end the person expects it to reach and, when they
// say so, that it keeps every rule. The builder writes the flow and its cases, so a card it misread is likely to be wrong in
// both; these are written by the person alone, in the prototype's checks/cases.json, a file no build can change, and run
// against every flow the builder writes. Fenmyr's host reads the file and what the page sends to write in it through
// `readOwnCases`, and the page reads what Fenmyr posts the same way. A case is run on the flow as it is: what it names that the
// flow no longer has is left out of the run and said (`fitCase`), and the case itself is kept as it was written.

/** The end the person expects, by its id and by the name it had when they chose it, to say when the flow has lost it. */
type Expect = { end: string; name: string };
/** `expect` is missing until the person has chosen one. */
export type OwnCase = Case & { expect?: Expect; keepsRules: boolean };

const OWN_MOST = 200;
const ID = /^[\w-]{1,64}$/;
const NAME_MOST = 200;
const TEXT_MOST = 2000;
const PARTS_MOST = 100;
const VISITS_MOST = 50;

type Raw = Record<string, unknown>;
const isRecord = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const nameIn = (x: unknown): string | undefined =>
  typeof x === 'string' && x.trim() !== '' && x.length <= NAME_MOST ? x : undefined;

// a record of at most PARTS_MOST entries, each keyed by an id, of what `read` makes of each value, or nothing where any of
// them doesn't read
function partsOf<T>(x: unknown, read: (v: unknown) => T | undefined): Record<string, T> | undefined {
  if (x === undefined) return {};
  if (!isRecord(x)) return undefined;
  const entries = Object.entries(x);
  if (entries.length > PARTS_MOST) return undefined;
  const out: Record<string, T> = {};
  for (const [k, v] of entries) {
    const got = read(v);
    if (!ID.test(k) || got === undefined) return undefined;
    out[k] = got;
  }
  return out;
}

const valueIn = (v: unknown): Value | undefined =>
  typeof v === 'boolean' ||
  (typeof v === 'number' && Number.isFinite(v)) ||
  (typeof v === 'string' && v.length <= TEXT_MOST)
    ? v
    : undefined;
const picksIn = (v: unknown): string[] | undefined =>
  Array.isArray(v) && v.length > 0 && v.length <= VISITS_MOST && v.every(c => nameIn(c) !== undefined)
    ? v.filter(c => typeof c === 'string')
    : undefined;
const hoursIn = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;

function expectIn(x: unknown): Expect | undefined | null {
  if (x === undefined) return undefined;
  const name = isRecord(x) ? nameIn(x.name) : undefined;
  return isRecord(x) && typeof x.end === 'string' && ID.test(x.end) && name !== undefined ? { end: x.end, name } : null;
}

/** One case as the person wrote it, or nothing where any part of it doesn't read. */
function ownCaseIn(x: unknown): OwnCase | undefined {
  if (!isRecord(x) || typeof x.id !== 'string' || !ID.test(x.id)) return undefined;
  const name = nameIn(x.name);
  const values = partsOf(x.values, valueIn);
  const choices = partsOf(x.choices, picksIn);
  const takes = partsOf(x.takes, hoursIn);
  const expect = expectIn(x.expect);
  if (name === undefined || !values || !choices || !takes || expect === null) return undefined;
  if (x.keepsRules !== undefined && typeof x.keepsRules !== 'boolean') return undefined;
  return {
    id: x.id,
    name,
    values,
    choices,
    takes,
    cards: [],
    ...(expect ? { expect } : {}),
    keepsRules: x.keepsRules === true,
  };
}

/** The cases a list holds that read, each id once and at most OWN_MOST, and how many were left out. */
export function readOwnCases(x: unknown): { cases: OwnCase[]; refused: number } {
  if (!Array.isArray(x)) return { cases: [], refused: 1 };
  const seen = new Set<string>();
  const cases = x.flatMap(c => {
    const got = ownCaseIn(c);
    if (!got || seen.has(got.id)) return [];
    seen.add(got.id);
    return [got];
  });
  return { cases: cases.slice(0, OWN_MOST), refused: x.length - Math.min(cases.length, OWN_MOST) };
}

/** A case of none of its own values or choices and no end chosen yet, with an id and a name no own case has: "Your case",
 *  then "Your case 2". */
export function newOwnCase(own: readonly OwnCase[]): OwnCase {
  const ids = new Set(own.map(k => k.id)),
    names = new Set(own.map(k => k.name));
  let n = 1;
  while (ids.has(`own-${n}`)) n++;
  let m = 1;
  while (names.has(m === 1 ? 'Your case' : `Your case ${m}`)) m++;
  return {
    id: `own-${n}`,
    name: m === 1 ? 'Your case' : `Your case ${m}`,
    values: {},
    choices: {},
    takes: {},
    cards: [],
    keepsRules: false,
  };
}

/** A part a case names that the flow doesn't have, so it is left out of the run. */
export type Lost =
  | { kind: 'field'; field: string }
  | { kind: 'value'; field: string; value: Value }
  | { kind: 'step'; step: string }
  | { kind: 'choice'; step: string; choice: string };

/** `kase` with only what `flow` has: a value of a field it has that fits it, a choice a move from a step of it offers, and
 *  a time for a step of it; and what was left out. */
function fitCase(flow: Flow, kase: Case): { kase: Case; lost: Lost[] } {
  const lost: Lost[] = [];
  const values: Case['values'] = {};
  for (const [field, v] of Object.entries(kase.values)) {
    const f = flow.fields.find(x => x.id === field);
    if (!f) lost.push({ kind: 'field', field });
    else if (fitValue(f, v) === undefined) lost.push({ kind: 'value', field, value: v });
    else values[field] = v;
  }
  const steps = new Set(flow.steps.map(s => s.id));
  const lostStep = new Set<string>();
  const choices: Case['choices'] = {};
  for (const [step, picks] of Object.entries(kase.choices)) {
    if (!steps.has(step)) {
      lostStep.add(step);
      continue;
    }
    const offered = new Set(flow.moves.flatMap(m => (m.from === step && m.choice !== undefined ? [m.choice] : [])));
    for (const choice of new Set(picks)) if (!offered.has(choice)) lost.push({ kind: 'choice', step, choice });
    const kept = picks.filter(c => offered.has(c));
    if (kept.length > 0) choices[step] = kept;
  }
  const takes: Case['takes'] = {};
  for (const [step, h] of Object.entries(kase.takes)) {
    if (steps.has(step)) takes[step] = h;
    else lostStep.add(step);
  }
  for (const step of lostStep) lost.push({ kind: 'step', step });
  return { kase: { ...kase, values, choices, takes }, lost };
}

/** Whether a case went as the person expects. `gone` is an end they expect that the flow no longer has. */
type Verdict =
  | { kind: 'unsaid' }
  | { kind: 'expected' }
  | { kind: 'elsewhere'; ended: string }
  | { kind: 'unended' }
  | { kind: 'broke'; rules: string[] }
  | { kind: 'gone' };

export type Checked = { own: OwnCase; run: Outcome; verdict: Verdict; lost: Lost[] };

function verdictOf(flow: Flow, own: OwnCase, run: Outcome): Verdict {
  if (!own.expect) return { kind: 'unsaid' };
  if (!flow.ends.some(e => e.id === own.expect?.end)) return { kind: 'gone' };
  if (run.end === undefined || run.loop !== undefined) return { kind: 'unended' };
  if (run.end !== own.expect.end) return { kind: 'elsewhere', ended: run.end };
  if (own.keepsRules && run.broken.length > 0) return { kind: 'broke', rules: run.broken };
  return { kind: 'expected' };
}

/** Each case run once on `flow`, with what it left out and whether it went as the person expects. */
export const checkOwn = (flow: Flow, own: readonly OwnCase[]): Checked[] =>
  own.map(k => {
    const { kase, lost } = fitCase(flow, k);
    const run = runCase(flow, kase);
    return { own: k, run, verdict: verdictOf(flow, k, run), lost };
  });

/** The cases with an end chosen, and those of them that didn't go as expected. */
export function doubtOf(checked: readonly Checked[]): { off: number; of: number } {
  const said = checked.filter(c => c.verdict.kind !== 'unsaid');
  return { off: said.filter(c => c.verdict.kind !== 'expected').length, of: said.length };
}
