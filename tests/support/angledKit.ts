// What the tests of an angled wire share: a note, a wire as the page draws it in the board's own coordinates, and whether a
// route has only horizontal and vertical segments.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { rect } from './settled.ts';

export type Pt = { x: number; y: number };

export const note = (id: string, x: number, y: number) => ({
  id,
  type: 'note',
  x,
  y,
  w: 200,
  h: 100,
  r: 0,
  text: id,
  color: 'butter',
});

// the 5000 px the drawing is shifted by (src/web/canvas/wires.ts)
const SHIFT = 5000;
// a wire as drawn, in the board's own coordinates: the points its line goes through, and the arrowhead's three
export const drawnAngled = (page: Page, id: string) =>
  page.evaluate(
    ({ id, shift }) => {
      const hit = document.querySelector(`.wires path.w-hit[data-wire="${id}"]`),
        head = hit?.previousElementSibling?.classList.contains('w-arrow') ? hit.previousElementSibling : null,
        line = head ? head.previousElementSibling : (hit?.previousElementSibling ?? null),
        pairs = (d: string | null | undefined) => {
          const n = (d ?? '').match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
          return Array.from({ length: Math.floor(n.length / 2) }, (_, i) => ({
            x: (n[i * 2] ?? 0) - shift,
            y: (n[i * 2 + 1] ?? 0) - shift,
          }));
        };
      return {
        d: line?.getAttribute('d') ?? '',
        pts: pairs(line?.getAttribute('d')),
        head: pairs(head?.getAttribute('d')),
      };
    },
    { id, shift: SHIFT },
  );

export const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;
export const samePt = (p: Pt, q: Pt) => same(p.x, q.x) && same(p.y, q.y);
export const at = <T>(list: T[], i: number): T => {
  const item = list.at(i);
  assert(item !== undefined, `there is an item ${i}`);
  return item;
};
// every segment of a route is horizontal or vertical
export const square = (pts: Pt[]) =>
  pts.length > 1 &&
  pts.every((p, i) => {
    const q = pts[i + 1];
    return !q || same(p.x, q.x) || same(p.y, q.y);
  });

// the middle of an element on the screen, once the page has stopped moving
export const centreOf = async (page: Page, selector: string) => {
  const r = await rect(page, selector);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
