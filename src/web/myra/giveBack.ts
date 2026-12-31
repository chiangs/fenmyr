import { textField } from '../ui/dom.ts';
import { boardGone, clearedCount, giveBackWords, wordsAfter } from './chatDraft.ts';
import { setChatText } from './chatInput.ts';
import { editOf, type Line } from './editSent.ts';
import { reply } from './say.ts';
import type { Sees } from './sees.ts';
import { putBack, removeAdded } from './seesStrip.ts';

/** A message that did not reach Myra: the board it was written on, what the person typed (empty when the words were not
 *  theirs, as with a starter), what went with it, and the Clear all chats count when it was sent. */
export type Unsent = { board: string; words: string; sees: Sees; cleared: number };

// the messages whose words went back in the input, and not those that found others being written there
const wordsBack = new WeakSet<Unsent>();

/** Gives a message that never reached Myra back to the person: the words to the input when it is empty, and the files
 *  and pasted texts to the strip, all on the board it was written on. After Clear all chats, or once the board is gone,
 *  nothing comes back. A message being edited (`line`: which it is) waits for how the edit ends. */
export function giveBack(unsent: Unsent, line: Line | undefined) {
  const { board, words, cleared } = unsent,
    { added } = unsent.sees,
    edit = editOf(board, line);
  if (cleared !== clearedCount() || boardGone(board)) return;
  if (edit) return void (edit.giveBack = () => giveBack(unsent, undefined));
  const left = putBack(board, added, wordsAfter(board, words));
  if (words && giveBackWords(board, words)) wordsBack.add(unsent);
  if (left)
    reply(
      `There was no room to put back ${left === 1 ? 'one file or pasted text' : `${left} files or pasted texts`} you added after sending, so I left ${left === 1 ? 'it' : 'them'} out.`,
    );
}

/** Takes back what `giveBack` gave, as the message is to be asked again after all: the words while the input still holds
 *  just those, and what went with them unless the person has changed the words. */
export function takeBack(unsent: Unsent, line: Line | undefined) {
  const { board, words, sees } = unsent;
  const edit = editOf(board, line);
  if (edit) delete edit.giveBack;
  const same = textField('mcInput').value === words;
  // words given back and changed since are a message of their own by now, and what was added may be for it
  if (wordsBack.delete(unsent) && !same) return;
  for (const a of sees.added) removeAdded(a.id);
  if (words && same) setChatText('');
}
