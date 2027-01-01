// What a call sends, worked out from the call alone, so the scorer knows what the model was shown without it being kept.
// The prompts, the board and its budget are the app's own.
import { LOCAL_SCHEMA } from '../../src/shared/localEdits.ts';
import { LOCAL_FIGURES, type LocalFigures } from '../../src/shared/localFigures.ts';
import { localBoard, rewriteFits, roomForBoard, tokensIn } from '../../src/shared/localFit.ts';
import { editPrompt, rewritePrompt } from '../../src/shared/localPrompts.ts';
import type { Card } from '../../src/shared/model.ts';
import { type Box, union } from '../../src/shared/sketches.ts';
import { canonical } from '../../src/web/richtext/dialect.ts';
import type { Call } from './matrix.ts';
import { BOARDS, EDITS, type EditTask, REWRITES, type RewriteTask } from './tasks.ts';

// what a model that thinks first is given on top of its answer, since its thoughts count as a part of it
const THOUGHTS = 4_000;

/** The app's figures, with room to think for a call that thinks. */
export function figuresFor({ think }: Pick<Call, 'think'>): LocalFigures {
  if (!think) return LOCAL_FIGURES;
  const { rewrite, ask } = LOCAL_FIGURES.jobs;
  return {
    ...LOCAL_FIGURES,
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

/** The board as this call's model is shown it, with the space its cards take. Undefined when none of it fits. */
export function boardFor(call: Call): (NonNullable<ReturnType<typeof localBoard>> & { box: Box }) | undefined {
  const { board, ask, selected } = editOf(call),
    { cards = [], wires = [] } = BOARDS[board],
    figures = figuresFor(call),
    room = roomForBoard(call.window, ask.length, figures),
    shown = localBoard({ cards, wires }, new Set(selected), room, { bodyOf, figures });
  return shown && { ...shown, box: cards.map(({ x, y, w, h }): Box => ({ x, y, w, h })).reduce(union) };
}

export type Sent = {
  prompt: string;
  /** The JSON schema the answer is held to. */
  format?: unknown;
  /** The most it may answer with, and what the prompt was taken to be, in tokens. */
  cap: number;
  estimate: number;
};

/** `full`: today's prompt for Claude, given the board and the request. Undefined when the app would send nothing. */
export function sentFor(call: Call, full: (board: string, ask: string) => string): Sent | undefined {
  const figures = figuresFor(call),
    cap = figures.jobs[call.job].answer,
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
      const { board, left } = shown,
        prompt = call.prompt === 'full' ? full(board, ask) : editPrompt({ ask, board, left: left.length });
      return { ...sent(prompt), format: LOCAL_SCHEMA };
    }
    default: {
      const never: never = call.job;
      throw new Error(`no such job: ${String(never)}`);
    }
  }
}
