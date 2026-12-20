import { rankCards } from '../../shared/contextFit.ts';
import { isGuide } from '../../shared/guides.ts';
import { isIgnored } from '../../shared/ignoreTag.ts';
import type { Card, Wire } from '../../shared/model.ts';
import { sitsIn } from '../../shared/processSeed.ts';
import { withHeld } from '../../shared/sectionHolds.ts';
import { type Box, partsOf } from '../../shared/sketches.ts';
import { type Heads, kindOf, parentFirst } from '../../shared/wireKind.ts';
import { cleanLabel } from '../../shared/wireLabel.ts';
import { inBranchOrder } from '../../shared/wireOrder.ts';
import { idOf, type SendItem, type SketchItem, sendList } from './sketchSend.ts';

const round = Math.round;

// A screen's pieces mean little without where they sit, and a picture of the screen can't be taken when it isn't in
// view, so each screen sends its size and each piece its place and size inside it, in px.
function layout(c: Card, screens: ReadonlyMap<string, Card>) {
  if (c.type === 'screen') return { size: { w: round(c.w), h: round(c.h) } };
  const screen = c.onFrame ? screens.get(c.onFrame) : undefined;
  if (!screen) return {};
  return { at: { x: round(c.x - screen.x), y: round(c.y - screen.y), w: round(c.w), h: round(c.h) } };
}

/** The wireframe screens among `cards`, by id, which `brief` measures each piece's place from. */
export const screensOf = (cards: readonly Card[]) =>
  new Map(cards.filter(c => c.type === 'screen').map(c => [c.id, c]));

type WireTo = { to: string; arrow: Heads; kind?: 'flow' | 'hierarchy'; label?: string; optional?: boolean };

/** The wires between `items`, each under the id it starts from, which `brief` lists them on, in the order of where their
 *  cards sit (`inBranchOrder`), so a card's branches are read top to bottom and then left to right. A hierarchy wire
 *  starts from its parent whichever end it was drawn from (`parentFirst`). A wire to a card that is not among them is
 *  left out: the builder has nothing to read at its other end. A wire to a stroke goes to its sketch: the stroke's
 *  container when it is drawn in a section or on a screen that is sent (the smallest holding it, as `sketchesOf` says),
 *  which has the id a wire to the container itself uses, and the loose sketch's own id otherwise. A wire between two
 *  strokes of one sketch, or from one to the container it is in, joins a sketch to itself and is left out, and a wire
 *  drawn to a stroke is left out when one drawn to the container (or to another stroke of it) already says the same,
 *  since the builder would read the same branch twice. */
export function wiresOf(items: readonly SendItem[], wires: readonly Wire[]) {
  const sent = new Map<string, string>(),
    places = new Map<string, Card>(),
    drawnIn = new Set<string>(),
    from = new Map<string, WireTo[]>();
  for (const item of items) {
    if (item.type === 'sketch') {
      if (!item.sketch.in) for (const id of item.sketch.strokes) sent.set(id, item.sketch.id);
      // a wire's place is the card it ends on, so a stroke's is its own and not its sketch's
      for (const s of item.strokes) places.set(s.id, s);
      continue;
    }
    sent.set(idOf(item), idOf(item));
    places.set(idOf(item), item.type === 'sketched' ? item.container : item);
    if (item.type === 'sketched')
      for (const s of item.strokes) {
        sent.set(s.id, idOf(item));
        places.set(s.id, s);
        drawnIn.add(s.id);
      }
  }
  const placeOf = (id: string) => places.get(id),
    made: { a: string; wire: WireTo; says: string; onStroke: boolean }[] = [];
  for (const listed of inBranchOrder(
    wires.map(w => parentFirst(w, placeOf)),
    placeOf,
  )) {
    const { wire: l } = listed,
      a = sent.get(listed.a),
      b = sent.get(listed.b);
    if (a !== undefined && b !== undefined && a !== b) {
      const label = cleanLabel(l.label),
        kind = kindOf(l);
      // a dashed wire is an optional path: the builder is told that, never how the line is drawn, so an angled wire, which
      // is only drawn that way, says nothing
      const wire: WireTo = {
        to: b,
        arrow: listed.heads,
        ...(kind === 'plain' ? {} : { kind }),
        ...(label ? { label } : {}),
        ...(l.dash ? { optional: true } : {}),
      };
      made.push({
        a,
        wire,
        says: JSON.stringify([a, wire.to, wire.arrow, wire.kind, wire.label, wire.optional]),
        onStroke: drawnIn.has(listed.a) || drawnIn.has(listed.b),
      });
    }
  }
  // a wire drawn to the container wins over one drawn to a stroke in it, whichever comes first
  const said = new Set(made.filter(m => !m.onStroke).map(m => m.says));
  for (const m of made) {
    if (m.onStroke && said.has(m.says)) continue;
    if (m.onStroke) said.add(m.says);
    from.set(m.a, [...(from.get(m.a) ?? []), m.wire]);
  }
  return from;
}

// A picture is sent as its own file, named with its card's id, so the card list leaves out the picture itself, which
// sent again as text would fill the room the pictures need, and the address of its file here, which says nothing.
const carriedByPicture = (v: unknown) => typeof v === 'string' && /^(data|fenmyrmedia):/.test(v);

/** The section each of `cards` sits in, by card id: the smallest that holds it, and only a section that is itself among
 *  them, so the builder can read the lanes and phases a board draws with sections. */
function sectionsOf(cards: readonly Card[]) {
  const sections = cards.filter(c => c.type === 'section' && !c.hidden).toSorted((a, b) => a.w * a.h - b.w * b.h),
    held = new Map<string, string>();
  for (const c of cards) {
    const s = sections.find(s => sitsIn(s, c));
    if (s) held.set(c.id, s.id);
  }
  return held;
}

/** The place of each part of a drawn layout inside the section its entry says it is `in`, by card id, in px and
 *  rounded as a screen's pieces are. A section that is no part of a layout, or whose parent among the sent cards is
 *  another container than the one `partsOf` measures from (a screen between them), gets none, so `at` never says a place
 *  inside something `in` does not name. `held` is what `sectionsOf` gave. */
function placesOf(cards: readonly Card[], held: ReadonlyMap<string, string>) {
  const parts = partsOf(cards),
    places = new Map<string, Box>();
  for (const [id, parent] of held) {
    const part = parts.get(id);
    if (part?.at && part.parent?.id === parent)
      places.set(id, { x: round(part.at.x), y: round(part.at.y), w: round(part.at.w), h: round(part.at.h) });
  }
  return places;
}

const cardBrief = (
  c: Card,
  screens: ReadonlyMap<string, Card>,
  wires: ReadonlyMap<string, WireTo[]>,
  held: ReadonlyMap<string, string> = new Map(),
  places: ReadonlyMap<string, Box> = new Map(),
) => ({
  ...Object.fromEntries(
    Object.entries(c).filter(
      ([k, v]) =>
        !['x', 'y', 'w', 'h', 'r', 'rot', 'color'].includes(k) && v !== '' && v != null && !carriedByPicture(v),
    ),
  ),
  ...layout(c, screens),
  ...(held.has(c.id) ? { in: held.get(c.id) } : {}),
  ...(places.has(c.id) ? { at: places.get(c.id) } : {}),
  ...(wires.has(c.id) ? { wires: wires.get(c.id) } : {}),
});

// A sketch's strokes are a picture, so the entry says only how many, and where it is on a screen that isn't sent.
function sketchBrief(
  { sketch, strokes, name }: SketchItem,
  screens: ReadonlyMap<string, Card>,
  wires: ReadonlyMap<string, WireTo[]>,
) {
  const screen = sketch.in?.kind === 'screen' ? screens.get(sketch.in.id) : undefined,
    { x, y, w, h } = sketch.box,
    // a section's sketch shares its id with the section, whose wires are the section's own
    wired = sketch.in ? undefined : wires.get(sketch.id);
  return {
    id: sketch.id,
    type: 'sketch',
    ...(name ? { name } : {}),
    strokes: strokes.length,
    ...(screen ? { at: { x: round(x - screen.x), y: round(y - screen.y), w: round(w), h: round(h) } } : {}),
    ...(wired ? { wires: wired } : {}),
  };
}

// what the builder reads from the board: the selected cards, or all of them, without positions or styling, but for a
// wireframe's layout and the wires drawn from the card
export function brief(
  item: SendItem,
  screens: ReadonlyMap<string, Card>,
  wires: ReadonlyMap<string, WireTo[]>,
  held: ReadonlyMap<string, string> = new Map(),
  places: ReadonlyMap<string, Box> = new Map(),
) {
  if (item.type === 'sketch') return sketchBrief(item, screens, wires);
  if (item.type === 'sketched')
    return { ...cardBrief(item.container, screens, wires, held, places), sketched: item.strokes.length };
  return cardBrief(item, screens, wires, held, places);
}

// the cards a build is never sent, whatever their tags, so the tag is not what leaves them out. A rules or design doc
// with the tag is left out of the guides it makes (src/shared/guides.ts), which no count of cards here includes
const isApart = (board: { proto?: { spec?: string } }, c: Card) => isGuide(c) || c.id === board.proto?.spec || !!c.asks;

/** The cards a build is about. The board's own rules and design are not among them, since a build is given their words
 *  apart, and neither is a process's spec card: a snapshot of what an earlier build made, which says nothing the cards
 *  don't, and a second source that might disagree with them. Nor are the cards of questions Myra wrote about its time,
 *  which are to be asked of the people who do the steps and whose items are no steps. A note or a Doc tagged #ignore is
 *  left out too, even when it is selected, so a build, its pictures and the estimate under the chat all agree on what it
 *  is sent. A wire to or from one needs nothing more: its other end is not sent, so `wiresOf` drops it. */
export const aboutOf = (board: { cards: readonly Card[]; proto?: { spec?: string } }) =>
  board.cards.filter(c => !isApart(board, c) && !isIgnored(c));

/** What a build is sent of the board: the cards in `sel` and what each selected section holds, down through sections
 *  inside sections, so a selected layout or lane goes with its parts; or all of them when none of the board's is in
 *  that, and each one's brief as the page sends it. A prototype just made from some cards (`brought`) sends only those,
 *  even when it has none. `skipped` is how many notes and Docs tagged #ignore it left out, and `skippedDocs` how many of
 *  those were Docs: those among the cards it was asked about, or among the brought ones, and otherwise every one on the
 *  board, which is what a selection of only tagged cards is built from. */
export function buildBriefs(
  board: { cards: readonly Card[]; wires: readonly Wire[]; proto?: { spec?: string } },
  sel: ReadonlySet<string>,
  brought: boolean,
) {
  const asked = withHeld(board.cards, sel),
    about = aboutOf(board),
    picked = about.filter(c => asked.has(c.id)),
    ranked = rankCards(picked.length || brought ? picked : about, asked, board.wires),
    items = sendList(ranked, board.cards),
    screens = screensOf(board.cards),
    wires = wiresOf(items, board.wires),
    held = sectionsOf(items.flatMap(c => (c.type === 'sketch' ? [] : [c.type === 'sketched' ? c.container : c]))),
    places = placesOf(board.cards, held),
    tagged = board.cards.filter(c => isIgnored(c) && !isApart(board, c)),
    left = picked.length || brought ? tagged.filter(c => asked.has(c.id)) : tagged;
  return {
    skipped: left.length,
    skippedDocs: left.filter(c => c.type === 'doc').length,
    items,
    briefs: items.map(c => ({ id: idOf(c), text: JSON.stringify(brief(c, screens, wires, held, places)) })),
  };
}
