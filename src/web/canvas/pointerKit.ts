import type { Card } from '../../shared/model.ts';
import { $, cardsEl, stage } from '../core/dom.ts';
import { FS } from '../selbar/textSize.ts';
import { htmlIn } from '../ui/dom.ts';

// what a drag on the board draws while it runs, cleared when one is cancelled or left behind
export function clearStuckDrag() {
  htmlIn(cardsEl, '.card.dragging').forEach(el => {
    el.classList.remove('dragging');
    el.style.transform = '';
    el.style.willChange = '';
  });
  htmlIn(cardsEl, '.tilting, .drop-in, .drop-col').forEach(el => {
    el.classList.remove('tilting', 'drop-in', 'drop-col');
  });
  stage.classList.remove('dragging-cards', 'cloning', 'panning');
  $('marquee').style.display = 'none';
  $('guides').innerHTML = '';
  $('tray').classList.remove('drop');
  $('docview').classList.remove('drop');
  $('rotBadge').classList.remove('on');
}

export const overTray = (e: { clientX: number; clientY: number }) => {
  const r = $('tray').getBoundingClientRect();
  // all four edges: the panel can sit on either side, so one edge alone also matches the board beside it
  return (
    e.clientX > r.left &&
    e.clientX < r.right &&
    e.clientY > r.top &&
    e.clientY < r.bottom &&
    !$('tray').classList.contains('closed')
  );
};

// a text size from a scale: one of the named sizes when it lands on one, otherwise the number itself
export function setFs(c: Card, m0: number) {
  const m = +m0.toFixed(4),
    hit = Object.keys(FS).find(z => Math.abs((FS[z] ?? 0) - m) < 0.001);
  if (hit === 'm') delete c.fs;
  else c.fs = hit || m;
}

export const targetId = (e: Event) => (e.target instanceof Element ? e.target.id : '');
export const targetHas = (e: Event, cls: string) => e.target instanceof Element && e.target.classList.contains(cls);
