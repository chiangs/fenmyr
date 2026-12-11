import fs from 'node:fs';

// The expense flow of tests/fixtures/flow with the cards its parts would come from, as a builder writes them: a person, a
// step, a reminder or a message the card of its own id, a move the two cards its wire joins, and each rule the card
// `rules`. A raw flow, as src/flow.json holds it.
type Item = { id: string; from?: string; to?: string | string[]; if?: Record<string, unknown> };
const items = (x: unknown): Item[] => (Array.isArray(x) ? x : []);

export function expenseCards(): Record<string, unknown> & { moves: Item[] } {
  const raw = JSON.parse(fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8'));
  return {
    ...raw,
    people: items(raw.people).map(p => ({ ...p, cards: [p.id] })),
    steps: items(raw.steps).map(s => ({ ...s, cards: [s.id] })),
    moves: items(raw.moves).map(m => ({ ...m, cards: [m.from, ...[m.to].flat()] })),
    ends: items(raw.ends).map(e => ({ ...e, cards: [e.id] })),
    reminders: items(raw.reminders).map(r => ({ ...r, cards: [r.id] })),
    messages: items(raw.messages).map(m => ({ ...m, cards: [m.id] })),
    rules: items(raw.rules).map(r => ({ ...r, cards: ['rules'] })),
  };
}
