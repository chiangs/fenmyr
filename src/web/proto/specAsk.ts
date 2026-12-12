import type { Board } from '../../shared/model.ts';

// Asking the preview's frame for the process's spec. The frame answers with a message (the kit's specReply.ts), which
// the preview hands to specReply. What the board does with the answer is specCard.ts's, set from its init function, so
// the preview, which imports this, imports none of the board's code.
export type Prototype = Extract<Board, { kind: 'prototype' }>;

// how long the frame has to answer, and the most it may send
const WAIT_MS = 3000;
export const SPEC_MAX = 200_000;

/** What the frame sent: the spec, or no words when there is none. `blank` says it has none because flow.json has no
 *  process in it yet, and not because it has problems. */
export type Spec = { text: string; blank: boolean };

// the question in flight, if any: what settles it. A reply that comes with none, late or twice, finds nothing here.
let waiting: ((spec: Spec | null) => void) | null = null;

function ask(to: Window | null | undefined) {
  return new Promise<Spec | null>(done => {
    if (!to) return done(null);
    const settle = (spec: Spec | null) => {
      clearTimeout(timer);
      waiting = null;
      done(spec);
    };
    const timer = setTimeout(() => settle(null), WAIT_MS);
    waiting = settle;
    to.postMessage({ fenmyrSpec: true }, '*');
  });
}

/** What the frame sent as its spec. True when a press was waiting for it, false for a reply nobody asked for. */
export function specReply(text: string, blank: boolean) {
  const settle = waiting;
  settle?.({ text, blank });
  return !!settle;
}

let give: (b: Prototype, spec: Spec | null) => void = () => {};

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
