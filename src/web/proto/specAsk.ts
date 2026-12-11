import type { Board } from '../../shared/model.ts';

// Asking the preview's frame for the process's spec. The frame answers with a message (the kit's specReply.ts), which
// the preview hands to specReply. What the board does with the answer is specCard.ts's, set from its init function, so
// the preview, which imports this, imports none of the board's code.
export type Prototype = Extract<Board, { kind: 'prototype' }>;

// how long the frame has to answer, and the most it may send
const WAIT_MS = 3000;
export const SPEC_MAX = 200_000;

// the question in flight, if any: what settles it. A reply that comes with none, late or twice, finds nothing here.
let waiting: ((text: string | null) => void) | null = null;

function ask(to: Window | null | undefined) {
  return new Promise<string | null>(done => {
    if (!to) return done(null);
    const settle = (text: string | null) => {
      clearTimeout(timer);
      waiting = null;
      done(text);
    };
    const timer = setTimeout(() => settle(null), WAIT_MS);
    waiting = settle;
    to.postMessage({ fenmyrSpec: true }, '*');
  });
}

/** What the frame sent as its spec. True when a press was waiting for it, false for a reply nobody asked for. */
export function specReply(text: string) {
  const settle = waiting;
  settle?.(text);
  return !!settle;
}

let give: (b: Prototype, spec: string | null) => void = () => {};

/** Sets what happens with the answer to a press: the spec as the frame sent it, or null when it sent none in time. */
export function whenSpecAsked(fn: typeof give) {
  give = fn;
}

let busy = false;

/** The "Put spec on board" button: asks the frame (`to`) once, and gives the answer to the board. A press while one is
 *  waiting is dropped. */
export async function askForSpec(b: Prototype, to: Window | null | undefined) {
  if (busy) return;
  busy = true;
  try {
    give(b, await ask(to));
  } finally {
    busy = false;
  }
}
