// /vibe in Myra's chat. For now it only answers what needs no thinking: no words after it, nothing on the board to feel, or
// one card to go on. Her reading of a board that has more comes in a later step.
import { cardName } from '../../shared/cardTypes.ts';
import { sketchesOf } from '../../shared/sketches.ts';
import { vibeRead } from '../../shared/vibe.ts';
import { session } from '../core/state.ts';
import { addTemplate, templateEntries } from '../features/templateList.ts';
import { reply } from './say.ts';

const SHOWN = 6;

// the Moodboard starter goes through the same code as /template moodboard and the picker's row
function startMoodboard() {
  const entry = templateEntries().find(e => e.kind === 'starter' && e.key === 'Moodboard');
  return entry && addTemplate(entry);
}

// What each piece is called, in the order given. A sketch is one thing to the person however many strokes it has.
function namesOf(ids: readonly string[]) {
  const cards = session.board.cards,
    sketches = sketchesOf(cards),
    named = new Set<string>(),
    names: string[] = [];
  for (const id of ids) {
    const card = cards.find(c => c.id === id);
    if (!card) continue;
    if (card.type !== 'drawing') {
      names.push(cardName(card));
      continue;
    }
    const sketch = sketches.find(s => s.strokes.includes(id));
    if (sketch && !named.has(sketch.id)) {
      named.add(sketch.id);
      names.push('a sketch');
    }
  }
  return names;
}

function readLine(what: string, names: string[]) {
  const more = names.length - SHOWN,
    list = names.slice(0, SHOWN).join(', ') + (more > 0 ? ` and ${more} more` : ''),
    cards = `${names.length} ${names.length === 1 ? 'card' : 'cards'}`;
  return `I'd read ${cards} for “${what}”: ${list}. Reading the mood comes in the next step ✦`;
}

export function slashVibe(arg: string) {
  const what = arg.trim();
  if (!what) return reply('What should I make? For example, /vibe landing page or /vibe mobile menu.');
  const read = vibeRead(session.board.cards, session.sel);
  switch (read.kind) {
    case 'empty':
      return reply(
        "There's nothing here for me to feel yet. Add photos, colours, a song or a sketch, or start a mood board ✦",
        0,
        [{ label: 'New mood board', run: startMoodboard }],
      );
    case 'thin': {
      // named now, so the button still reads the right card if the board changes before it is pressed
      const names = namesOf([read.card]);
      return reply(
        `I only have one card to go on: ${names.join('')}. Add a few more photos, colours, songs or sketches for a fuller mood, or shall I read just this one?`,
        0,
        [{ label: 'Read just this', run: () => reply(readLine(what, names)) }],
      );
    }
    case 'read':
      return reply(readLine(what, namesOf(read.cards)));
    default: {
      const unhandled: never = read;
      return unhandled;
    }
  }
}
