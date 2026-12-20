// The charts the layout tests share: the hand-made ones, a few hundred made from a fixed seed, and the helpers that read
// a layout back against its wires.
import assert from 'node:assert';
import { type Box, type Edge, layoutChart, type Shape } from '../../src/shared/chartLayout.ts';

export type Spots = ReturnType<typeof layoutChart>;
export type Chart = {
  name: string;
  boxes: Box[];
  edges: Edge[];
  // the wires a flow leaves out of its count because they close a loop, as 'A>B'
  loops?: string[];
};

// 'A B:300x80': a card by its id, 240 wide and 140 high unless it says otherwise
export const boxes = (spec: string): Box[] =>
  spec
    .split(' ')
    .filter(Boolean)
    .map(t => {
      const [id = '', dims] = t.split(':');
      const [w = '240', h = '140'] = dims ? dims.split('x') : [];
      return { id, w: Number(w), h: Number(h) };
    });
// 'A>B B>C': a wire from A to B, then one from B to C
export const edges = (spec: string): Edge[] =>
  spec
    .split(' ')
    .filter(Boolean)
    .map(t => {
      const [a = '', b = ''] = t.split('>');
      return { a, b };
    });

const chart = (name: string, b: string, e: string, extra: Pick<Chart, 'loops'> = {}): Chart => ({
  name,
  boxes: boxes(b),
  edges: edges(e),
  ...extra,
});
const MIXED = 'A:300x80 B:120x200 C:200x60 D:90x90 E:400x120 F:50x300 G:240x140';

export const CHARTS: Chart[] = [
  chart('a straight flow', 'A B C D', 'A>B B>C C>D'),
  chart('a flow that splits and joins', 'A B C D E F', 'A>B A>C A>D B>E C>E D>F E>F'),
  chart(
    'the Flow chart starter, with its try again wire',
    'Start Open Tap Photo Signal End Wait',
    'Start>Open Open>Tap Tap>Photo Photo>Signal Tap>Signal Signal>End Signal>Wait Wait>Tap',
    { loops: ['Wait>Tap'] },
  ),
  chart('a loop with a step before it', 'A B C D', 'A>B B>C C>B C>D', { loops: ['C>B'] }),
  chart('a ring no card leads into', 'A B C', 'A>B B>C C>A', { loops: ['C>A'] }),
  chart('two cards that lead to each other', 'A B', 'A>B B>A', { loops: ['B>A'] }),
  chart('a ring apart from a chain that starts', 'P Q R S', 'P>Q R>S S>R', { loops: ['S>R'] }),
  chart('a ring with a tail, the tail first in the input', 'C A B', 'A>B B>A A>C', { loops: ['B>A'] }),
  chart(
    'a tree of depth 3 with uneven branches',
    'Root L M R L1 L2 L3 L1a M1 R1 R2 R2a R2b R2c',
    'Root>L Root>M Root>R L>L1 L>L2 L>L3 L1>L1a M>M1 R>R1 R>R2 R2>R2a R2>R2b R2>R2c',
  ),
  chart('two roots', 'R1 A B R2 C D E', 'R1>A R1>B R2>C R2>D R2>E'),
  chart('mixed sizes in a tree', MIXED, 'A>B A>C A>D B>E B>F C>G'),
  chart('mixed sizes in a flow', MIXED, 'A>B A>C A>D B>E B>F C>G D>G'),
  chart('a card with two parents', 'A B C D', 'A>C B>C C>D'),
  chart('a card with a second parent deeper down', 'R A X Y B', 'R>A A>X X>Y R>B Y>B'),
  chart('a wire that skips three cards', 'S A B C J', 'S>A A>B B>C C>J S>J'),
  chart('a split that rejoins after an uneven way', 'S A B C D J', 'S>A A>B B>C C>J S>D D>J'),
  chart('a loop back over three cards', 'S A B C D E', 'S>A A>B B>C C>D D>E E>A', { loops: ['E>A'] }),
  chart('a chain after a split', 'S Q Y N T1 T2 T3 T4', 'S>Q Q>Y Q>N Y>T1 T1>T2 T2>T3 T3>T4'),
  chart('a branch that splits again', 'R A B C A1 A2', 'R>A R>B R>C A>A1 A>A2'),
  chart(
    'an 8 step process, with a try again wire',
    'Start Fill:240x180 Check Approve:240x180 Reject Fix:240x180 Pay Done:240x180',
    'Start>Fill Fill>Check Check>Approve Check>Reject Reject>Fix Fix>Check Approve>Pay Pay>Done',
    { loops: ['Fix>Check'] },
  ),
  chart('a single card', 'A', ''),
  chart('no cards', '', ''),
  chart('wires to missing cards and from a card to itself', 'A B C', 'A>B B>B A>Ghost Ghost>C B>C'),
  chart('a wire given twice', 'A B C', 'A>B A>B B>C'),
  chart('cards no wire joins, beside a chart', 'A B C D E', 'A>B B>C'),
  chart('no wires at all', 'A B:100x300 C D', ''),
  chart('only a wire to a missing card', 'A B', 'A>Ghost'),
  { ...chart('a card of no size', 'B C', 'A>B A>C'), boxes: [{ id: 'A', w: 0, h: 0 }, ...boxes('B C')] },
];

// the same random numbers on every run, since a test that changes with the day cannot be repeated
export function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// `ring`: wires may run backwards, make loops, name a card that is not there or run from a card to itself
function generated(count: number, ring: boolean): Chart[] {
  const next = random(ring ? 7 : 11);
  const below = (n: number) => Math.floor(next() * n);
  return Array.from({ length: count }, (_, i) => {
    const ids = Array.from({ length: 1 + below(14) }, (_, k) => `c${k}`);
    const cards = ids.map(id => ({ id, w: 60 + below(260), h: 40 + below(220) }));
    const wires = Array.from({ length: below(ids.length * 2 + 1) }, () => {
      const a = below(ids.length),
        b = below(ids.length);
      if (ring) return { a: `c${a}`, b: next() < 0.05 ? 'ghost' : `c${b}` };
      return { a: `c${Math.min(a, b)}`, b: `c${Math.max(a, b)}` };
    });
    return { name: `${ring ? 'ring' : 'forward'} chart ${i}`, boxes: cards, edges: wires };
  });
}

export const SHAPES: Shape[] = ['flow', 'tree'];

export function spot(spots: Spots, id: string) {
  const s = spots.get(id);
  assert.ok(s, `no spot for ${id}`);
  return s;
}

// the cards by id, a repeated id keeping its first card
export function byId(list: Box[]) {
  const out = new Map<string, Box>();
  for (const b of list) if (!out.has(b.id)) out.set(b.id, b);
  return out;
}

// the wires that join two different cards that are there, each pair once
export function known(chart: Chart) {
  const cards = byId(chart.boxes);
  const seen = new Set<string>();
  return chart.edges.filter(e => {
    const key = `${e.a}>${e.b}`;
    if (e.a === e.b || !cards.has(e.a) || !cards.has(e.b) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function size(chart: Chart, id: string) {
  const b = byId(chart.boxes).get(id);
  assert.ok(b, `no card ${id}`);
  return b;
}

export function layout(chart: Chart, shape: Shape) {
  return layoutChart(chart.boxes, chart.edges, shape);
}

export const GENERATED = [...generated(150, false), ...generated(150, true)];
export const FORWARD = GENERATED.filter(g => g.name.startsWith('forward'));
