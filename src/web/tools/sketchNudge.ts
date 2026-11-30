import { sketchesOf } from '../../shared/sketches.ts';
import { $, stage } from '../core/dom.ts';
import { boardRevision } from '../core/history.ts';
import { appState, byId, session } from '../core/state.ts';
import { closestTo } from '../ui/dom.ts';
import { nameSketch, SKETCH_PAD } from '../wireframe/sections.ts';

// ---------- the offer to name a sketch just drawn: once, quietly, and never while the pen is down ----------
// how long the pen can rest after a stroke before the offer comes without the pen being put away
const IDLE_MS = 4000;
// each sketch is offered once, even after a restart, so the ids are kept; this many of the newest
const KEPT = 500;
const KEY = 'fenmyr:sketchNudged';

// the strokes the chip names, and the board and revision they were offered on: any change to the board takes it down
type Shown = { strokes: string[]; board: string; revision: number };

let last: { id: string; board: string } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let shown: Shown | null = null;
let zoom = 0;
let offered: Set<string> | null = null;

function offeredIds() {
  if (offered) return offered;
  offered = new Set();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (Array.isArray(saved)) for (const id of saved) if (typeof id === 'string') offered.add(id);
  } catch {}
  return offered;
}

function markOffered(id: string) {
  const kept = [...offeredIds(), id].slice(-KEPT);
  offered = new Set(kept);
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {}
}

const away = () => stage.classList.contains('at-home');

function hide() {
  if (!shown) return;
  shown = null;
  $('sketchNudge').innerHTML = '';
}

function show(strokes: string[], box: { x: number; y: number; w: number; h: number }) {
  if (!session.board) return;
  shown = { strokes, board: session.board.id, revision: boardRevision() };
  const x = Math.round(box.x - SKETCH_PAD),
    y = Math.round(box.y - SKETCH_PAD),
    w = Math.round(box.w + SKETCH_PAD * 2),
    h = Math.round(box.h + SKETCH_PAD * 2);
  zoom = session.view.z;
  const layer = $('sketchNudge');
  layer.style.setProperty('--hz', String(1 / zoom));
  layer.innerHTML = `<div class="sn-box" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><div class="sn-chip"><button type="button" data-nudge="name">Name this sketch</button><button type="button" data-nudge="dismiss" class="sn-x" aria-label="Not now" title="Not now">×</button></div></div>`;
}

function offer() {
  clearTimeout(timer);
  const stroke = last;
  last = null;
  if (!stroke || !session.board || session.board.id !== stroke.board || away()) return;
  const sketch = sketchesOf(session.board.cards).find(s => s.strokes.includes(stroke.id));
  // a stroke that is gone has no sketch, and one inside a section or a screen already has its container
  if (!sketch || sketch.in || offeredIds().has(sketch.id)) return;
  markOffered(sketch.id);
  show(sketch.strokes, sketch.box);
}

/** A stroke was just drawn. The offer comes when the pen rests for a while or is put away, whichever is first. */
export function noteStroke(id: string) {
  if (!session.board) return;
  last = { id, board: session.board.id };
  clearTimeout(timer);
  timer = setTimeout(offer, IDLE_MS);
}

/** The pen is down again, to draw or to erase: the offer waits and any showing is withdrawn. */
export function strokeDown() {
  clearTimeout(timer);
  hide();
}

/** The Pen was put away. */
export const penPutAway = offer;

/** Every frame: takes the offer down when the board has changed or been left, and keeps the chip one size on screen. */
export function drawSketchNudge() {
  if (!shown) return;
  const moved = appState.drag && appState.drag.mode !== 'pan';
  if (!session.board || session.board.id !== shown.board || boardRevision() !== shown.revision || moved || away())
    return hide();
  const z = session.view.z;
  if (z === zoom) return;
  zoom = z;
  $('sketchNudge').style.setProperty('--hz', String(1 / z));
}

export function initSketchNudge() {
  const layer = $('sketchNudge');
  // a press on the chip is not a press on the board: it starts no marquee, and a double-click makes no note
  for (const t of ['pointerdown', 'dblclick']) layer.addEventListener(t, e => e.stopPropagation());
  layer.addEventListener('click', e => {
    const act = closestTo(e.target, '[data-nudge]')?.dataset.nudge;
    if (!shown || !act) return;
    const strokes = shown.strokes.flatMap(id => byId(id) ?? []);
    hide();
    if (act === 'name') nameSketch(strokes);
  });
  // before the keys' own handlers, so the Escape that puts the pen away and shows the offer doesn't also take it down
  addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape') hide();
    },
    true,
  );
}
