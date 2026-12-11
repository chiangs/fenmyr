import { type TriedChange, triedCards, triedQuestion } from '../../shared/triedChanges.ts';
import { session, stillOn } from '../core/state.ts';
import { ask } from '../myra/chat.ts';
import { type Prototype, whenTriesSent } from './triesAsk.ts';

// The changes a person tried on a process, put on the board by asking Myra for them as the person would: her line is "Put
// these on the board: …", her answer changes the cards they came from in one step, and the build in it is sent the changes
// to be checked against (the question's `sees`, which her answer's effects read).

// one ask at a time, so a frame that sends again while she works, or a double press, makes one
let asking = false;

async function put(b: Prototype, tries: readonly TriedChange[]) {
  if (asking || !stillOn(b.id) || !tries.length) return;
  asking = true;
  try {
    const { shown, sent } = triedQuestion(tries),
      here = new Set(session.board.cards.map(c => c.id));
    // the cards as she sees them selected: the ones the changes came from that are on the board, which a wire's id isn't
    const sel = triedCards(tries).filter(id => here.has(id));
    await ask(sent, false, { sel, pictures: false, vaults: [], web: false, added: [], tries }, false, shown);
  } finally {
    asking = false;
  }
}

export function initTriesPut() {
  whenTriesSent((b, tries) => void put(b, tries));
}
