// Every drag in the renderer runs through here, so every one ends: when the pointer is let go, and when the system takes
// it back (a touch taken by a gesture, a pen leaving the screen, a capture the window loses). tools/drag-check.ts fails on
// a pointerup heard anywhere else in src/web unless tools/drag-allowed.json says why.

/** How a drag ended: let go, or taken back by the system before it was let go. */
type DragEnd = 'released' | 'cancelled';

type Hooks = {
  move?: (e: PointerEvent) => void;
  /** Runs once. On 'cancelled' the event may carry no useful position, so a caller drops nothing where it points. */
  end?: (how: DragEnd, e: PointerEvent) => void;
  /** Takes the pointer to this element for the drag, and ends it as cancelled if the element loses it. */
  capture?: Element;
};

// the drags running now, and what waits for them all to end
const live = new Set<AbortSignal>();
let waiting: (() => void)[] = [];

/** Resolves once no drag is running, so a change made from elsewhere doesn't move what is held. */
export const dragsDone = () => (live.size ? new Promise<void>(done => waiting.push(done)) : Promise.resolve());

/**
 * Follows the pointer that `start` belongs to until it is let go or cancelled. Listens on the window in the capture phase,
 * so no other handler can stop the end from arriving. Returns a stop that ends it without calling `end`.
 */
export function dragLoop(start: PointerEvent, { move, end, capture }: Hooks): () => void {
  const loop = new AbortController(),
    opts = { capture: true, signal: loop.signal };
  live.add(loop.signal);
  loop.signal.addEventListener('abort', () => {
    live.delete(loop.signal);
    if (live.size) return;
    const then = waiting;
    waiting = [];
    for (const done of then) done();
  });
  const mine = (e: Event): e is PointerEvent => e instanceof PointerEvent && e.pointerId === start.pointerId;
  const finish = (how: DragEnd) => (e: Event) => {
    if (!mine(e) || loop.signal.aborted) return;
    loop.abort();
    end?.(how, e);
  };
  addEventListener('pointermove', e => mine(e) && move?.(e), opts);
  addEventListener('pointerup', finish('released'), opts);
  addEventListener('pointercancel', finish('cancelled'), opts);
  if (capture) {
    capture.setPointerCapture(start.pointerId);
    // a finger's own capture moving off a child of this element sends one too, which is not this drag ending
    const lost = finish('cancelled');
    capture.addEventListener('lostpointercapture', e => e.target === capture && lost(e), opts);
  }
  return () => loop.abort();
}
