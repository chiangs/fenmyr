import type { Flow } from '../../src/kit/process/engine/flow.ts';
import type { Try } from '../../src/kit/process/engine/tries.ts';
import { type Judged, judge, type Variant, variantsOf } from '../../src/kit/process/views/simColumns.ts';
import { type Done, doneAll } from '../../src/kit/process/views/simDone.ts';
import { defaultEnd, timesFor } from '../../src/kit/process/views/simFigures.ts';
import { type Headline, headlineOf } from '../../src/kit/process/views/simHeadline.ts';
import { comparedWith, runAll, type Trying, tryOut } from '../../src/kit/process/views/tryRun.ts';
import { pilots } from './simPilots.ts';

// What the tests of Simulate with changes tried share: the changes a person tries on the pilots flow (Legal at 6 a week, how
// often ideas are sent back, half of the passed-on ideas going straight to Pilot approved, Legal started right after the
// assessment), and what the engine gives for the columns they make, as the page works them out.

const need = <T>(x: T | undefined): T => {
  if (x === undefined) throw new Error('nothing worked out');
  return x;
};

export const LEGAL: Try = { kind: 'limit', person: 'legal', limit: { kind: 'handles', cases: 6, per: 'week' } };
export const SENT_BACK: Try = { kind: 'share', step: 'triage', choice: 'Send back for detail', of: 0.15 };
export const LOW: Try = {
  kind: 'route',
  step: 'assessment',
  choice: 'Pass on',
  to: 'approved',
  words: 'Low risk',
  of: 0.5,
};
export const SOONER: Try = { kind: 'sooner', step: 'legal', after: 'assessment' };

/** What the panel hands Simulate for these changes tried on the pilots flow, in the order given. */
export function trying(tries: Try[], flow = pilots(), earlier?: Earlier): Trying {
  const built = runAll(flow);
  const tried = tries.map((t, key) => ({ key, try: t, withRule: false }));
  const trial = tryOut(built, tried);
  return {
    trial: earlier ? comparedWith(trial, earlier.label, runAll(earlier.flow), []) : trial,
    built,
    add() {},
    undo() {},
    withRule() {},
  };
}

/** An earlier version of the process that the preview's bar compares with, by the label it was given. */
export type Earlier = { label: string; flow: Flow };

export type Columns = {
  variants: Variant[];
  dones: Done[];
  now: Done;
  end: string | null;
  judged: Judged[];
  headline: Headline;
  // the flow with every change made, which What this assumes lists beside the columns
  after: Flow;
};

/** The columns these changes make on the pilots flow with their 100 runs, judged for the end the page starts on. */
export function columns(tries: Try[], flow?: Flow, earlier?: Earlier): Columns {
  const tried = trying(tries, flow, earlier);
  const variants = variantsOf(tried);
  const dones = variants.map(v => need(doneAll(v.flow)));
  const now = need(dones[0]);
  const end = defaultEnd(now);
  const judged = judge(variants, dones, end);
  return {
    variants,
    dones,
    now,
    end,
    judged,
    headline: headlineOf(now.flow, timesFor(now, end).typical, judged),
    after: tried.trial.after.flow,
  };
}
