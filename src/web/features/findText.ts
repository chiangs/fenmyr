import { nameOf } from '../../shared/cardNamed.ts';
import { titleOf } from '../../shared/cardTitle.ts';
import { mainWords } from '../../shared/cardWords.ts';
import type { Card, Wire } from '../../shared/model.ts';
import { cleanLabel } from '../../shared/wireLabel.ts';
import { captureTag } from '../proto/capture.ts';
import { plainOf } from '../richtext/render.ts';
import { dueChip } from './due.ts';

// The words a piece of markup draws, so a chip or a tag is searched as it reads and not as it is built
const wordsIn = (html: string) => html.replace(/<[^>]+>/g, ' ');

// What only this card's type holds. Every type has a case, even one with nothing to add, so a new card type fails tsc
// until someone decides what find should match on it.
function ownWords(c: Card): (string | undefined)[] {
  switch (c.type) {
    case 'note':
      return [wordsIn(dueChip(c))];
    case 'checklist':
      return [...(c.items ?? []).map(i => i.t), wordsIn(dueChip(c))];
    case 'link':
      return [c.description, c.draft, c.url];
    case 'colour':
      return [c.hex];
    case 'collection':
      return c.colNames ?? [];
    case 'font':
      return [c.font];
    case 'vaultNote':
      return [...(c.props ?? []).map(([key, value]) => `${key} ${value}`), c.excerpt];
    case 'box':
      return [c.img];
    case 'icon':
      return [c.icon];
    case 'image':
      return [wordsIn(captureTag(c))];
    case 'doc':
      return [wordsIn(c.body ?? '')];
    case 'bigTitle':
    case 'canvas':
    case 'shape':
    case 'stamp':
    case 'voiceMemo':
    case 'video':
    case 'spotify':
    case 'drawing':
    case 'screen':
    case 'section':
    case 'text':
    case 'penShape':
    case 'unknown':
      return [];
    default: {
      const unhandled: never = c;
      return unhandled;
    }
  }
}

// A rich note's body is stored as markup, so it is read as the words it draws. Reading it means parsing it, and Find reads
// every card on each keystroke, so the words are kept until the note's body changes.
const drawn = new WeakMap<Card, { body: string | undefined; words: string }>();
function textOf(c: Card) {
  if (c.type !== 'note' || !c.rich) return mainWords(c);
  const kept = drawn.get(c);
  if (kept && kept.body === c.body) return kept.words;
  const words = plainOf(c);
  drawn.set(c, { body: c.body, words });
  return words;
}

// What every card holds, including the label pill on its edge, then what its type adds. Lower case, as the query is.
export const findText = (c: Card) =>
  [textOf(c), nameOf(c), titleOf(c), ...(c.tags ?? []).map(t => `#${t}`), c.label, ...ownWords(c)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

// What a wire draws: its words. Lower case, as the query is.
export const findWireText = (l: Wire) => cleanLabel(l.label).toLowerCase();
