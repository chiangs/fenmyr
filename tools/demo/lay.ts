// What every board module of the demo project shares: a card maker whose ids are the same on every run, cards placed in
// rows and columns, a section with its question and its Try it, swim lanes laid out by the app's own chart layout, and the
// board as it is stored. A module returns a board and nothing else, so tools/demo/files.ts writes them all alike.
import { BOARD_FORMAT } from '../../src/shared/boardFormat.ts';
import { type CardType, sizeOf } from '../../src/shared/cardTypes.ts';
import { IGNORE_TAG } from '../../src/shared/ignoreTag.ts';
import { layoutLanes } from '../../src/shared/laneLayout.ts';
import { type Card, isCard, type StoredBoard, type Wire } from '../../src/shared/model.ts';
import { sitsIn } from '../../src/shared/processSeed.ts';
import { applyKind } from '../../src/shared/wireKind.ts';
import { setLabel } from '../../src/shared/wireLabel.ts';
import { runsAround } from '../../src/web/myra/laneRoutes.ts';
import { GLASS_PAD } from '../../src/web/wireframe/sectionPad.ts';

/** A board being made: its cards and wires so far, and the maker of cards. */
export type Lay = { card: (type: CardType, at: Partial<Card>) => Card; cards: Card[]; wires: Wire[] };

// the one size of the question note and of the Try it note, so they sit alike in every section
const QUESTION = { w: 260, h: 150 };
const TRY = { w: 260, h: 120 };
// the room between a section's last card and the Try it note under it
const BELOW = 24;
// a lane's step, which has a title and no more
const STEP = { w: 200, h: 90 };
// the colours new lanes go through, top to bottom, as Myra's lanes do
const LANE_COLOURS = ['sky', 'butter', 'mint', 'lilac', 'peach', 'pink'];

// each board's way of making an id for a wire, since a wire has no maker of its own
const wireIds = new WeakMap<Lay, () => string>();

/** A board's maker: ids are `<prefix>-<n>` from a counter, so a draft is the same every time. Cards are straight and white
 *  to begin with, and the maker keeps each one it makes in `cards`, in the order made, which is the order they stack in. */
export function board(prefix: string): Lay {
  let n = 0;
  const mint = () => `${prefix}-${++n}`;
  const l: Lay = {
    cards: [],
    wires: [],
    card(type, at) {
      const [w, h] = sizeOf(type),
        made = {
          id: mint(),
          type,
          x: 0,
          y: 0,
          w,
          h,
          r: 0,
          // a text card with no colour draws in the app's own ink, and one called white would draw white letters
          ...(type === 'text' ? {} : { color: 'white' }),
          ...(type === 'collection' ? { kids: [] } : {}),
          ...(type === 'colour' ? { hex: '#ffffff' } : {}),
          ...at,
        };
      if (!isCard(made)) throw new Error(`a ${type} card is missing a field it needs`);
      l.cards.push(made);
      return made;
    },
  };
  wireIds.set(l, mint);
  return l;
}

/** Cards placed left to right from `x`, `gap` apart, top-aligned at `y`. Returns them. */
export function row(cards: Card[], x: number, y: number, gap = 24): Card[] {
  let at = x;
  for (const c of cards) {
    Object.assign(c, { x: at, y });
    at += c.w + gap;
  }
  return cards;
}

/** Cards placed top to bottom from `y`, `gap` apart, left-aligned at `x`. Returns them. */
export function column(cards: Card[], x: number, y: number, gap = 24): Card[] {
  let at = y;
  for (const c of cards) {
    Object.assign(c, { x, y: at });
    at += c.h + gap;
  }
  return cards;
}

// a section goes behind what it holds, since cards stack in the order they were made
function behind(l: Lay, section: Card, held: readonly Card[]) {
  const first = Math.min(...held.map(c => l.cards.indexOf(c)).filter(i => i >= 0));
  l.cards.splice(l.cards.indexOf(section), 1);
  l.cards.splice(Number.isFinite(first) ? first : l.cards.length, 0, section);
}

/** A section card sized to hold `cards` with `pad` at the sides and under them, and the room for its name above, named
 *  `title`. It stacks behind them. */
export function sectionAround(l: Lay, title: string, cards: Card[], pad = GLASS_PAD.side): Card {
  if (!cards.length) throw new Error(`section “${title}” holds no cards`);
  const left = Math.min(...cards.map(c => c.x)),
    top = Math.min(...cards.map(c => c.y)),
    right = Math.max(...cards.map(c => c.x + c.w)),
    bottom = Math.max(...cards.map(c => c.y + c.h));
  const section = l.card('section', {
    name: title,
    x: left - pad,
    y: top - GLASS_PAD.top,
    w: right - left + pad * 2,
    h: bottom - top + GLASS_PAD.top + pad,
  });
  behind(l, section, cards);
  return section;
}

/** The question note: white, at the top right of `section` under its name, tagged #ignore, and the same size everywhere.
 *  A section too small for it grows to hold it; room for it among the cards is the module's to leave. */
export function question(l: Lay, section: Card, text: string): Card {
  section.w = Math.max(section.w, QUESTION.w + GLASS_PAD.side * 2);
  section.h = Math.max(section.h, GLASS_PAD.top + QUESTION.h + GLASS_PAD.side);
  return l.card('note', {
    ...QUESTION,
    x: section.x + section.w - QUESTION.w - GLASS_PAD.side,
    y: section.y + GLASS_PAD.top,
    body: text,
    color: 'white',
    tags: [IGNORE_TAG],
  });
}

/** A "Try it" note: butter, titled Try it, tagged #ignore, under the last card the section holds. The section grows to
 *  hold it. */
export function tryIt(l: Lay, section: Card, text: string): Card {
  const held = l.cards.filter(c => sitsIn(section, c)),
    bottom = held.length ? Math.max(...held.map(c => c.y + c.h)) : section.y + GLASS_PAD.top - BELOW,
    note = l.card('note', {
      ...TRY,
      x: section.x + GLASS_PAD.side,
      y: bottom + BELOW,
      title: 'Try it',
      body: text,
      color: 'butter',
      tags: [IGNORE_TAG],
    });
  section.h = Math.max(section.h, note.y + note.h + GLASS_PAD.side - section.y);
  return note;
}

/** A step of a lane: its Title alone, or a note with its Body and the height that holds it, and a colour of its own. */
export type Step = string | { title: string; body?: string; h?: number; color?: string; tags?: string[] };
/** A wire between two steps, by their titles, with its words. A dashed one is a way some cases choose, and a part hangs
 *  the second card off the first with a Hierarchy wire. */
export type Join = [from: string, to: string, words?: string, how?: 'dashed' | 'part'];

// the room a wire's words need between its steps: their width, guessed from their length, the room their box keeps round
// them and the line past them, as Myra's charts give it (src/web/myra/chartEdges.ts), twice over on a wire with corners
const roomOf = (w: Wire) => (w.label ? Math.min(Math.ceil(w.label.length * 7.5) + 40, 360) * (w.angled ? 2 : 1) : 0);
// how many times the lanes are laid out again for the wires that run round a card, as Myra does
const AGAIN = 2;

/** Swim lanes laid out by the chart layout Myra uses (src/shared/laneLayout.ts): a section for each person, named for them,
 *  with their steps as notes in columns that follow the flow across all the lanes, and a Flow wire for each pair in
 *  `wires`, which name the two steps and may say the words on it. A wire between lanes that would go through a card is
 *  given square corners and runs round it, as hers do (src/web/myra/laneRoutes.ts). The top left of the first lane is the
 *  board's 0, 0. A person with no steps gets no lane. Returns the sections, then the steps. */
export function lanes(l: Lay, people: { name: string; steps: Step[] }[], wires: Join[]): Card[] {
  const steps = new Map<string, Card>(),
    laneOf = new Map<string, number>(),
    lanesOf = people.map((p, i) =>
      p.steps.map(s => {
        const { title, ...more } = typeof s === 'string' ? { title: s } : s;
        if (steps.has(title)) throw new Error(`step “${title}” is in two lanes, or twice in one`);
        const step = l.card('note', { ...STEP, title, ...more });
        steps.set(title, step);
        laneOf.set(step.id, i);
        return step;
      }),
    );
  const end = (name: string) => {
    const c = steps.get(name);
    if (!c) throw new Error(`a wire joins “${name}”, which is no step`);
    return c;
  };
  const mint = wireIds.get(l);
  if (!mint) throw new Error('lanes needs a board made by board()');
  const made = wires.map(([from, to, words, how]) => {
    const wire: Wire = { id: mint(), a: end(from).id, b: end(to).id };
    applyKind(wire, how === 'part' ? 'hierarchy' : 'flow');
    if (how === 'dashed') wire.dash = true;
    if (words) setLabel(wire, words);
    return wire;
  });
  l.wires.push(...made);
  const layOut = () => {
    const laid = layoutLanes(
      lanesOf.map(cards => ({ cards })),
      made.map(w => ({ a: w.a, b: w.b, ...(w.label ? { room: roomOf(w) } : {}) })),
      GLASS_PAD,
    );
    for (const c of steps.values()) {
      const at = laid.spots.get(c.id);
      if (at) Object.assign(c, { x: at.x + GLASS_PAD.side, y: at.y + GLASS_PAD.top });
    }
    return laid;
  };
  let laid = layOut();
  for (let again = 0; again <= AGAIN; again++) {
    const boxes = new Map([...steps.values()].map(c => [c.id, { x: c.x, y: c.y, w: c.w, h: c.h }])),
      runs = runsAround(boxes, laneOf, made, roomOf);
    const fresh = made.filter(w => runs.has(w.id) && !w.angled);
    for (const w of made) {
      const run = runs.get(w.id);
      if (!run) continue;
      Object.assign(w, { angled: true, turn: run.turn });
      if (run.pa && run.pb) Object.assign(w, { pa: run.pa, pb: run.pb });
    }
    if (!fresh.length || again === AGAIN) break;
    laid = layOut();
  }
  const sections = laid.lanes.map(lane => {
    const name = people[lane.lane]?.name ?? '';
    return l.card('section', {
      name,
      x: lane.x + GLASS_PAD.side,
      y: lane.y + GLASS_PAD.top,
      w: lane.w,
      h: lane.h,
      color: LANE_COLOURS[lane.lane % LANE_COLOURS.length] ?? 'white',
    });
  });
  for (const section of sections) behind(l, section, [...steps.values()]);
  return [...sections, ...steps.values()];
}

/** The board as a file stores it: no view, chat or vault access, and no order keys, which the first save sets. */
export function stored(l: Lay, id: string, name: string, color: string): StoredBoard {
  return { id, v: BOARD_FORMAT, name, color, cards: l.cards, wires: l.wires, tray: [] };
}
