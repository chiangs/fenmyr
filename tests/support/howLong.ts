// A small onboarding flow as the builder writes it, and the target and actual the time tests give it. Send offer takes a day and
// Set up desk two, so a case takes three days.
export type Raw = Record<string, unknown>;

export const raw = (more: Raw = {}): Raw => ({
  v: 1,
  name: 'Onboarding',
  people: [{ id: 'hr', name: 'HR' }],
  steps: [
    { id: 'offer', name: 'Send offer', by: 'hr', takes: 24, cards: ['offer'] },
    { id: 'desk', name: 'Set up desk', by: 'hr', takes: 48, cards: ['desk'] },
  ],
  ends: [{ id: 'ready', name: 'Ready', cards: ['ready'] }],
  moves: [
    { id: 'm1', from: 'offer', to: 'desk', cards: ['offer', 'desk'] },
    { id: 'm2', from: 'desk', to: 'ready', cards: ['desk', 'ready'] },
  ],
  cases: [{ id: 'usual', name: 'Usual' }],
  ...more,
});
export const target = { hours: 168, cards: ['goal'] };
export const actual = { from: 336, to: 504, cards: ['today'] };
