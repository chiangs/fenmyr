// Gathers a board's pen strokes (each one a drawing card) into sketches: what Myra and a build are sent as one picture and
// one entry. A stroke inside a section or a screen belongs to that container's sketch. The rest join when their boxes are
// near. Everything is in board units, so the zoom never matters.
import { nameOf } from './cardTypes.ts';
import type { Card } from './model.ts';
import { penW } from './pen.ts';
import { sitsIn } from './processSeed.ts';

export type Box = { x: number; y: number; w: number; h: number };

export type Sketch = {
  // the container's id, else the id of its first stroke in board order
  id: string;
  in: { kind: 'section' | 'screen'; id: string; name: string } | null;
  // drawing card ids, in board order
  strokes: string[];
  // the strokes' boxes joined, not the container's
  box: Box;
  // the highest index in `cards` among its strokes: how recently it was drawn
  last: number;
};

type Container = NonNullable<Sketch['in']> & { box: Box };
type Stroke = { id: string; box: Box; reach: number; at: number; container: Container | null };

// a pen's own width scaled up, with a floor, so a wide marker joins strokes a fine pen leaves apart
const REACH_FLOOR = 24;
const REACH_PER_WIDTH = 3;

const area = (b: Box) => b.w * b.h;

function holdsMiddle(outer: Box, inner: Box) {
  const mx = inner.x + inner.w / 2,
    my = inner.y + inner.h / 2;
  return mx > outer.x && mx < outer.x + outer.w && my > outer.y && my < outer.y + outer.h;
}

// 0 when the two overlap on this axis
const gap = (a: number, aLen: number, b: number, bLen: number) => Math.max(0, a - (b + bLen), b - (a + aLen));

const near = (a: Stroke, b: Stroke) => {
  const reach = Math.max(a.reach, b.reach);
  return gap(a.box.x, a.box.w, b.box.x, b.box.w) <= reach && gap(a.box.y, a.box.h, b.box.y, b.box.h) <= reach;
};

/** The smallest box holding both. */
export function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

function strokesOf(cards: readonly Card[]) {
  const containers: Container[] = [];
  for (const c of cards)
    if ((c.type === 'section' || c.type === 'screen') && !c.hidden)
      containers.push({ kind: c.type, id: c.id, name: nameOf(c) ?? '', box: c });
  const strokes: Stroke[] = [];
  cards.forEach((c, at) => {
    if (c.type !== 'drawing' || c.hidden) return;
    let container: Container | null = null;
    // the smallest container wins, and the later one on a tie, since it is drawn on top
    for (const k of containers)
      if (holdsMiddle(k.box, c) && (!container || area(k.box) <= area(container.box))) container = k;
    strokes.push({
      id: c.id,
      box: { x: c.x, y: c.y, w: c.w, h: c.h },
      reach: Math.max(REACH_FLOOR, REACH_PER_WIDTH * penW(c.pen, c.size)),
      at,
      container,
    });
  });
  return strokes;
}

// single linkage over the loose strokes: each one's group, as the index of the group's first stroke
function looseGroups(strokes: readonly Stroke[]) {
  const parent = strokes.map((_, i) => i);
  const find = (i: number): number => {
    const p = parent[i] ?? i;
    if (p === i) return i;
    const root = find(p);
    parent[i] = root;
    return root;
  };
  strokes.forEach((a, i) => {
    if (a.container) return;
    for (let j = 0; j < i; j++) {
      const b = strokes[j];
      if (!b || b.container || !near(a, b)) continue;
      // the lower index stays the root, so a group is named by its first stroke
      const [ri, rj] = [find(i), find(j)];
      parent[Math.max(ri, rj)] = Math.min(ri, rj);
    }
  });
  return strokes.map((_, i) => find(i));
}

/** The board's strokes as sketches, ordered by each one's first stroke. `cards` is in board order. */
export function sketchesOf(cards: readonly Card[]): Sketch[] {
  const strokes = strokesOf(cards);
  const roots = looseGroups(strokes);
  const sketches = new Map<string, Sketch>();
  strokes.forEach((s, i) => {
    const { container } = s,
      key = container ? `in ${container.id}` : `loose ${roots[i]}`,
      have = sketches.get(key);
    if (have) {
      have.strokes.push(s.id);
      have.box = union(have.box, s.box);
      have.last = Math.max(have.last, s.at);
      return;
    }
    const into = container && { kind: container.kind, id: container.id, name: container.name };
    sketches.set(key, { id: container?.id ?? s.id, in: into, strokes: [s.id], box: s.box, last: s.at });
  });
  return [...sketches.values()];
}

/** A sketch nothing has named: pen strokes loose on the board, or in a sketch's own section whose name is still empty.
 *  A glass section or a screen holding strokes is a container the person made for something else, so the sketch is
 *  taken to be named by it. `cards` is the board's, for the section's look. */
export function isUnnamed(sketch: Sketch, cards: readonly Card[]) {
  if (!sketch.in) return true;
  if (sketch.in.kind !== 'section' || sketch.in.name) return false;
  const id = sketch.in.id,
    section = cards.find(c => c.id === id);
  return section?.type === 'section' && section.look === 'sketch';
}

type Wires = readonly { a: string; b: string }[];

function tiered(sketches: readonly Sketch[], selected: ReadonlySet<string>, wires: Wires) {
  const wired = new Set<string>();
  for (const w of wires) {
    if (selected.has(w.a)) wired.add(w.b);
    if (selected.has(w.b)) wired.add(w.a);
  }
  const tier = (s: Sketch) => {
    const ids = s.in ? [...s.strokes, s.in.id] : s.strokes;
    if (ids.some(id => selected.has(id))) return 0;
    if (ids.some(id => wired.has(id))) return 1;
    return s.in ? 2 : 3;
  };
  return sketches.map(s => ({ s, tier: tier(s) })).sort((a, b) => a.tier - b.tier || b.s.last - a.s.last);
}

/** Sketches in the order to offer them: the selected ones, then those wired to a selected card, then the named ones, then
 * the rest, each tier with the most recently drawn first. The input is left as it is. */
export function rankSketches(sketches: readonly Sketch[], selected: ReadonlySet<string>, wires: Wires): Sketch[] {
  return tiered(sketches, selected, wires).map(e => e.s);
}

/** The sketches a selection is about, in the order to offer them: the selected ones, then those wired to a selected card. */
export function aboutSelection(sketches: readonly Sketch[], selected: ReadonlySet<string>, wires: Wires): Sketch[] {
  return tiered(sketches, selected, wires)
    .filter(e => e.tier < 2)
    .map(e => e.s);
}

/** A section or a screen that is part of a drawn layout: one a sketch is drawn in, one that holds such a container, or
 *  one that sits inside either. `parent` is the smallest bigger visible container that holds its middle (as `sitsIn`
 *  says) and `at` is its box from that parent's top left. Both are null for an outermost container. */
export type Part = {
  id: string;
  kind: 'section' | 'screen';
  name: string;
  parent: NonNullable<Sketch['in']> | null;
  at: Box | null;
};

type Held = NonNullable<Sketch['in']> & { card: Card };

// the smallest bigger container holding each one's middle. A container as big as another never holds it, and between
// two parents of the same size the lower id wins, so nothing here follows the order of the cards.
function parentsOf(containers: readonly Held[]) {
  const parents = new Map<string, Held>();
  for (const c of containers) {
    let best: Held | null = null;
    for (const p of containers) {
      if (!sitsIn(p.card, c.card) || area(p.card) <= area(c.card)) continue;
      if (!best || area(p.card) < area(best.card) || (area(p.card) === area(best.card) && p.id < best.id)) best = p;
    }
    if (best) parents.set(c.id, best);
  }
  return parents;
}

function layoutOf(cards: readonly Card[]) {
  const containers: Held[] = [];
  for (const c of cards)
    if ((c.type === 'section' || c.type === 'screen') && !c.hidden)
      containers.push({ kind: c.type, id: c.id, name: nameOf(c) ?? '', card: c });
  const parents = parentsOf(containers);
  const above = (id: string) => {
    const ids: string[] = [];
    for (let p = parents.get(id); p; p = parents.get(p.id)) ids.push(p.id);
    return ids;
  };
  // the strokes each container holds itself, as sketchesOf gives them, so the two never disagree on where one belongs
  const own = new Map<string, string[]>();
  for (const s of sketchesOf(cards)) if (s.in) own.set(s.in.id, s.strokes);
  // a container with a stroke in it, or in something it holds, holds a sketch
  const holders = new Set<string>(own.keys());
  for (const id of own.keys()) for (const up of above(id)) holders.add(up);
  const reading = (a: Held, b: Held) => a.card.y - b.card.y || a.card.x - b.card.x || (a.id < b.id ? -1 : 1);
  const parts = new Map<string, Part>();
  for (const c of containers.filter(c => holders.has(c.id) || above(c.id).some(id => holders.has(id))).sort(reading)) {
    const up = parents.get(c.id);
    parts.set(c.id, {
      id: c.id,
      kind: c.kind,
      name: c.name,
      parent: up ? { kind: up.kind, id: up.id, name: up.name } : null,
      at: up ? { x: c.card.x - up.card.x, y: c.card.y - up.card.y, w: c.card.w, h: c.card.h } : null,
    });
  }
  return { parts, own };
}

/** The parts of the board's drawn layouts by container id, in reading order (top to bottom, then left to right, then by
 *  id) so the order does not follow the cards'. A container is left out when it is hidden, or when no stroke is drawn in
 *  it, in anything it holds or in anything that holds it. `cards` is in board order. */
export function partsOf(cards: readonly Card[]): Map<string, Part> {
  return layoutOf(cards).parts;
}

/** The ids of the strokes that belong to a container or to any part inside it, depth first: its own in board order, then
 *  those of each part in reading order. Empty for a container that is not a part. */
export function strokesUnder(container: string, cards: readonly Card[]): string[] {
  const { parts, own } = layoutOf(cards);
  const within = new Map<string, string[]>();
  for (const p of parts.values()) if (p.parent) within.set(p.parent.id, [...(within.get(p.parent.id) ?? []), p.id]);
  const out: string[] = [];
  const walk = (id: string) => {
    out.push(...(own.get(id) ?? []));
    for (const inner of within.get(id) ?? []) walk(inner);
  };
  if (parts.has(container)) walk(container);
  return out;
}

/** A sketch as its picture draws it. One drawn in a container is pictured with the strokes of every part under that
 *  container too, so a layout is seen whole, and its box and `last` grow to hold them. The strokes keep the board's
 *  order, so the picture layers them as the board does. A sketch with no parts, and a loose one, comes back as it is.
 *  `cards` is in board order. */
export function wholeSketch(sketch: Sketch, cards: readonly Card[]): Sketch {
  if (!sketch.in) return sketch;
  const under = new Set(strokesUnder(sketch.in.id, cards));
  if (under.size <= sketch.strokes.length) return sketch;
  const strokes: string[] = [];
  let box: Box | null = null,
    last = sketch.last;
  for (const [at, c] of cards.entries()) {
    if (!under.has(c.id)) continue;
    strokes.push(c.id);
    box = box ? union(box, c) : { x: c.x, y: c.y, w: c.w, h: c.h };
    last = Math.max(last, at);
  }
  return { ...sketch, strokes, box: box ?? sketch.box, last };
}
