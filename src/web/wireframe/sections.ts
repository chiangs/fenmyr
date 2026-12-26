import type { Card, CardOf } from '../../shared/model.ts';
import { sitsIn } from '../../shared/processSeed.ts';
import { heldIn } from '../../shared/sectionHolds.ts';
import { sketchesOf } from '../../shared/sketches.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { parentOf } from '../cards/collection.ts';
import { cardsEl } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { byId, session } from '../core/state.ts';
import { startEdit } from '../edit/editing.ts';
import { card } from '../model/boards.ts';
import { selCards } from '../selbar/selected.ts';
import { cardEl, oneIn } from '../ui/dom.ts';
import { GLASS_PAD } from './sectionPad.ts';

// ---------- glass sections: a frosted bubble around a bunch of things. Anything whose middle sits inside it belongs to it,
// so dragging something in makes it join and dragging it out makes it leave, with nothing to keep in sync. A sketch's
// section is the same with a light look: a dashed outline close round its strokes ----------
export const SKETCH_PAD = 14;
const PADS = { glass: GLASS_PAD, sketch: { side: SKETCH_PAD, top: SKETCH_PAD } };

export const inSection = (s: Card) => heldIn(s, session.board.cards);

const boxAround = (cs: readonly Card[], look?: CardOf<'section'>['look']) => {
  const pad = PADS[look ?? 'glass'],
    x0 = Math.min(...cs.map(c => c.x)),
    y0 = Math.min(...cs.map(c => c.y)),
    x1 = Math.max(...cs.map(c => c.x + c.w)),
    y1 = Math.max(...cs.map(c => c.y + c.h));
  return {
    x: Math.round(x0 - pad.side),
    y: Math.round(y0 - pad.top),
    w: Math.round(x1 - x0 + pad.side * 2),
    h: Math.round(y1 - y0 + pad.top + pad.side),
  };
};

// Sections are all drawn behind the other cards, so how they stack among themselves is their order in `cards`. A new one
// goes just in front of the frontmost section that holds everything it is made round, so its name tab can be clicked,
// and behind every other section when nothing holds them. A section made round the same cards as the one they sit in is
// as big as it, so the test is on the cards and not on the new section.
function placeSection(s: Card, round: readonly Card[]) {
  const cards = session.board.cards,
    holder = holderOf(round),
    at = holder ? cards.indexOf(holder) + 1 : 0;
  cards.splice(at, 0, s);
  renderCard(s, true);
  const el = cardEl(s.id),
    holderEl = holder && cardEl(holder.id);
  if (el && holderEl) holderEl.after(el);
  else if (el) cardsEl.prepend(el);
}

const area = (c: { w: number; h: number }) => c.w * c.h;

// the frontmost section that every one of these cards sits in
const holderOf = (cs: readonly Card[]) =>
  session.board.cards.findLast(c => c.type === 'section' && !c.hidden && cs.every(k => sitsIn(c, k)));

// the smallest of these that holds every one of the cards by its middle, and the later one on a tie, as sketchesOf picks a
// stroke's container
const smallestHolding = (cs: readonly Card[], types: readonly Card['type'][]) =>
  session.board.cards.reduce<Card | undefined>(
    (best, c) =>
      types.includes(c.type) && !c.hidden && cs.every(k => sitsIn(c, k)) && (!best || area(c) <= area(best)) ? c : best,
    undefined,
  );

// the section itself, placed and drawn, with no undo step, no save and nothing opened for its name: for makeSection, and
// for naming several sketches in one change
function addSection(cs: Card[], look: CardOf<'section'>['look'] | undefined, name: string) {
  const s = card('section', {
    ...boxAround(cs, look),
    r: 0,
    name,
    color: 'white',
    ...(look ? { look } : {}),
  });
  placeSection(s, cs);
  return s;
}

/** Puts down a section the Collection tool placed, empty or round what lies under it, and opens its name. */
export function dropSection(s: Card) {
  placeSection(s, [s]);
  save();
  selectOnly([s.id]);
  setTimeout(() => renameSection(s), 60);
}

export function makeSection(cs: Card[], look?: CardOf<'section'>['look']) {
  cs = cs.filter(c => !parentOf(c.id));
  if (!cs.length || !session.board) return;
  // one as big as the section these already sit in would lie right over it and hide its name tab, so that section's
  // name is opened instead, as naming strokes that would only repeat a sketch does
  const holder = holderOf(cs);
  if (holder && area(boxAround(cs, look)) >= area(holder)) return renameSection(holder);
  remember();
  const s = addSection(cs, look, look ? '' : 'Section');
  save();
  setTimeout(() => renameSection(s), 60);
}

// The sketch's section that a name for these strokes would only repeat, if there is one: they all sit in it, and a box
// round them either holds every stroke the section has itself or reaches all four of its edges. Anything less is a part.
function repeated(strokes: Card[]) {
  const sec = strokes.length ? smallestHolding(strokes, ['section', 'screen']) : undefined;
  if (sec?.type !== 'section' || sec.look !== 'sketch') return undefined;
  // a part has to come out smaller than its sketch: strokes that reach all four edges of it make a box as big, and then
  // nothing could tell which of the two holds the other
  const box = { ...boxAround(strokes, 'sketch'), id: '', type: 'section' as const },
    own = sketchesOf(session.board.cards).find(s => s.in?.id === sec.id)?.strokes ?? [],
    holdsOwn = own.every(id => {
      const k = byId(id);
      return !k || sitsIn(box, k);
    });
  return holdsOwn || area(box) >= area(sec) ? sec : undefined;
}

/** Names these pen strokes as one sketch: a light section close round them, opened for its name. When they all sit in a
 * sketch's section, a part of it or its own, that section's name is opened instead if the new one would only repeat it.
 * Anything less makes a sketch inside it, in front of it. With `name`, nothing is opened for typing: the section is named
 * as given, and nothing is remembered or saved, so whoever names several sketches takes one undo step and saves once. */
export function nameSketch(strokes: Card[], name?: string) {
  const sec = repeated(strokes);
  if (name === undefined) {
    if (sec) renameSection(sec);
    else makeSection(strokes, 'sketch');
    return;
  }
  if (sec) {
    sec.name = name;
    renderCard(sec);
    return;
  }
  const loose = strokes.filter(c => !parentOf(c.id));
  if (loose.length) addSection(loose, 'sketch', name);
}

/** True when there is at least one card and every one is a pen stroke: the selection that is named as a sketch. */
export const allStrokes = (cs: readonly Card[]) => cs.length > 0 && cs.every(c => c.type === 'drawing');

/** The one rule behind ⌥⌘G, the right-click menu and the selection bar: strokes only are named as a sketch, anything
 * else gets a glass section. */
export function wrapSelection(cs = selCards()) {
  if (allStrokes(cs)) nameSketch(cs);
  else makeSection(cs);
}

// rename: the name tab becomes editable with the old name selected, ready to type over
export function renameSection(sec: Card) {
  startEdit(sec.id);
  const t = oneIn(cardsEl, `[data-id="${sec.id}"] .sec-name .text`),
    sel = getSelection();
  if (t && sel) {
    t.focus();
    const r = document.createRange();
    r.selectNodeContents(t);
    sel.removeAllRanges();
    sel.addRange(r);
  }
}
