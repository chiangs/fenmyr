// What a call sends, worked out from the call alone, so the scorer knows what the model was shown without it being kept.
// The prompts, the board and its budget are the app's own.
import { createHash } from 'node:crypto';
import { LOCAL_SCHEMA } from '../../src/shared/localEdits.ts';
import type { LocalFigures } from '../../src/shared/localFigures.ts';
import { localBoard, namedIn, rewriteFits, roomForBoard, tokensIn } from '../../src/shared/localFit.ts';
import { editPrompt, type Named, rewritePrompt, selectionLine } from '../../src/shared/localPrompts.ts';
import type { Card } from '../../src/shared/model.ts';
import { type Box, union } from '../../src/shared/sketches.ts';
import { canonical } from '../../src/web/richtext/dialect.ts';
import { FIGURES } from './figures.ts';
import type { Call } from './matrix.ts';
import { BOARDS, EDITS, type EditTask, LINES, REWRITES, type RewriteTask } from './tasks.ts';

// what a model that thinks first is given on top of its answer, since its thoughts count as a part of it
const THOUGHTS = 4_000;

/** The figures of the trial, with room to think for a call that thinks. */
export function figuresFor({ think }: Pick<Call, 'think'>): LocalFigures {
  if (!think) return FIGURES;
  const { rewrite, ask } = FIGURES.jobs;
  return {
    ...FIGURES,
    jobs: {
      rewrite: { ...rewrite, answer: rewrite.answer + THOUGHTS },
      ask: { ...ask, answer: ask.answer + THOUGHTS },
    },
  };
}

export function editOf({ task }: Pick<Call, 'task'>): EditTask {
  const t = EDITS.find(t => t.id === task);
  if (!t) throw new Error(`There is no edit called ${task}.`);
  return t;
}
export function rewriteOf({ task }: Pick<Call, 'task'>): RewriteTask {
  const t = REWRITES.find(t => t.id === task);
  if (!t) throw new Error(`There is no rewrite called ${task}.`);
  return t;
}

const bodyOf = (c: Card) => {
  if (c.type !== 'note') return '';
  return c.rich ? canonical(c.body ?? '') : (c.body ?? '');
};

/** The board as this call's model is shown it, with its selected cards and the space all of its cards take. Undefined when none of it fits. */
export function boardFor(
  call: Call,
): (NonNullable<ReturnType<typeof localBoard>> & { named: Named[]; box: Box }) | undefined {
  const { board, ask, selected } = editOf(call),
    { cards = [], wires = [] } = BOARDS[board],
    figures = figuresFor(call),
    named = namedIn(cards, new Set(selected)),
    room = roomForBoard(call.window, ask.length + selectionLine(named).length, figures),
    shown = localBoard({ cards, wires }, new Set(selected), room, { bodyOf, figures });
  return shown && { ...shown, named, box: cards.map(({ x, y, w, h }): Box => ({ x, y, w, h })).reduce(union) };
}

export type Sent = {
  prompt: string;
  /** The JSON schema the answer is held to. */
  format?: unknown;
  /** The most it may answer with, and what the prompt was taken to be, in tokens. */
  cap: number;
  estimate: number;
};

/** What only the host has: who Myra is, and today's prompt for Claude, given the board and the request. */
export type Words = { persona: string; full: (board: string, ask: string) => string };

const LINE = 200;
const linePrompt = (persona: string, moment: string) => `${persona}

You speak in the first person, in plain British English, warmly and in few words. Say one line to the person, of at most 25 words. Answer with the line and nothing else: no quotes around it.

The moment: ${moment}`;

/** Undefined when the app would send nothing. */
export function sentFor(call: Call, { persona, full }: Words): Sent | undefined {
  const figures = figuresFor(call),
    cap = call.job === 'line' ? LINE : figures.jobs[call.job].answer,
    sent = (prompt: string) => ({ prompt, cap, estimate: tokensIn(prompt, figures) });
  switch (call.job) {
    case 'rewrite': {
      const t = rewriteOf(call),
        prompt = rewritePrompt(t);
      return rewriteFits(prompt, t.text, call.window, figures) ? sent(prompt) : undefined;
    }
    case 'ask': {
      const { ask } = editOf(call),
        shown = boardFor(call);
      if (!shown) return undefined;
      const { board, left, named, box } = shown,
        prompt =
          call.prompt === 'full'
            ? full(board, ask)
            : editPrompt({ ask, board, left: left.length, box, selected: named });
      return { ...sent(prompt), format: LOCAL_SCHEMA };
    }
    case 'line': {
      const t = LINES.find(t => t.id === call.task);
      if (!t) throw new Error(`There is no line called ${call.task}.`);
      return sent(linePrompt(persona, t.moment));
    }
    default: {
      const never: never = call.job;
      throw new Error(`no such job: ${String(never)}`);
    }
  }
}

/** A prompt's fingerprint, which is kept with its answer. Its length isn't enough, since cards in another order are as long. */
export const askedOf = (prompt = ''): string => createHash('sha256').update(prompt).digest('hex').slice(0, 16);

/** Whether a kept answer was to what is asked today. A task or a prompt that was put right since makes the old answers to it
 *  worthless, and nothing else would show that. The words only the host has aren't here, so what holds them isn't compared. */
export const sameAsked = (run: Call & { asked?: string | undefined }): boolean =>
  run.prompt === 'full' ||
  run.job === 'line' ||
  askedOf(sentFor(run, { persona: '', full: () => '' })?.prompt) === run.asked;
