import { $ } from '../core/dom.ts';
import { dragLoop } from '../ui/dragLoop.ts';
import { frameLoop, motionOff, stepSpring } from '../ui/motion.ts';
import { onFold } from '../ui/sideFold.ts';
import { htmlOrNull, PANELS } from './colors.ts';
import { settings } from './settings.ts';

// the height of one row, so a panel never shrinks past it
const rowHeight = (list: HTMLElement, selector: string) => htmlOrNull(list.querySelector(selector))?.offsetHeight;

export const panelMin = (k: string) =>
  k === 'layers'
    ? Math.max(30, rowHeight($('layers'), '.ly') || 30)
    : k === 'boards'
      ? Math.max(30, rowHeight($('boards'), '.board-row, .folder-row, .proj-row') || 32)
      : 60;

export function applyPanelH() {
  Object.entries(PANELS).forEach(([k, f]) => {
    const el = f();
    if (!el) return;
    const v = settings.panelH[k];
    if (v) {
      const h = Math.max(panelMin(k), v);
      Object.assign(el.style, {
        height: `${h}px`,
        minHeight: '0',
        maxHeight: 'none',
        flex: `0 1 ${h}px`,
        overflowY: 'auto',
        overflowX: k === 'tray' ? 'hidden' : '',
      });
    } else
      Object.assign(el.style, { height: '', minHeight: '', maxHeight: '', flex: '', overflowY: '', overflowX: '' });
    el.closest('.tray')?.classList.toggle('sized', !!v);
  });
  fitSides();
}

const setTrayH = (el: HTMLElement, h: number) => Object.assign(el.style, { height: `${h}px`, flex: `0 1 ${h}px` });

// A height you dragged (or saved) for Unsorted is a wish, trimmed so everything in its column stays on screen. Each fit
// starts again from the wish, so Unsorted grows back when its column does: the chat closing, a taller window.
export function fitSides() {
  const el = PANELS.tray?.(),
    side = el?.closest('.side'),
    wish = settings.panelH.tray;
  if (!el || !side || !wish) return;
  setTrayH(el, Math.max(panelMin('tray'), wish));
  const over = side.scrollHeight - side.clientHeight;
  if (over < 2) return;
  const cur = el.getBoundingClientRect().height,
    h = Math.max(panelMin('tray'), Math.floor(cur - over));
  if (h < cur) setTrayH(el, h);
}

/** Fits Unsorted before a fold reads where its column ends, so the panel does not grow past it. */
export function initFitAtFold() {
  onFold(fitSides);
}

// the height grips bulge on hover: the line widens and swells into a small round peak above and below, with a wobble that settles (a damped spring on its width and thickness)
function gripBulge(grip: HTMLElement) {
  const NS = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(NS, 'svg'),
    path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 200 40');
  svg.appendChild(path);
  grip.appendChild(svg);
  const REST = { w: 15, t: 4 },
    HOT = { w: 20, t: 11 },
    st = { w: REST.w, t: REST.t, vw: 0, vt: 0 };
  const draw = () => {
    const N = 36,
      top: string[] = [],
      bot: string[] = [];
    for (let i = 0; i <= N; i++) {
      const u = -1 + (2 * i) / N,
        h = i === 0 || i === N ? 2 : 2 + (st.t / 2 - 2) * Math.exp(-u * u * 9),
        x = (100 + u * st.w).toFixed(2);
      top.push(`${x},${(20 - h).toFixed(2)}`);
      bot.push(`${x},${(20 + h).toFixed(2)}`);
    }
    path.setAttribute(
      'd',
      `M${top.join(' L')} A2,2 0 0 1 ${bot[N] ?? ''} L${bot.reverse().join(' L')} A2,2 0 0 1 ${top[0] ?? ''} Z`,
    );
  };
  const goal = () => (grip.matches(':hover') || grip.classList.contains('on') ? 1 : 0);
  const WIDTH = { k: 190, c: 14 },
    THICK = { k: 230, c: 7 };
  const tick = (dt: number) => {
    const g = goal(),
      gw = REST.w + (HOT.w - REST.w) * g,
      gt = REST.t + (HOT.t - REST.t) * g;
    [st.w, st.vw] = stepSpring(st.w, st.vw, gw, WIDTH, dt);
    const [t, vt] = stepSpring(st.t, st.vt, gt, THICK, dt);
    st.t = Math.max(2.5, t);
    st.vt = vt;
    const settled = Math.abs(st.w - gw) + Math.abs(st.t - gt) + Math.abs(st.vw) * 0.05 + Math.abs(st.vt) * 0.05 < 0.05;
    if (settled) {
      st.w = gw;
      st.t = gt;
      st.vw = st.vt = 0;
    }
    draw();
    return settled;
  };
  const kick = () => {
    if (motionOff()) {
      const g = goal();
      st.w = g ? HOT.w : REST.w;
      st.t = g ? HOT.t : REST.t;
      draw();
    } else frameLoop(tick, 'a panel grip');
  };
  ['pointerenter', 'pointerleave', 'pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => {
    grip.addEventListener(ev, () => setTimeout(kick, 0));
  });
  draw();
}

// A height grip: drag it to resize what it belongs to, double-click it to go back to the automatic height. Under
// Layers and Unsorted, and above Myra's input on a prototype board.
export function heightGrip(
  title: string,
  h: { start: () => (dy: number) => void; end?: () => void; reset: () => void },
) {
  const grip = document.createElement('div');
  grip.className = 'rz-grip';
  grip.ariaLabel = grip.dataset.tip = title;
  gripBulge(grip);
  grip.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    const y0 = e.clientY,
      move = h.start();
    grip.classList.add('on');
    // the height follows the pointer as it goes, so one the system takes back is kept as it shows
    dragLoop(e, {
      capture: grip,
      move: ev => move(ev.clientY - y0),
      end: () => {
        grip.classList.remove('on');
        h.end?.();
      },
    });
  });
  grip.addEventListener('dblclick', e => {
    e.stopPropagation();
    h.reset();
  });
  return grip;
}
