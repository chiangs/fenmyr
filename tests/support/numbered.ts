import assert from 'node:assert';
import type { Flow } from '../../src/kit/process/engine/flow.ts';
import { withTweaks } from '../../src/kit/process/engine/tweaks.ts';
import { readFlow as read } from './readFlow.ts';
import { edit, type Raw, said, sim } from './simFlow.ts';

// the requests flow with every kind of number: a volume, a mix of money and of a choice, the shares of the review's choices
// (Pass carried by two moves, one of which says it, and Send back, with Refuse left to what they leave), Lead handling a
// number a week and Boss meeting
export const NUMBERED: Raw = [
  (f: Raw) => ({ ...f, volume: { perWeek: 6, weeks: 26, one: 'request', many: 'requests', cards: ['intake'] } }),
  (f: Raw) => edit(f, 'fields', 'amount', { mix: { from: 20, to: 900, cards: ['claims'] } }),
  (f: Raw) => edit(f, 'fields', 'tier', { mix: { shares: { Basic: 0.5, Plus: 0.3, Gold: 0.2 }, cards: ['tiers'] } }),
  (f: Raw) => edit(f, 'moves', 'review-sign', { share: { of: 0.5, cards: ['pass-card'] } }),
  (f: Raw) => edit(f, 'moves', 'review-check', { share: said(0.2) }),
  (f: Raw) => edit(f, 'people', 'lead', { handles: { cases: 3, per: 'week', cards: ['lead-load'] } }),
  (f: Raw) => edit(f, 'people', 'boss', { meets: { everyWeeks: 4, upTo: 10, cards: ['boss-meets'] } }),
].reduce((flow, add) => add(flow), sim());
export const flow = read(NUMBERED);
export const plain = read(sim());

export const set = (from: Flow, tweaks: Record<string, unknown>) => withTweaks(from, tweaks);
export const ok = (tweaks: Record<string, unknown>, from: Flow = flow): Flow => {
  const out = set(from, tweaks);
  assert.deepEqual(out.ignored, [], 'nothing is refused');
  return out.flow;
};
export const refused = (tweaks: Record<string, unknown>, why: string, from: Flow = flow) => {
  const out = set(from, tweaks);
  assert.deepEqual(out.ignored, [`${Object.keys(tweaks)[0]}: ${why}`]);
  assert.deepEqual(out.flow, from, 'it changes nothing');
};
