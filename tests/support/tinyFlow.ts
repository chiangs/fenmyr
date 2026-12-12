import assert from 'node:assert';
import type { Case, Flow } from '../../src/kit/process/engine/flow.ts';
import { readFlow } from './readFlow.ts';

/** A flow of one person, p, with a number field and a case k, and whatever a test adds or replaces. */
export const tiny = (more: Record<string, unknown>): Flow =>
  readFlow({
    v: 1,
    name: 'Tiny',
    people: [{ id: 'p', name: 'P' }],
    fields: [{ id: 'amount', label: 'Amount', type: 'number' }],
    cases: [{ id: 'k', name: 'K' }],
    ...more,
  });

/** A step p does, named by its id, with the hours it takes. */
export const step = (id: string, takes: number, more: Record<string, unknown> = {}) => ({
  id,
  name: id,
  by: 'p',
  takes,
  ...more,
});

/** A move from a step to one or more, with its id made of where it goes and the choice it is for. */
export const move = (from: string, to: string | string[], more: Record<string, unknown> = {}) => ({
  id: `${from}-${[to].flat().join('-')}${more.choice ?? ''}`,
  from,
  to,
  ...more,
});

/** The first case of a flow. */
export const first = (flow: Flow): Case => {
  const k = flow.cases[0];
  if (!k) assert.fail('no case');
  return k;
};
