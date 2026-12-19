import type { Board } from '../../shared/model.ts';
import { readTriedChanges } from '../../shared/triedChanges.ts';
import { sendCardNames } from './cardNames.ts';
import { checksFromFrame, sendChecks } from './checks.ts';
import { gapFromFrame } from './gapAsk.ts';
import { guessesFromFrame, type Prototype } from './guessAsk.ts';
import { sendTries } from './triesAsk.ts';
import { waitsFromFrame } from './waits.ts';

/** What a process's frame sent about the process, for `b`, the prototype it runs: the changes tried on it, to put on the
 *  board; the facts about the time no card explains, which Myra writes questions from; the guesses of its Simulate tab, which
 *  are the questions as they are; the waits of its last simulation, drawn on the board's cards; or what the person checks it
 *  against: what they said of how the board was read before Simulate ran, and their own cases. The line to log when what it
 *  sent was refused, and none when it was taken or is none of these. */
export function processFromFrame(b: Prototype, d: Record<string, unknown>): string | undefined {
  if (d.type === 'tries') {
    const got = readTriedChanges(d.tries);
    if (got.kind === 'refused') return got.why;
    sendTries(b, got.tries);
  }
  if (d.type === 'gap') return gapFromFrame(b, d.gap);
  if (d.type === 'guesses') return guessesFromFrame(b, d.guesses);
  if (d.type === 'waits') return waitsFromFrame(b, d.waits);
  return checksFromFrame(b, d);
}

/** A process prototype's frame that has just loaded is told what the board calls the cards its flow names, which readings of
 *  the board were said to be right, and the person's own cases. */
export const tellProcessFrame = (b: Extract<Board, { kind: 'prototype' }>, root: string, frame: HTMLIFrameElement) =>
  Promise.all([sendCardNames(b, root, frame), sendChecks(b, root, frame)]);
