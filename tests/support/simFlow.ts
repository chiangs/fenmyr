// A small requests flow as the builder writes it, for the tests of the numbers a simulation is made from: a review with a
// choice that two moves share and one that sends a case round again, a sign-off with a choice of its own, and a field of each
// kind that can have a mix (the amount is read by a condition).
export type Raw = Record<string, unknown>;

export const sim = (more: Raw = {}): Raw => ({
  v: 1,
  name: 'Requests',
  people: [
    { id: 'clerk', name: 'Clerk' },
    { id: 'lead', name: 'Lead' },
    { id: 'boss', name: 'Boss' },
  ],
  fields: [
    { id: 'amount', label: 'Amount', type: 'money' },
    { id: 'tier', label: 'Tier', type: 'choice', options: ['Basic', 'Plus', 'Gold'] },
    { id: 'urgent', label: 'Urgent', type: 'yesno' },
    { id: 'items', label: 'Items', type: 'number' },
    { id: 'note', label: 'Note', type: 'text' },
  ],
  steps: [
    { id: 'check', name: 'Check', by: 'clerk', takes: 4 },
    { id: 'review', name: 'Review', by: 'lead', takes: 8 },
    { id: 'sign', name: 'Sign off', by: 'boss', takes: 2 },
  ],
  ends: [
    { id: 'done', name: 'Done' },
    { id: 'refused', name: 'Refused' },
  ],
  moves: [
    { id: 'check-review', from: 'check', to: 'review' },
    { id: 'review-sign', from: 'review', to: 'sign', choice: 'Pass', if: { field: 'amount', op: '>', value: 1000 } },
    { id: 'review-done', from: 'review', to: 'done', choice: 'Pass' },
    { id: 'review-refused', from: 'review', to: 'refused', choice: 'Refuse' },
    { id: 'review-check', from: 'review', to: 'check', choice: 'Send back' },
    { id: 'sign-done', from: 'sign', to: 'done', choice: 'Sign' },
    { id: 'sign-refused', from: 'sign', to: 'refused', choice: 'Hold' },
  ],
  cases: [
    { id: 'small', name: 'A small one', values: { amount: 200, tier: 'Basic', note: 'plain' } },
    { id: 'large', name: 'A large one', values: { amount: 5000, tier: 'Gold', urgent: true } },
  ],
  ...more,
});

const listOf = (flow: Raw, list: string): Raw[] => {
  const parts = flow[list];
  if (!Array.isArray(parts)) throw new Error(`${list} is not a list`);
  return parts;
};

/** `list` of `flow` with the part `id` changed by `patch`, for a test that moves one number. */
export const edit = (flow: Raw, list: string, id: string, patch: Raw): Raw => ({
  ...flow,
  [list]: listOf(flow, list).map(p => (p.id === id ? { ...p, ...patch } : p)),
});

/** `list` of `flow` without the parts `ids`. */
export const drop = (flow: Raw, list: string, ...ids: string[]): Raw => ({
  ...flow,
  [list]: listOf(flow, list).filter(p => !ids.includes(String(p.id))),
});

/** `list` of `flow` with `part` at its end. */
export const add = (flow: Raw, list: string, part: Raw): Raw => ({ ...flow, [list]: [...listOf(flow, list), part] });

export const said = (of: number) => ({ of, cards: ['said'] });
