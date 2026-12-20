import type { Spread } from '../../src/kit/process/engine/overRuns.ts';
import type { Judged } from '../../src/kit/process/views/simColumns.ts';
import { headlineOf } from '../../src/kit/process/views/simHeadline.ts';
import type { Effect } from '../../src/kit/process/views/simQueue.ts';
import { flow, hundred } from './simRuns.ts';

// What the tests of Simulate's headline share: a column judged by hand, with only what the headline reads of it, and what the
// headline says of columns against the process as it is now.

// a column judged, for the headline: only what the headline reads of it
export const judged = (
  name: string,
  kind: Judged['variant']['kind'],
  sure: 'faster' | 'slower' | 'same',
  e: Effect,
  typical: number | Spread,
  saved?: Spread,
  apart: Judged['variant']['apart'] = [],
  tail: 'faster' | 'slower' | 'same' = 'same',
  tailSaved?: Spread,
): Judged => {
  const done = hundred(() => 100);
  const variant = { id: name, kind, name, said: '', was: '', apart, flow: done.flow };
  const sureWords = {
    faster: 'Faster in 90 of 100 runs',
    slower: 'Slower in 90 of 100 runs',
    same: 'No clear difference',
  };
  const tailWords = {
    faster: { words: 'Slowest tenth faster in 90 of 100 runs', of: '90 of 100 runs' },
    slower: { words: 'Slowest tenth slower in 90 of 100 runs', of: '90 of 100 runs' },
    same: { words: 'No clear difference in the slowest tenth', of: '' },
  };
  const spread = typeof typical === 'number' ? { low: typical, middle: typical, high: typical } : typical;
  return {
    variant,
    done,
    sure: { kind: sure, words: sureWords[sure] },
    tail: { kind: tail, ...tailWords[tail] },
    effect: e,
    typical: spread,
    slowTenth: spread,
    ...(saved ? { saved } : {}),
    ...(tailSaved ? { tailSaved } : {}),
  };
};
// the process as it is now: a typical case takes 90 to 110 hours, 100 in the middle run
export const say = (...columns: Judged[]) => headlineOf(flow, { low: 90, middle: 100, high: 110 }, columns);
