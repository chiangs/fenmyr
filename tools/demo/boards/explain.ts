// How the two boards of explaining are laid out, How process prototypes work and How screen prototypes work: a reading
// path of sections, left to right in rows, each with the idea, the same idea in the demo's brief, and the view or button
// to look for it in. Every note explains, so every one is tagged #ignore.
import type { Card } from '../../../src/shared/model.ts';
import { column, type Lay, sectionAround } from '../lay.ts';
import { aside, PADS } from './kit.ts';

/** One idea of the reading path: its name, the idea, the idea in the brief, and where to look for it. */
export type Idea = { name: string; idea: string; here: string; look?: string };

const W = 320,
  GAP = 90;
const tabOf = (name: string) => 70 + name.length * 11;

// a section of the path at x, y: the idea over the brief's example, and a small note naming where to look
function section(l: Lay, it: Idea, x: number, y: number, brief: string): Card {
  const cards = [
    aside(l, it.idea, { w: W }),
    aside(l, it.here, { w: W, title: `In the ${brief}`, color: 'sky' }),
    ...(it.look ? [aside(l, it.look, { w: W, title: 'Look for it in', color: 'lilac' })] : []),
  ];
  column(cards, x, y, 20);
  return sectionAround(l, it.name, cards);
}

/** The reading path from x, y, `perRow` sections to a row, numbered in order. Returns the sections. */
export function path(l: Lay, ideas: Idea[], x: number, y: number, brief: string, perRow: number): Card[] {
  const made: Card[] = [];
  let top = y;
  for (let i = 0; i < ideas.length; i += perRow) {
    let left = x,
      bottom = top;
    for (const [j, it] of ideas.slice(i, i + perRow).entries()) {
      const name = `${i + j + 1} · ${it.name}`,
        s = section(l, { ...it, name }, left + PADS.side, top + PADS.top, brief);
      made.push(s);
      // a section's name sits on a tab that can be wider than the section, so the next one starts past both
      left = s.x + Math.max(s.w, tabOf(name)) + GAP;
      bottom = Math.max(bottom, s.y + s.h);
    }
    top = bottom + GAP;
  }
  return made;
}
