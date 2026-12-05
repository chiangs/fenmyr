// /vibe in Myra's chat. What needs no thinking is answered at once: no words after it, nothing on the board to feel, or one
// card to go on. Anything more is a reading of hers, which vibeHeld.ts holds behind Build it on a prototype board and shows
// with an offer of a new prototype board on any other.
import { cardName } from '../../shared/cardTypes.ts';
import { sketchesOf } from '../../shared/sketches.ts';
import { vibeRead } from '../../shared/vibe.ts';
import { session } from '../core/state.ts';
import { addTemplate, templateEntries } from '../features/templateList.ts';
import { ask } from './chat.ts';
import { addMsg } from './chatLog.ts';
import { reply } from './say.ts';
import { takeSees } from './seesStrip.ts';
import { endAsk, readingAsk, startVibe, vibeSees } from './vibeHeld.ts';
import { palettesOf } from './vibePalette.ts';

// the Moodboard starter goes through the same code as /template moodboard and the picker's row
function startMoodboard() {
  const entry = templateEntries().find(e => e.kind === 'starter' && e.key === 'Moodboard');
  return entry && addTemplate(entry);
}

// What each piece is called, in the order given. A sketch is one thing to the person however many strokes it has.
export function namesOf(ids: readonly string[]) {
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

// The person's line is added here because /vibe doesn't echo: an instant answer has no ask to add it, and a reading's ask
// adds its own.
function instant(what: string, ...answer: Parameters<typeof reply>) {
  addMsg('me', what ? `/vibe ${what}` : '/vibe');
  return reply(...answer);
}

// Her reading of these cards, asked for now, once the colours of their pictures are measured: they go with the ask and
// with every correction of it. If none comes (an error, a stop, her words alone), nothing stays waiting for one.
async function readIt(what: string, cards: string[]) {
  const board = session.board.id,
    palettes = await palettesOf(
      session.board.cards.filter(c => cards.includes(c.id)),
      id => namesOf([id]).join(''),
    );
  // another board opened meanwhile, and the cards are not the ones in front of the person
  if (session.board.id !== board) return;
  const id = startVibe(board, what, cards, palettes);
  return ask(readingAsk(what), false, vibeSees(board, takeSees())).finally(() => endAsk(id));
}

// A thin read is one piece: a card, or a sketch, which is every stroke of it that vibeRead reads.
function pieceOf(card: string) {
  const { cards } = session.board,
    sketch = sketchesOf(cards).find(s => s.strokes.includes(card)),
    picked = cards.some(c => session.sel.has(c.id));
  if (!sketch) return [card];
  return sketch.strokes.filter(id => {
    const c = cards.find(x => x.id === id);
    return c && !c.hidden && (!picked || session.sel.has(id));
  });
}

export function slashVibe(arg: string) {
  const what = arg.trim();
  if (!what) return instant(what, 'What should I make? For example, /vibe landing page or /vibe mobile menu.');
  const read = vibeRead(session.board.cards, session.sel);
  switch (read.kind) {
    case 'empty':
      return instant(
        what,
        "There's nothing here for me to feel yet. Add photos, colours, a song or a sketch, or start a mood board ✦",
        0,
        [{ label: 'New mood board', run: startMoodboard }],
      );
    case 'thin': {
      // named now, so the button still reads the right card if the board changes before it is pressed
      const names = namesOf([read.card]),
        cards = pieceOf(read.card);
      return instant(
        what,
        `I only have one card to go on: ${names.join('')}. Add a few more photos, colours, songs or sketches for a fuller mood, or shall I read just this one?`,
        0,
        [{ label: 'Read just this', run: () => readIt(what, cards) }],
      );
    }
    case 'read':
      return readIt(what, read.cards);
    default: {
      const unhandled: never = read;
      return unhandled;
    }
  }
}
