import type { Card } from '../../shared/model.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { parentOf } from '../cards/collection.ts';
import { colorName } from '../cards/colorNames.ts';
import { collectionAt, dropInto } from '../cards/kanban.ts';
import { shapeSVG } from '../cards/shapes.ts';
import { clamp } from '../core/base.ts';
import { $, stage } from '../core/dom.ts';
import { save } from '../core/history.ts';
import { session, stillOn } from '../core/state.ts';
import { startEdit } from '../edit/editing.ts';
import { refreshBoards } from '../library/rowMenu.ts';
import { coolMic } from '../media/audio.ts';
import { readyToRecord } from '../media/devices.ts';
import { camOn } from '../media/video.ts';
import { card, newBoard } from '../model/boards.ts';
import { hammerFor } from '../myra/held.ts';
import { tip } from '../myra/say.ts';
import { newNoteColor, snapTo } from '../settings/licenses.ts';
import { openColor } from '../ui/colorPicker.ts';
import { closePickers } from '../ui/pickers.ts';
import { closePicker, toggleSwap } from '../wireframe/piecePick.ts';
import { PIECES } from '../wireframe/pieces.ts';
import { placePiece } from '../wireframe/placePiece.ts';
import { dropSection } from '../wireframe/sections.ts';
import { fileIntoScreen } from '../wireframe/tilt.ts';
import { DEVICES, type Device, WF } from '../wireframe/wireframes.ts';
import { addCard } from './penEdit.ts';
import type { Stamp } from './stamps.ts';
import { stampAt, stampHTML } from './stamps.ts';

type Point = { x: number; y: number };
// what the tool being placed carries: the shape, piece, icon, device or stamp you picked
type PlaceExtra = { shape?: string; piece?: string; name?: string; device?: Device; stamp?: Stamp };

const sameTool = (a: PlaceExtra, b: PlaceExtra) =>
  a.shape === b.shape && a.piece === b.piece && a.name === b.name && a.device === b.device && a.stamp === b.stamp;

// a placed section's size, which its ghost shows too: room for a few notes, small enough to drop inside another
const SECTION: [number, number] = [360, 240];

// the card a tool makes, before it lands
export function newCard(type: string, more: PlaceExtra): Card | null {
  const dev = more.device && DEVICES[more.device];
  switch (type) {
    case 'icon':
      return card('icon', { icon: more.name || 'star', color: '#27272a', w: 28, h: 28, r: 0 });
    case 'frame':
      return card('screen', {
        name: more.device === 'Desktop' ? 'Desktop' : 'Screen',
        device: more.device || 'Custom',
        w: dev ? dev[0] : 393,
        h: dev ? dev[1] : 852,
        radius: dev ? dev[2] : 0,
        fill: '#ffffff',
        r: 0,
      });
    case 'text':
      return card('text', { text: '', size: 18, weight: 500, font: 'Figtree', color: '#27272a', r: 0 });
    case 'audio':
      return card('voiceMemo', { r: 0 });
    case 'doc':
      return card('doc', { title: '', body: '' });
    case 'canvas':
      return card('canvas', { title: '' });
    case 'link':
      return card('link', { url: '' });
    case 'shape':
      return card('shape', { shape: more.shape, fill: 'gray', text: '', r: 0 });
    case 'note':
      return card('note', { title: '', color: newNoteColor() });
    case 'todo':
      return card('checklist', { title: '', items: [{ t: 'first thing', done: false }] });
    case 'title':
      return card('bigTitle', { text: '' });
    case 'coll':
      return card('collection', { name: '', color: 'pink', kids: [], cols: 1 });
    case 'section':
      return card('section', { name: 'Section', color: 'white', r: 0, w: SECTION[0], h: SECTION[1] });
    case 'swatch':
      return card('colour', { hex: '#f6b45e', name: 'Pink' });
    case 'box':
    case 'video':
      return card(type);
    default:
      return null;
  }
}

// ---------- placing: pick a tool, the new thing rides on your cursor, click to drop it, then type ----------
export let placing: { type: string; extra: PlaceExtra } | null = null;
export let mouse: Point = { x: 0, y: 0 };

const PLACE: Record<string, [label: string, size: [number, number]]> = {
  note: ['Note', [220, 120]],
  todo: ['Checklist', [240, 170]],
  title: ['Big title', [300, 56]],
  coll: ['Collection', [288, 200]],
  section: ['Section', SECTION],
  swatch: ['Colour', [120, 150]],
  doc: ['Doc', [240, 52]],
  canvas: ['Canvas', [260, 180]],
  link: ['Paste a link', [260, 52]],
  shape: ['', [160, 160]],
  stamp: ['', [56, 56]],
  audio: ['Voice memo', [290, 150]],
  piece: ['', [300, 60]],
  icon: ['', [28, 28]],
  frame: ['Screen', [393, 852]],
  text: ['Text', [220, 26]],
  box: ['Drag to draw a box', [160, 100]],
  video: ['Video', [360, 246]],
};

export function startPlacing(type: string, extra: PlaceExtra = {}, quiet = false) {
  if (placing?.type === type && sameTool(placing.extra, extra)) return stopPlacing();
  stopPlacing();
  // a new screen goes on the board, where the Pieces picker of the last one would be in its way
  if (type === 'frame') closePicker();
  placing = { type, extra };
  hammerFor(type === 'frame');
  selectOnly([]);
  const g = $('ghost'),
    [label, [w, h]] = PLACE[type] ?? ['', [160, 100]],
    span = () => g.querySelector('span');
  g.className = `ghost on ${type}`;
  g.innerHTML = `<span>${label}</span>`;
  g.style.width = `${w}px`;
  g.style.height = `${extra.shape === 'line' ? 24 : h}px`;
  if (type === 'shape') g.innerHTML = shapeSVG(card('shape', { shape: extra.shape }));
  const P = type === 'piece' ? PIECES[extra.piece ?? ''] : undefined;
  if (P) {
    const items = P.make(P.w || 360, {}),
      W = Math.max(...items.map(i => i.x + i.w)),
      H = Math.max(...items.map(i => i.y + i.h));
    g.style.width = `${W}px`;
    g.style.height = `${H}px`;
    const s = span();
    if (s) s.textContent = extra.piece ?? '';
  }
  if (type === 'icon') {
    g.innerHTML = Icon(extra.name ?? 'star', { cls: 'ci', size: 28 });
    g.style.width = g.style.height = '28px';
  }
  const device = type === 'frame' && extra.device ? DEVICES[extra.device] : undefined;
  if (device) {
    g.style.width = `${device[0]}px`;
    g.style.height = `${device[1]}px`;
    const s = span();
    if (s) s.textContent = extra.device ?? '';
  }
  if (type === 'stamp' && extra.stamp) {
    g.innerHTML = stampHTML(extra.stamp);
    g.style.width = g.style.height = '56px';
  }
  moveGhost();
  stage.classList.add('placing');
  if (!quiet) {
    const h = $('placeHint');
    h.textContent = `${type === 'box' ? 'Drag on the board to draw it' : 'Click the board to place it'} · Esc to cancel`;
    h.hidden = false;
  }
  // a section is placed from the Collection tool, so that is the one lit
  const tool = type === 'section' ? 'coll' : type;
  $('tools').querySelector(`[data-add="${tool}"]`)?.classList.add('on');
}

export function stopPlacing() {
  if (placing?.type === 'audio') setTimeout(coolMic, 15000);
  closePickers();
  placing = null;
  hammerFor(false);
  $('ghost').className = 'ghost';
  $('placeHint').hidden = true;
  document.body.classList.remove('dz-dragging');
  stage.classList.remove('placing');
  for (const b of $('tools').querySelectorAll('.on')) b.classList.remove('on');
}

function moveGhost() {
  if (!placing) return;
  const g = $('ghost'),
    o = placing.type === 'stamp' ? 28 * session.view.z : 14;
  g.style.left = `${mouse.x - o}px`;
  g.style.top = `${mouse.y - o}px`;
  g.style.transform = `scale(${session.view.z})`;
}

/** A finger has no ghost to aim with: the card goes centred on the tap, and kept on screen. */
export function centreOnTap(c: Card, w: Point) {
  const r = stage.getBoundingClientRect(),
    z = session.view.z,
    wl = (r.left + 12 - session.view.x) / z,
    wr = (r.right - 12 - session.view.x) / z,
    wt = (r.top + 70 - session.view.y) / z,
    wb = (r.bottom - 100 - session.view.y) / z;
  c.x = snapTo(clamp(w.x - c.w / 2, wl, Math.max(wl, wr - c.w)));
  c.y = snapTo(clamp(w.y - c.h / 2, wt, Math.max(wt, wb - c.h)));
}

export function placeAt(w: Point) {
  if (!placing) return;
  if (placing.type === 'stamp') {
    if (placing.extra.stamp) stampAt(w, placing.extra.stamp);
    return;
  }
  if (placing.type === 'piece') {
    const n = placing.extra.piece;
    stopPlacing();
    placePiece(n, w);
    return;
  }
  const type = placing.type,
    more = placing.extra;
  stopPlacing();
  const c = newCard(type, more);
  if (!c) return;
  c.x = snapTo(w.x - 14 / session.view.z);
  c.y = snapTo(w.y - 14 / session.view.z);
  if (c.type === 'collection') c.r = 0;
  if (c.type === 'link') c.h = 52;
  if (c.type === 'shape' && more.shape === 'line') {
    c.w = 200;
    c.h = 24;
  }
  if (window.__phone?.on) centreOnTap(c, w);
  if (c.type === 'colour') {
    c.name = colorName(c.hex);
    c.autoName = true;
  }
  if (c.type === 'canvas') {
    const child = newBoard('Untitled canvas');
    child.parent = session.board.id;
    child.folder = session.board.folder || null;
    c.board = child.id;
    Fenmyr.save(child).then(refreshBoards);
  }
  // a section goes among the sections, in front of one that holds it, and opens its name; what lies under it is in it
  if (c.type === 'section') return dropSection(c);
  addCard(c);
  selectOnly([c.id]);
  if (type === 'note' && session.board.cards.filter(x => x.type === 'note' && !parentOf(x.id)).length === 6)
    tip("That's a lot of loose notes! Want me to sort them into collections? Just ask ✦");
  const t = type !== 'coll' && collectionAt(w, new Set([c.id]));
  if (t) {
    dropInto(t, [c.id], w);
    save();
  }
  if (WF.includes(type)) fileIntoScreen([c]);
  // the Icon tool lands a star and asks for its glyph straight away
  if (c.type === 'icon' && !more.name) toggleSwap([c.id], true);
  if (['note', 'todo', 'title', 'doc', 'canvas', 'text'].includes(type)) startEdit(c.id); // ready to type right away, so the first letters never act as shortcuts
  if (type === 'coll') startEdit(c.id);
  if (c.type === 'colour') setTimeout(() => openColor(c), 60);
  if (c.type === 'voiceMemo') {
    c.ready = true;
    renderCard(c);
    selectOnly([c.id]);
    save();
    const boardId = session.board.id;
    void readyToRecord().then(() => {
      if (stillOn(boardId)) renderCard(c);
    });
  }
  if (c.type === 'video') {
    c.ready = true;
    renderCard(c);
    selectOnly([c.id]);
    save();
    void camOn(c);
  } // it waits for Start recording, so nothing records by surprise
}
export function initPlacing() {
  addEventListener(
    'pointermove',
    e => {
      mouse = { x: e.clientX, y: e.clientY };
      moveGhost();
    },
    true,
  );
}
