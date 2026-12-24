// Whether the selection bar is held where it is, with the pointer or the keyboard on it, and where and how tall it was put.

// The bars the pointer has moved on or pressed since they were last placed. One that appears under a pointer at rest is
// not in use yet, so it still goes where the board around it sends it, as when the Pieces picker closes.
const touched = new WeakSet<HTMLElement>();
const heard = new WeakSet<HTMLElement>();
export function hear(bar: HTMLElement) {
  if (heard.has(bar)) return;
  heard.add(bar);
  const touch = () => touched.add(bar);
  bar.addEventListener('pointermove', touch);
  bar.addEventListener('pointerdown', touch);
}

// A bar in use stays where it is, as an open popover does: with the pointer on it or on one of its dropdowns, or the
// keyboard on one of its controls. A change it makes can move what it is for (a wire's new shape moves its middle, a
// bigger font a card's top), and a bar that followed would jump from under the pointer. It goes to its new place once
// the pointer leaves it.
export const inUse = (bar: HTMLElement) =>
  (touched.has(bar) && bar.matches(':hover')) || !!bar.querySelector(':focus-visible');

// The bar's height when it was last placed, so a held bar whose rows change can keep the edge nearest its card
export const heightAt = new WeakMap<HTMLElement, number>();

// the bar grows toward the side away from its card: upward above it, whose rows then stack with the start of the order
// at the bottom, and downward everywhere else
export const growsUp = (bar: HTMLElement) => bar.dataset.side === 'above' && !bar.dataset.stuck;

// where the bar was put, as written to its translate
export function putAt(bar: HTMLElement): { x: number; y: number } | null {
  const [x, y] = bar.style.translate.split(' ').map(v => Number.parseFloat(v));
  return x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y) ? null : { x, y };
}

/** The bar was placed anew, so it is not in use until the pointer moves on it again. */
export const release = (bar: HTMLElement) => touched.delete(bar);
