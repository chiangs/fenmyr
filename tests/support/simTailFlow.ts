import assert from 'node:assert';
import type { Flow } from '../../src/kit/process/engine/flow.ts';
import { judge, type Variant } from '../../src/kit/process/views/simColumns.ts';
import { type Done, doneAll } from '../../src/kit/process/views/simDone.ts';
import { defaultEnd, timesFor } from '../../src/kit/process/views/simFigures.ts';
import { headlineOf } from '../../src/kit/process/views/simHeadline.ts';
import { readFlow } from './readFlow.ts';
import type { Columns } from './simChanges.ts';

// What the tests of a change judged on a typical case and on the slowest tenth share: a claims flow whose slowest tenth is the
// claims sent back to a long fix, and the columns of changes made on it, judged and headlined as the page does.

/** A week and a review, in hours. */
export const [WEEK, REVIEW] = [168, 48];

/** Claims go through a review; 15 in 100 are sent back to a fix that takes `fix` hours, the review taking `review` hours. A typical
 *  claim is accepted at the review and never reaches the fix, so the fix is the slowest tenth's and no one else's. */
export const claims = (review: number, fix: number): Flow =>
  readFlow({
    v: 1,
    name: 'Claims',
    volume: { perWeek: 10, weeks: 26, one: 'claim', many: 'claims', cards: ['vol'] },
    people: [
      { id: 'clerk', name: 'Clerk' },
      { id: 'owner', name: 'Owner' },
    ],
    fields: [],
    steps: [
      { id: 'review', name: 'Review', by: 'clerk', takes: review, takesSaid: { cards: ['r'] }, days: [] },
      { id: 'fix', name: 'Fix', by: 'owner', takes: fix, takesSaid: { cards: ['f'] }, days: [] },
    ],
    moves: [
      { id: 'back', from: 'review', to: 'fix', choice: 'Send back', share: { of: 0.15, cards: ['s'] } },
      { id: 'ok', from: 'review', to: 'done', choice: 'Accept' },
      { id: 'again', from: 'fix', to: 'review' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K', choices: { review: ['Accept'] } }],
  });

/** The 100 runs of a flow. */
const runs = (flow: Flow): Done => doneAll(flow) ?? assert.fail('no runs');

const variant = (id: string, kind: Variant['kind'], flow: Flow): Variant => ({
  id,
  kind,
  name: kind === 'now' ? 'As it is now' : id,
  said: '',
  was: '',
  apart: [],
  flow,
});

/** A change to compare: its name, the flow with it made, and 'own' for a change on its own (the default) or 'was' for an earlier
 *  version of the process. */
export type Change = [name: string, flow: Flow, kind?: 'own' | 'was'];

/** The columns of these changes set beside the process `before`, in the order given, judged for the end the page starts on, with the
 *  headline the page gives them. */
export function claimsColumns(before: Flow, changes: Change[]): Columns {
  const variants = [
    variant('now', 'now', before),
    ...changes.map(([name, flow, kind = 'own']) => variant(name, kind, flow)),
  ];
  const dones = variants.map(v => runs(v.flow));
  const now = dones[0] ?? assert.fail('no runs');
  const end = defaultEnd(now);
  const judged = judge(variants, dones, end);
  return {
    variants,
    dones,
    now,
    end,
    judged,
    headline: headlineOf(now.flow, timesFor(now, end).typical, judged),
    after: changes.at(-1)?.[1] ?? before,
  };
}
