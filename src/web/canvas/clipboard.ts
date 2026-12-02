import { BOARD_FORMAT } from '../../shared/boardFormat.ts';
import { type Card, isRecord, type Wire } from '../../shared/model.ts';
import { readCopy } from '../../shared/readCopy.ts';
import { layoutAll } from '../cards/kanban.ts';
import { copyOf as plainCopy, uid } from '../core/base.ts';
import { stage } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { appState, byId, session } from '../core/state.ts';
import { homeAt } from '../library/home.ts';
import { removeSelected } from '../myra/helpers.ts';
import { chirp } from '../myra/say.ts';
import { centerWorld } from '../panels/zoomMenu.ts';
import { calledAs, clipboardHtmlOf, plainWordsOf } from '../richtext/render.ts';
import { selCards } from '../selbar/selected.ts';
import { closestTo, copiesText, isTyping } from '../ui/dom.ts';
import { onScreen } from '../wireframe/tilt.ts';
import { renderCard } from './render.ts';
import { selectOnly } from './selection.ts';
import { renderWires } from './wires.ts';

// ---------- copy, cut and paste cards: works across boards (the clip lives in Fenmyr, plus their words go to the system clipboard) ----------
const CLIP = 'fenmyr:clip';

export let lastClip: { cards: Card[]; wires: Wire[]; from: string; text: string } | null = null;
let pasteN = 0;

// the copy kept from an earlier session, read back like a board file; it carries the format its cards were written in
function readClip(raw: unknown) {
  if (!isRecord(raw)) return null;
  return {
    ...readCopy(raw),
    from: typeof raw.from === 'string' ? raw.from : '',
    text: typeof raw.text === 'string' ? raw.text : '',
  };
}

// the cards and everything they hold: a collection's cards, a frame's pieces, the rest of a group
function gather(from: Card[]) {
  const ids = new Set<string>();
  const take = (c: Card | undefined) => {
    if (!c || ids.has(c.id)) return;
    ids.add(c.id);
    if (c.type === 'collection')
      c.kids.forEach(k => {
        take(byId(k));
      });
    if (c.type === 'screen') onScreen(c).forEach(take);
    if (c.group) session.board.cards.filter(x => x.group === c.group).forEach(take);
  };
  from.forEach(take);
  return ids;
}

type Clip = { cards: Card[]; text: string };

const wordsOf = (c: Card) => plainWordsOf(c) || calledAs(c);
// Only a copy with a rich note in it carries HTML, so copying plain cards stays as it was.
const clipHtml = (cards: Card[]) =>
  cards.some(c => c.type === 'note' && c.rich)
    ? cards.map(c => clipboardHtmlOf(c.type === 'note' && c.rich ? c : { body: wordsOf(c) })).join('')
    : '';

function putClip(e: ClipboardEvent, r: Clip) {
  e.preventDefault();
  const html = clipHtml(r.cards);
  e.clipboardData?.setData('text/plain', r.text);
  if (html) e.clipboardData?.setData('text/html', html);
  e.clipboardData?.setData('text/x-fenmyr', '1');
}

// async, so a browser with no ClipboardItem turns down the write the way a denied one does, rather than throwing
export async function writeClip(r: Clip) {
  const html = clipHtml(r.cards),
    blob = (type: string, data: string) => new Blob([data], { type });
  if (!html) return navigator.clipboard?.writeText(r.text);
  return navigator.clipboard?.write([
    new ClipboardItem({ 'text/plain': blob('text/plain', r.text), 'text/html': blob('text/html', html) }),
  ]);
}

export function copyCards() {
  const ids = gather(selCards());
  if (!ids.size) return null;
  const cards = session.board.cards.filter(c => ids.has(c.id)).map(c => plainCopy(c));
  const wires = session.board.wires.filter(l => ids.has(l.a) && ids.has(l.b)).map(l => ({ ...l }));
  const text =
    cards.map(wordsOf).filter(Boolean).join('\n') || `${cards.length} Fenmyr card${cards.length > 1 ? 's' : ''}`;
  lastClip = { cards, wires, from: session.board.id, text };
  pasteN = 0;
  try {
    localStorage.setItem(CLIP, JSON.stringify({ ...lastClip, v: BOARD_FORMAT }));
  } catch (_e) {} // big pictures may not fit; the copy still works while the app is open
  return lastClip;
}

// a fresh copy of a card, pointing at the copies of whatever it holds (collection cards, frame contents, its group)
function copyOf(c: Card, map: Record<string, string>, gmap: Record<string, string>): Card {
  const n = { ...plainCopy(c), id: map[c.id] ?? uid() };
  if (n.type === 'collection') {
    n.kids = n.kids.map(k => map[k] ?? '').filter(Boolean);
    if (n.colOf)
      n.colOf = Object.fromEntries(
        Object.entries(n.colOf)
          .filter(([k]) => map[k])
          .map(([k, v]) => [map[k] ?? k, v]),
      );
  }
  if (n.onFrame) {
    const screen = map[n.onFrame];
    if (screen) n.onFrame = screen;
    else delete n.onFrame;
  }
  if (n.group) n.group = gmap[n.group] ??= uid();
  return n;
}

// Copies of these cards and all they hold, with new ids and the wires between them, for another board
export function freshCopies(from: Card[]) {
  const ids = gather(from),
    src = session.board.cards.filter(c => ids.has(c.id)),
    map: Record<string, string> = {},
    gmap: Record<string, string> = {};
  for (const c of src) map[c.id] = uid();
  return {
    cards: src.map(c => copyOf(c, map, gmap)),
    wires: session.board.wires
      .filter(l => ids.has(l.a) && ids.has(l.b))
      .map(l => ({ ...l, id: uid(), a: map[l.a] ?? l.a, b: map[l.b] ?? l.b })),
  };
}

// Option-drag (Alt on Windows): the originals stay put and a copy comes along with the cursor, like in Figma
export function cloneForDrag() {
  const d = appState.drag;
  if (d?.mode !== 'move') return;
  const src = d.start.map(s => s.c),
    map: Record<string, string> = {},
    gmap: Record<string, string> = {};
  src.forEach(c => {
    map[c.id] = uid();
  });
  const fresh = src.map(c => copyOf(c, map, gmap)),
    wires = session.board.wires.filter(l => map[l.a] && map[l.b]);
  session.board.cards.push(...fresh);
  fresh.forEach(c => {
    renderCard(c, true);
  });
  wires.forEach(l => {
    session.board.wires.push({ ...l, id: uid(), a: map[l.a] ?? l.a, b: map[l.b] ?? l.b });
  });
  layoutAll();
  renderWires();
  selectOnly([...session.sel].map(i => map[i] ?? '').filter(Boolean));
  d.start = fresh.map(c => ({ c, x: c.x, y: c.y }));
  d.cloned = true;
  stage.classList.add('cloning');
}

export function pasteCards() {
  const c0 = lastClip;
  if (!c0?.cards?.length || !session.board) return;
  remember();
  const map: Record<string, string> = {},
    gmap: Record<string, string> = {};
  c0.cards.forEach(c => {
    map[c.id] = uid();
  });
  const x0 = Math.min(...c0.cards.map(c => c.x)),
    y0 = Math.min(...c0.cards.map(c => c.y)),
    x1 = Math.max(...c0.cards.map(c => c.x + c.w)),
    y1 = Math.max(...c0.cards.map(c => c.y + c.h));
  let dx: number, dy: number;
  if (c0.from === session.board.id) {
    pasteN++;
    dx = dy = 30 * pasteN;
  } // same board: a little down and right of the original
  else {
    const ctr = centerWorld();
    dx = ctr.x - (x0 + x1) / 2;
    dy = ctr.y - (y0 + y1) / 2;
  } // another board: right in the middle of the view
  const fresh = c0.cards.map(c => {
    const n = copyOf(c, map, gmap);
    n.x += dx;
    n.y += dy;
    return n;
  });
  session.board.cards.push(...fresh);
  fresh.forEach(c => {
    renderCard(c, true);
  }); // all in first, so collections find the cards that belong in them
  (c0.wires || []).forEach(l => {
    session.board.wires.push({ ...l, id: uid(), a: map[l.a] ?? l.a, b: map[l.b] ?? l.b });
  });
  layoutAll();
  renderWires();
  save();
  const inside = new Set(fresh.flatMap(c => (c.type === 'collection' ? c.kids : [])));
  const freshIds = new Set(fresh.map(c => c.id));
  selectOnly(fresh.filter(c => !inside.has(c.id) && !(c.onFrame && freshIds.has(c.onFrame))).map(c => c.id)); // select the tops, not every card inside them
  if (c0.from !== session.board.id) chirp(`Pasted ${fresh.length} card${fresh.length > 1 ? 's' : ''} ✦`, 2200);
}
export function init22() {
  appState.pendingPaste = false;

  try {
    lastClip = readClip(JSON.parse(localStorage.getItem(CLIP) || 'null'));
  } catch {}

  // The board stops a press from moving the page's selection, so words picked elsewhere would stay selected and keep Copy
  // after the person goes back to the cards. Only a press on the board itself drops them: the panels over it, such as
  // the doc's toolbar, act on the words selected, and a card's text box is where they type.
  stage.addEventListener(
    'pointerdown',
    e => {
      const onBoard = e.target === stage || !!closestTo(e.target, '#grid, #world');
      if (onBoard && !isTyping(e.target)) getSelection()?.removeAllRanges();
    },
    { capture: true },
  );

  addEventListener('copy', e => {
    if (copiesText(e.target) || !session.sel.size || homeAt) return;
    const r = copyCards();
    if (r) putClip(e, r);
  });

  addEventListener('cut', e => {
    if (copiesText(e.target) || !session.sel.size || homeAt) return;
    const r = copyCards();
    if (!r) return;
    putClip(e, r);
    removeSelected('cut');
  });
}
