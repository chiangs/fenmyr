import { gapCards, gapQuestion, type TimeGap } from '../../shared/timeGap.ts';
import { session, stillOn } from '../core/state.ts';
import { ask } from '../myra/chat.ts';
import { type Prototype, whenGapSent } from './gapAsk.ts';

// The person asking Myra what might be missing from a process, put to her as the person would: her line is "What might be
// missing from this process?", and the facts the frame sent go with it where the chat doesn't show them. Her answer is one
// checklist of questions for the people who do each step, which the board keeps out of the process (`questions` on the
// prototype, set by the reply that adds it: myra/effects.ts).

// one ask at a time, so a frame that sends again while she works, or a double press, makes one
let asking = false;

async function put(b: Prototype, gap: TimeGap) {
  if (asking || !stillOn(b.id)) return;
  asking = true;
  try {
    const here = new Set(session.board.cards.map(c => c.id)),
      { shown, sent } = gapQuestion(gap, here),
      // the cards as she sees them selected: the ones the steps came from that are on the board
      sel = gapCards(gap).filter(id => here.has(id));
    await ask(sent, false, { sel, pictures: false, vaults: [], web: false, added: [], questions: true }, false, shown);
  } finally {
    asking = false;
  }
}

export function initGapPut() {
  whenGapSent((b, gap) => void put(b, gap));
}
