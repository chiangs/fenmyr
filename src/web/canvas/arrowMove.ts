// The arrow keys move the selected cards one grid step, and ten with Shift, as a drag does: what rides with them goes
// too, a locked card stays, a card in a collection stays in it, and with snap on the group lands on the grid keeping its
// shape. A run of presses is one undo step, since each save waits 350 ms before it records one. The keys are the board's
// only while the focus is on the board or a card, so a list, a slider or a menu keeps them.
import { cropping } from '../cards/crop.ts';
import { $, cardsEl } from '../core/dom.ts';
import { remember, save, snapT } from '../core/history.ts';
import { session } from '../core/state.ts';
import { docCard } from '../docs/editor.ts';
import { homeAt } from '../library/home.ts';
import { snapTo } from '../settings/licenses.ts';
import { settings } from '../settings/settings.ts';
import { drawOn } from '../tools/draw.ts';
import { penT } from '../tools/pen.ts';
import { vec } from '../tools/penEdit.ts';
import { onBoard } from '../ui/cover.ts';
import { cardEl } from '../ui/dom.ts';
import { moving } from './press.ts';
import { renderWires } from './wires.ts';

const WAYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
// presses closer together than this are one run, and one undo step
const RUN_MS = 350;
let last = 0;

const busy = () =>
  !!(session.editing || homeAt || docCard || cropping || penT || drawOn || vec) ||
  ['settings', 'capture'].some(id => $(id).classList.contains('on'));

function nudge(dx: number, dy: number) {
  const now = performance.now();
  if (now - last > RUN_MS) {
    // lock in a change still waiting for its step, so this run's step is its own
    clearTimeout(snapT);
    remember();
  }
  last = now;
  // a card in a collection is put back in its place by the collection's layout when this saves
  const cs = moving().map(m => m.c);
  const lead = cs[0];
  if (!lead) return;
  const sx = settings.snap ? snapTo(lead.x + dx) - (lead.x + dx) : 0,
    sy = settings.snap ? snapTo(lead.y + dy) - (lead.y + dy) : 0;
  for (const c of cs) {
    c.x += dx + sx;
    c.y += dy + sy;
    const el = cardEl(c.id);
    if (!el) continue;
    el.style.left = `${c.x}px`;
    el.style.top = `${c.y}px`;
  }
  renderWires();
  save();
}

export function initArrowMove() {
  onBoard('keydown', e => {
    const way = WAYS[e.key];
    // not e.defaultPrevented: panels/tray.ts prevents every arrow so the page never scrolls, and busy() names the modes
    // that have the keys
    if (!way || e.ctrlKey || e.metaKey || e.altKey) return;
    const at = document.activeElement;
    if ((at !== document.body && at?.parentElement !== cardsEl) || !session.sel.size || busy()) return;
    e.preventDefault();
    const step = settings.gridSize * (e.shiftKey ? 10 : 1);
    nudge(way[0] * step, way[1] * step);
  });
}
