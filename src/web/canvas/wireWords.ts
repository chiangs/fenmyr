import type { Card, Wire } from '../../shared/model.ts';
import { cleanLabel, setLabel } from '../../shared/wireLabel.ts';
import { find } from '../core/base.ts';
import { wireLabels } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { byId, session, wireById } from '../core/state.ts';
import { freeLeg, type Leg, newTaken, type Taken, takeLeg, type Words } from './wireRoute.ts';
import { renderWires, wireGeom } from './wires.ts';

// How big words are as their box draws them, for placing them, worked out from their length and not measured: placing is
// done on every move of a drag, and asking the page for a width would make it lay the wires' boxes out for each. A character
// is a little more than the 7 px that the font takes on average, so words judged to be apart are apart. The box keeps
// 8 px each side and is 20 tall (`.wire-label` in web/style.css).
const GLYPH = 8;
const PILL_PADDING = 16;
const PILL_HEIGHT = 20;
const pillOf = (words: string): Words => ({ w: words.length * GLYPH + PILL_PADDING, h: PILL_HEIGHT });

type Spot = { x: number; y: number; len: number };
type Placed = Spot & { leg?: Leg };

// Where the words of each wire were put when they were last drawn, for Find to take the board to. An angled wire's words
// keep off those of the wires before it, so where they sit is known only from drawing them in order.
const spots = new Map<string, Placed>();

// The point of a curve halfway along (t = ½), so the words follow its bend, or the middle of the longest segment of an
// angled wire that the words in `taken` are not on, and how long the wire (or that segment) is, which is as wide as the
// words may be before they are cut short.
function placed(l: Wire, a: Card, b: Card, taken: Taken, words: Words): Placed {
  const { p0, c1, p2, pts } = wireGeom(l, a, b);
  if (pts) {
    const leg = freeLeg(pts, words, taken);
    return { x: leg?.x ?? pts[0]?.x ?? 0, y: leg?.y ?? pts[0]?.y ?? 0, len: leg?.len ?? 0, leg };
  }
  return {
    x: 0.25 * p0.x + 0.5 * c1.x + 0.25 * p2.x,
    y: 0.25 * p0.y + 0.5 * c1.y + 0.25 * p2.y,
    len: Math.hypot(p2.x - p0.x, p2.y - p0.y),
  };
}

/** Where the words of every wire that has any go, and are drawn by `drawWireWords`, in the order the wires are drawn: the
 *  words of an angled wire go on the longest segment that those of the wires before it are not on. */
export function placeWords() {
  spots.clear();
  const taken = newTaken();
  // the cards by id, made when the first wire with words needs them, as finding each by looking down the list is as slow
  // as the number of cards times the number of wires
  let cards: Map<string, Card> | undefined;
  for (const l of session.board.wires) {
    const words = cleanLabel(l.label);
    if (!words && typing?.id !== l.id) continue;
    cards ??= new Map(session.board.cards.map(k => [k.id, k]));
    const a = cards.get(l.a),
      b = cards.get(l.b);
    if (!a || !b) continue;
    const pill = pillOf(words),
      at = placed(l, a, b, taken, pill);
    // words being typed, with none yet, are a box to type in and keep nothing off a wire after them
    if (words && at.leg) takeLeg(taken, at.leg, pill);
    spots.set(l.id, at);
  }
}

/** Where a wire's words sit, as they were last drawn, so that Find brings into view the place the words are in. A wire not
 *  drawn yet has them where they would sit with no other words on the board. Null when a card it joins is gone. */
export function wordsAt(l: Wire): Spot | null {
  const drawn = spots.get(l.id),
    a = byId(l.a),
    b = byId(l.b);
  return drawn ?? (a && b ? placed(l, a, b, newTaken(), pillOf(cleanLabel(l.label))) : null);
}

let ruler: CanvasRenderingContext2D | null | undefined;

/** How wide words are as a wire draws them, without the room its box keeps round them: in the box's own font, read from a
 *  box of the page, so a font change in the style sheet is the one place it changes. The font is read the first time words
 *  are measured and kept by the function this returns, so each plan makes its own and reads it once, not for each wire. */
export function wordsMeter(): (words: string) => number {
  let measure: ((words: string) => number) | undefined;
  const read = () => {
    ruler ??= document.createElement('canvas').getContext('2d');
    const probe = document.createElement('div');
    probe.className = 'wire-label';
    wireLabels.append(probe);
    const css = getComputedStyle(probe),
      font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    probe.remove();
    const canvas = ruler;
    if (!canvas) return (words: string) => words.length * 9;
    canvas.font = font;
    return (words: string) => canvas.measureText(words).width;
  };
  return words => (measure ??= read())(words);
}

// The wire whose words are being typed, and what they were. They are typed in the box where they are drawn, and are kept
// when the edit ends or put back by Escape.
let typing: { id: string; was: string; input: HTMLInputElement } | null = null;

/** Whether the words of this wire are being typed, while its handles are kept off them. */
export const isTyping = (id: string) => typing?.id === id;

const boxOf = (id: string) =>
  [...wireLabels.children].find((e): e is HTMLElement => e instanceof HTMLElement && e.dataset.wire === id);

// A box has the words as its text, or while they are typed an input. The boxes are kept from one drawing to the next and
// only changed, so a press on one is still on it when it lets go, and the one being typed in keeps its focus.
export function drawWireWords() {
  if (typing && !wireById(typing.id)) typing = null;
  const had = new Map<string, HTMLElement>();
  for (const e of wireLabels.children) if (e instanceof HTMLElement) had.set(e.dataset.wire ?? '', e);
  placeWords();
  for (const l of session.board.wires) {
    const at = spots.get(l.id);
    if (!at) continue;
    const words = cleanLabel(l.label),
      editing = typing?.id === l.id;
    let box = had.get(l.id);
    had.delete(l.id);
    if (!box) {
      box = document.createElement('div');
      box.className = 'wire-label';
      box.dataset.wire = l.id;
      wireLabels.append(box);
    }
    box.style.left = `${at.x}px`;
    box.style.top = `${at.y}px`;
    box.style.setProperty('--wl-max', `${at.len}px`);
    box.classList.toggle('on', session.selWire === l.id);
    box.classList.toggle('editing', editing);
    // Find leaves the words of a wire it didn't match dim, as it does a card
    box.classList.toggle('dim', !!find.set && !find.set.has(l.id));
    if (!editing && box.textContent !== words) box.textContent = words;
  }
  for (const e of had.values()) e.remove();
}

/** Shows a wire's words whole while the pointer is on its line, as they show while it is on the words. */
export const warmWords = (id: string | undefined, on: boolean) => boxOf(id ?? '')?.classList.toggle('hot', on);

function finish(keep: boolean) {
  if (!typing) return;
  const { id, was, input } = typing,
    l = wireById(id);
  typing = null; // first, as drawing the words again takes the input out of the page, and that blurs it
  if (l && keep && input.value.trim() !== was) {
    remember();
    setLabel(l, input.value);
    save();
  }
  renderWires();
}

/** Types the words of a wire where they are drawn, which is the middle of the wire. Enter or a click away keeps what was
 *  typed, Escape puts back what was there, and words emptied are taken off. */
export function editWireWords(id: string) {
  const l = wireById(id);
  if (!l || !wordsAt(l) || typing?.id === id) return;
  finish(true);
  const input = document.createElement('input');
  input.className = 'wire-label-in';
  input.dataset.noClear = ''; // the words are short and Escape takes them back, so the × that other fields have is in the way
  input.value = cleanLabel(l.label);
  input.setAttribute('aria-label', 'Wire label');
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      finish(e.key === 'Enter');
    }
  });
  input.addEventListener('blur', () => finish(true));
  typing = { id, was: cleanLabel(l.label), input };
  renderWires();
  boxOf(id)?.replaceChildren(input);
  input.focus();
  input.select();
}
