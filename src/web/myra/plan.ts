import { hasName, hasPart, hasTitle, isTagged, mainKeyOf, setMainWords } from '../../shared/cardTypes.ts';
import type { BoardLists } from '../../shared/changes.ts';
import type { Card, CardOf, Wire } from '../../shared/model.ts';
import { cardsIn, type MyraReply } from '../../shared/myraReply.ts';
import { removeCards } from '../../shared/removeCards.ts';
import { setArrow } from '../../shared/wireArrow.ts';
import { applyKind } from '../../shared/wireKind.ts';
import { setLabel } from '../../shared/wireLabel.ts';
import { boxOf, nearestEmptySpot } from '../canvas/emptySpot.ts';
import { pullFromTray } from '../canvas/tray.ts';
import { arrange, COLLECTION_COLOURS } from '../cards/collection.ts';
import { kanbanFields, placeInColumn } from '../cards/kanban.ts';
import { COLOR_NAMES, uid } from '../core/base.ts';
import { keepMyraBody } from '../edit/noteBody.ts';
import { dueDate, hasDue } from '../features/due.ts';
import { cleanTags, existingTag } from '../features/tags.ts';
import { card } from '../model/boards.ts';
import { FS } from '../selbar/textSize.ts';
import { snapTo } from '../settings/licenses.ts';
import { buildScreen } from '../wireframe/screen.ts';
import { type HeldReply, MYRA_ADDS } from './applyTypes.ts';
import { drawCharts } from './chart.ts';
import { roomForQuestions } from './questionRoom.ts';

type Point = { x: number; y: number };
type Collection = CardOf<'collection'>;
type Box = Point & { w: number; h: number };
// read from the screen before the board changes: the middle of the view and of its open part, the card being typed
// in, whether the board is a process, where the middle of the view will be once cards placed in a box are shown, and how
// wide the words on a wire are drawn
export type ViewAt = {
  center: Point;
  open: Point;
  editing: string | null;
  process: boolean;
  centreShowing: (made: Card[], box: Box) => Point;
  measure: (words: string) => number;
};
type Edit = NonNullable<MyraReply['edit']>[number];

// the ids a reply names to move or edit, so a shift it asked for counts as a move rather than a re-layout; the cards of a
// chart are named too, since the chart moves them (a key that is no card's id names nothing)
export const namedIn = (r: MyraReply) =>
  new Set([...(r.move ?? []).map(o => o.id), ...(r.edit ?? []).map(o => o.id), ...(r.charts ?? []).flatMap(cardsIn)]);

// The board part of a reply, in the order its steps have always run. It changes only `b`: no drawing, no saving and
// no waiting, so it plans on a copy for a preview as well as on the open board. Ids it can’t find are skipped, and so
// is the card being typed in: `skipped`. `touched`: every card the reply made, moved or edited, in the order it did
// so, whether or not that changed the card.
export function planBoard(b: BoardLists, held: HeldReply, view: ViewAt): { skipped: string[]; touched: string[] } {
  const r = held.reply,
    was = new Set(b.cards.map(c => c.id)),
    wasWires = new Set(b.wires.map(w => w.id)),
    skipped = new Set<string>(),
    touched = new Set<string>(),
    add = (...cs: Card[]) => {
      b.cards.push(...cs);
      for (const c of cs) touched.add(c.id);
    },
    byId = (id: string) => b.cards.find(c => c.id === id),
    collections = () => b.cards.filter((c): c is Collection => c.type === 'collection'),
    parentOf = (id: string) => collections().find(s => s.kids.includes(id)),
    arrangeAll = () => {
      for (const s of collections()) arrange(s, b.cards);
    },
    typedIn = (id: string) => {
      if (id === view.editing) skipped.add(id);
      return id === view.editing;
    };
  // her template's cards go in the empty space nearest the middle of the view, which then moves to them if it must
  let center = view.center;
  if (held.template?.mode === 'add') {
    const made = structuredClone(held.template.cards),
      others = [...b.cards];
    add(...made);
    b.wires.push(...structuredClone(held.template.wires));
    arrangeAll();
    const { x: x0, y: y0, w, h } = boxOf(made),
      spot = nearestEmptySpot({ w, h }, view.open, others);
    for (const c of made) {
      c.x += spot.x - x0;
      c.y += spot.y - y0;
    }
    arrangeAll();
    center = view.centreShowing(made, { x: spot.x, y: spot.y, w, h });
  }
  // where a card she didn't place goes: the next spot in a grid around the middle of the view
  let i = 0;
  const place = (o: { x?: number | undefined; y?: number | undefined; type?: string | undefined }): Point => {
    if (o.x != null && o.y != null) return { x: o.x, y: o.y };
    const wide = o.type === 'font',
      at = {
        x: center.x - 300 + (i % 3) * (wide ? 330 : 250),
        y: center.y - 100 + Math.floor(i / 3) * (wide ? 240 : 170),
      };
    i++;
    return at;
  };
  // collections Myra makes, and cards she files into them (by collection id, or by the name of one she just made)
  const made: Record<string, Card> = {};
  for (const o of r.collections ?? []) {
    const s = card('collection', {
      ...place(o),
      name: o.name || '',
      color: o.color && COLLECTION_COLOURS[o.color] ? o.color : 'pink',
      kids: [],
      r: 0,
      ...kanbanFields(o),
    });
    add(s);
    made[(o.name || '').toLowerCase()] = s;
  }
  const leaveCollection = (c: Card) => {
    const from = parentOf(c.id);
    if (from) from.kids = from.kids.filter(x => x !== c.id);
  };
  const collectionFor = (k: string) =>
    byId(k)?.type === 'collection'
      ? byId(k)
      : made[k.toLowerCase()] || collections().find(s => s.name?.toLowerCase() === k.toLowerCase());
  const file = (c: Card, k: string, column?: string | number) => {
    const s = collectionFor(k);
    if (s?.type !== 'collection' || c.id === s.id) return;
    leaveCollection(c);
    s.kids.push(c.id);
    placeInColumn(s, c.id, column);
  };
  // The ends of a wire: a card already on the board by its id, which always wins so a key can't take over a card, or else
  // the card made in this reply under that key, the first one to use it.
  const keys = new Map<string, string>();
  const endOf = (end: string) => byId(end)?.id ?? keys.get(end);
  for (const o of r.add ?? []) {
    const type = MYRA_ADDS.find(t => t === o.type) ?? 'note',
      items = o.items?.map(t => (typeof t === 'string' ? { t, done: false } : { t: t.t, done: t.done === true })),
      room =
        held.ctx.sees.questions && type === 'checklist'
          ? roomForQuestions(o, items?.map(i => i.t) ?? [], view.open, b.cards)
          : place(o);
    const c = card(type, {
      font: o.type === 'font' ? o.font || o.text : o.font ? String(o.font) : undefined,
      body: o.type === 'doc' ? o.body || '' : undefined,
      ...room,
      ...(hasPart(type, 'title') ? { title: o.title } : {}),
      color: o.color && COLOR_NAMES.includes(o.color) ? o.color : 'white',
      hex: o.hex,
      items,
      label: o.label ?? undefined,
      // what she adds when asked what to ask about a process's time is questions, never steps
      ...(held.ctx.sees.questions ? { asks: true as const } : {}),
    });
    if (hasName(c) && o.name != null) c.name = o.name;
    const words = mainKeyOf(type);
    if (words && words !== 'body') setMainWords(c, o[words] || '');
    if (c.type === 'note' && o.body) keepMyraBody(c, o.body);
    if (isTagged(c.type) && cleanTags(o.tags).length) c.tags = cleanTags(o.tags).map(existingTag);
    if (hasDue(c) && o.due && dueDate(o.due)) c.due = o.due;
    add(c);
    if (o.key && !keys.has(o.key)) keys.set(o.key, c.id);
    if (o.in) file(c, o.in, o.column);
  }
  for (const o of r.titles ?? []) add(card('bigTitle', { ...place(o), text: o.text }));
  for (const o of r.place ?? []) {
    const c = b.tray.find(x => x.id === o.id);
    if (c) for (const m of pullFromTray(b, c, place(o))) touched.add(m.id);
  }
  // every card she added so far has been laid out by now, so screens and pictures go beside where they really are
  arrangeAll();
  for (const o of r.move ?? []) {
    const c = byId(o.id);
    if (!c || o.x == null || typedIn(c.id)) continue;
    c.x = o.x;
    c.y = o.y ?? c.y;
    if (o.color && COLOR_NAMES.includes(o.color)) c.color = o.color;
    touched.add(c.id);
  }
  for (const o of r.edit ?? []) {
    const c = byId(o.id) || b.tray.find(x => x.id === o.id);
    if (!c || typedIn(c.id)) continue;
    edit(c, o);
    if (o.in !== undefined) {
      if (o.in) file(c, o.in);
      else leaveCollection(c);
    }
    touched.add(c.id);
  }
  const gone = new Set((r.remove ?? []).filter(id => !typedIn(id)));
  if (gone.size) {
    removeCards(b, gone, { respectLock: false });
    tidyTies(b);
  }
  for (const o of r.wires ?? []) {
    const wire = b.wires.find(w => w.a === o.a && w.b === o.b) ?? b.wires.find(w => w.a === o.b && w.b === o.a);
    if (wire && o.label !== undefined) setLabel(wire, o.label);
  }
  // One wire each, the one from a to z or else the one the other way, as a wire's words are found, since two cards may be
  // joined each way. Before the wires she draws, so one reply can take a wire off and draw its replacement.
  for (const [a, z] of r.disconnect ?? []) {
    const gone = b.wires.find(w => w.a === a && w.b === z) ?? b.wires.find(w => w.a === z && w.b === a);
    b.wires = b.wires.filter(w => w !== gone);
  }
  for (const p of r.connect ?? []) {
    const [from, to] = Array.isArray(p) ? p : [p.a, p.b],
      a = endOf(from),
      z = endOf(to);
    // a wire from a card to itself joins nothing
    if (a === undefined || z === undefined || a === z) continue;
    const wire: Wire = { id: uid(), a, b: z };
    if (!Array.isArray(p) && p.arrow) setArrow(wire, p.arrow);
    if (!Array.isArray(p) && p.label) setLabel(wire, p.label);
    if (!Array.isArray(p) && p.dash) wire.dash = true;
    if (!Array.isArray(p) && p.angled) wire.angled = true;
    // the bar's rule, after her own words: hierarchy angles the wire, flow gives it an arrowhead at b only if it has none
    if (!Array.isArray(p) && p.kind) applyKind(wire, p.kind);
    b.wires.push(wire);
  }
  // her charts come last of what changes cards and wires, once the wires among their cards are drawn
  drawCharts(r.charts ?? [], {
    b,
    endOf,
    was,
    wasWires,
    free: c => !typedIn(c.id) && !c.onFrame && !parentOf(c.id),
    open: view.open,
    process: view.process,
    measure: view.measure,
    touch: id => touched.add(id),
  });
  // wireframes: real screens built from the pieces, left to right, with arrows for the flow
  if (r.screens?.length) {
    let sx = b.cards.length ? Math.max(...b.cards.map(c => c.x + c.w)) + 160 : center.x - 200,
      prev: Card | null = null;
    const sy = b.cards.length ? Math.min(...b.cards.map(c => c.y)) : center.y - 400;
    for (const sp of r.screens) {
      const { f, made } = buildScreen(sp, sx, sy);
      add(...made);
      const noFlow = typeof sp === 'object' && sp !== null && 'flow' in sp && sp.flow === false;
      if (prev && !noFlow) b.wires.push({ id: uid(), a: prev.id, b: f.id, arrow: true });
      prev = f;
      sx += f.w + 140;
    }
  }
  // pictures (Mobbin screens, Higgsfield images), laid out in a row of tilted cards
  if (held.pictures.length) {
    const base = {
      x: Math.max(...b.cards.map(c => c.x + c.w), center.x - 300) + 80,
      y: Math.min(...b.cards.map(c => c.y), center.y),
    };
    held.pictures.forEach((p, k) => {
      add(
        card('image', {
          src: p.src,
          w: p.w,
          h: p.h,
          x: p.x ?? base.x + (k % 4) * 270,
          y: p.y ?? base.y + Math.floor(k / 4) * 560,
          label: p.caption,
        }),
      );
    });
  }
  held.notes.forEach((n, k) => {
    const c = card('vaultNote', {
      vault: n.vaultId,
      path: n.rel,
      title: n.title,
      tags: n.tags,
      props: n.props,
      excerpt: n.excerpt,
      color: 'lilac',
    });
    c.x = snapTo(center.x - 460 + (k % 3) * (c.w + 20));
    c.y = snapTo(center.y + 140 + Math.floor(k / 3) * (c.h + 20));
    add(c);
  });
  return { skipped: [...skipped], touched: [...touched] };
}

function edit(c: Card, o: Edit) {
  // a vault note's title is its file's, which she can't rename from here
  if (o.title != null && hasTitle(c) && c.type !== 'vaultNote') c.title = o.title;
  // she names a card's own words as they are stored: `text`, `sample` or `transcript`, and a note's and a doc's `body` below
  const words = mainKeyOf(c.type);
  if (words && words !== 'body' && o[words] != null) setMainWords(c, o[words]);
  if (o.body != null && c.type === 'note') keepMyraBody(c, o.body);
  if (o.description != null && (c.type === 'link' || c.type === 'spotify')) c.description = o.description;
  if (o.body != null && c.type === 'doc') {
    c.body = o.body;
    c.doc = undefined;
  }
  if (o.items && c.type === 'checklist') {
    const before = c.items,
      unused = new Set(before);
    c.items = o.items.map((t, k) => {
      const words = typeof t === 'string' ? t : t.t,
        // an item she kept is still that item, with its id and its place (orderOnBoard.ts)
        was = [before?.[k], ...unused].find(i => i && unused.has(i) && i.t === words);
      if (was) unused.delete(was);
      return {
        ...(was?.id ? { id: was.id } : {}),
        ...(was?.ord ? { ord: was.ord } : {}),
        t: words,
        done: (typeof t === 'object' && t.done) || (before?.[k]?.t === t && before[k].done) || false,
      };
    });
  }
  if (o.color && COLOR_NAMES.includes(o.color)) c.color = o.color;
  if (o.label !== undefined) {
    if (o.label) c.label = o.label;
    else delete c.label;
  }
  if (Array.isArray(o.tags) && isTagged(c.type)) {
    c.tags = cleanTags(o.tags).map(existingTag);
    if (!c.tags.length) delete c.tags;
  }
  if (o.due !== undefined && hasDue(c)) {
    if (o.due && dueDate(o.due)) c.due = o.due;
    else delete c.due;
  }
  if (o.hex && /^#[0-9a-f]{6}$/i.test(o.hex)) c.hex = o.hex.toLowerCase();
  if (o.name != null && hasName(c)) c.name = o.name;
  if (o.bold !== undefined) c.bold = o.bold;
  if (o.italic !== undefined) c.italic = o.italic;
  if (o.under !== undefined) c.under = o.under;
  if (o.strike !== undefined) c.strike = o.strike;
  if (o.size && FS[o.size]) {
    if (o.size === 'm') delete c.fs;
    else c.fs = o.size;
  }
}

// a tied card that lost its partners (she removed them) is just an ordinary item again
function tidyTies(b: BoardLists) {
  const n: Record<string, number> = {};
  for (const c of b.tray) if (c.tie) n[c.tie] = (n[c.tie] || 0) + 1;
  for (const c of b.tray) if (c.tie && (n[c.tie] ?? 0) < 2) delete c.tie;
  const ids = new Set(b.tray.map(c => c.id));
  b.trayWires = (b.trayWires || []).filter(l => ids.has(l.a) && ids.has(l.b));
  if (!b.trayWires.length) delete b.trayWires;
}
