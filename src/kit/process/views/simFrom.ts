import type { CardNames } from '../engine/cardNames.ts';
import type { Flow } from '../engine/flow.ts';
import { andList } from './roleWords.ts';

// Where a number came from, in words: the cards that said it, each by what the board calls it when Fenmyr has said (a section
// "the Triage team section", any other card “Ideas come in”, one taken off the board "a card no longer on the board"), and
// otherwise by the title of the part of the flow made from that card alone, or only that a card said it, never a name made up.
// Pure.

// the title of a part of the flow made from this card alone
function titleOf(flow: Flow, card: string): string | undefined {
  const named = [
    ...[...flow.steps, ...flow.people, ...flow.ends, ...flow.orgs].map(p => ({ cards: p.cards, name: p.name })),
    ...flow.fields.map(f => ({ cards: f.cards, name: f.label })),
    ...flow.cases.map(c => ({ cards: c.cards, name: c.name })),
  ];
  return named.find(p => p.cards.length === 1 && p.cards[0] === card)?.name;
}

const cards = (n: number, where: string): string => (n === 1 ? `a card ${where}` : `${n} cards ${where}`);

// a card by the name the board gives it
function onBoard(names: CardNames, ids: string[]): string[] {
  const named = ids.flatMap(id => {
    const card = names[id];
    if (!card || card.name === '') return [];
    return [card.type === 'section' ? `the ${card.name} section` : `“${card.name}”`];
  });
  const nameless = ids.filter(id => names[id]?.name === '').length;
  const gone = ids.filter(id => names[id] === undefined).length;
  return [
    ...named,
    ...(nameless > 0 ? [cards(nameless, 'on the board')] : []),
    ...(gone > 0 ? [cards(gone, 'no longer on the board')] : []),
  ];
}

/** "From “Ideas come in”": where the number the cards `ids` said came from. `names` is what the board calls its cards, none
 *  outside Fenmyr. Nothing when no card said it, such as a role a rule names, since "From" with no card after it says
 *  nothing true. */
export function fromWords(flow: Flow, ids: string[], names: CardNames | null): string {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return '';
  if (names) return `From ${andList(onBoard(names, unique))}`;
  const titles = unique.map(c => titleOf(flow, c));
  if (titles.every(t => t !== undefined)) return `From ${andList(titles.map(t => `“${t}”`))}`;
  return unique.length === 1 ? 'From a card on the board' : `From ${unique.length} cards on the board`;
}
