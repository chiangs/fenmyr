import { askedFor, type GuessSet, guessCard } from '../../shared/guessAsk.ts';
import { showPlaced } from '../canvas/handles.ts';
import { selectOnly } from '../canvas/selection.ts';
import { session, stillOn } from '../core/state.ts';
import { applyHeld, holdReply, Turn } from '../myra/apply.ts';
import { say } from '../myra/say.ts';
import { type Prototype, whenGuessesSent } from './guessAsk.ts';

// The guesses of a process put on the board as one checklist of questions, "Questions about the numbers", for the person to take
// to the people who know. No model is asked: the words come from the facts the frame sent (shared/guessAsk.ts), and the card is
// added as any card of Myra's is, so it is placed clear of the process, marked as questions (`asks`, set as it is added:
// myra/plan.ts) so a build and she herself keep it out of the process, and is one step of Undo. Pressed again with the same
// guesses it makes no second card: the view goes to the first.

// one at a time, so a double press, or a frame that sends again while the card is being made, makes one
let putting = false;

async function put(b: Prototype, set: GuessSet) {
  if (putting || !stillOn(b.id)) return;
  putting = true;
  try {
    const { title, items, say: line } = guessCard(set),
      there = askedFor(session.board.cards, items),
      have = session.board.cards.find(c => c.id === there);
    if (have) {
      selectOnly([have.id]);
      showPlaced([have], have);
      say('Those questions are already on the board.', 5000);
      return;
    }
    const reply = { say: line, add: [{ type: 'checklist', title, items }] },
      sees = { sel: [], pictures: false, vaults: [], web: false, added: [], questions: true as const };
    await Turn.take(
      async turn =>
        applyHeld(turn, await holdReply(reply, 'Put the guesses on the board', { asked: false, used: [], sees })),
      b.id,
    );
  } finally {
    putting = false;
  }
}

export function initGuessPut() {
  whenGuessesSent((b, set) => void put(b, set));
}
