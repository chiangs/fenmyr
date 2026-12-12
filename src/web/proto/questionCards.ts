import { MAX_QUESTION_CARDS } from '../../shared/repos.ts';
import { save } from '../core/history.ts';
import { session } from '../core/state.ts';

// The cards Myra wrote the questions about a process's time on are a printout, as the spec's card is: questions to take to
// the people who do the steps, which a later build must not read as steps, whatever the items say. The prototype keeps their
// ids (`questions`), which a build's cards (brief.ts's aboutOf) and her own reading of the board (host/prompts.ts) leave out
// of the process. Kept in the prototype, not in the cards, so the cards stay as they are in every board file and template.

/** Remembers `added`, the cards a reply of Myra's to the question made on board `id`, as questions and no steps, as far as they
 *  are on that board, which is still open. Nothing else about the board changes, so Undo of the reply is as it was. */
export function keepAsQuestions(id: string, added: readonly string[]) {
  const b = session.board;
  if (b.kind !== 'prototype' || b.id !== id) return;
  const on = new Set(b.cards.map(c => c.id)),
    made = added.filter(c => on.has(c));
  if (!made.length) return;
  b.proto = { ...b.proto, questions: [...(b.proto.questions ?? []), ...made].slice(-MAX_QUESTION_CARDS) };
  save();
}
