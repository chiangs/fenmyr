import { gapFromFrame } from './gapAsk.ts';
import { guessesFromFrame, type Prototype } from './guessAsk.ts';

/** What a process's frame sent to have questions put on the board: the facts about the time no card explains, which Myra writes
 *  the questions from, or the guesses of its Simulate tab, which are the questions as they are. The line to log when what it
 *  sent was refused, and none when it was taken or is neither. */
export function questionsFromFrame(b: Prototype, d: Record<string, unknown>): string | undefined {
  if (d.type === 'gap') return gapFromFrame(b, d.gap);
  if (d.type === 'guesses') return guessesFromFrame(b, d.guesses);
  return undefined;
}
