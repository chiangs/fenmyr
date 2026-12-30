import type { View } from '../../shared/model.ts';
import { $, grid, ground, stage, world } from '../core/dom.ts';
import { session } from '../core/state.ts';
import { nudge } from '../ui/away.ts';
import { frameLoop, motionOff } from '../ui/motion.ts';
import { tabsSoon } from '../wireframe/sectionTabs.ts';
import { gridEdges, gridLook, isGridShape } from './gridLook.ts';
import { gridTile, nearestGridSize, onDevicePixel } from './gridTile.ts';
import { rhEl } from './handles.ts';
import { recount } from './offView.ts';

let movingT: ReturnType<typeof setTimeout> | undefined;
let shown = '';
let gridMask = '';
let groundImage = '';

// The matte finish's ground: the edges of the grid's shapes over the grain, both moving with the board
function paintGround(edges: string | null, size: string, at: string) {
  const image = `${edges ?? 'none'}, var(--grain)`,
    count = edges?.startsWith('radial') ? 2 : 1;
  if (image !== groundImage) {
    groundImage = image;
    ground.style.backgroundImage = image;
  }
  ground.style.backgroundSize = `${`${size}, `.repeat(count)}var(--grain-size)`;
  ground.style.backgroundPosition = at;
}

// The grid's tile and origin are whole device pixels, so its shapes aren't resampled. A shape drawn for a screen under
// 2 device pixels per CSS pixel depends on the tile's size, so its mask is asked for again at each size. The grid's
// spacing and shape are the ones applyGridShape() last painted (gridShape.ts).
function paintGrid() {
  const dpr = devicePixelRatio || 1,
    { view } = session,
    spacing = nearestGridSize(Number(grid.dataset.size)),
    tile = gridTile(view.z, dpr, spacing),
    size = `${tile.css}px ${tile.css}px`,
    at = `${onDevicePixel(view.x, dpr)}px ${onDevicePixel(view.y, dpr)}px`;
  grid.style.backgroundSize = size;
  grid.style.backgroundPosition = at;
  const shape = grid.dataset.shape;
  const { classList } = document.body;
  if (classList.contains('matte') && isGridShape(shape))
    paintGround(gridEdges(shape, tile.css, dpr, spacing, classList.contains('dark') ? 'dark' : 'light'), size, at);
  if (!grid.classList.contains('shaped') || !isGridShape(shape)) return;
  grid.style.webkitMaskSize = grid.style.maskSize = size;
  grid.style.webkitMaskPosition = grid.style.maskPosition = at;
  const { mask } = gridLook(shape, tile.css, dpr, spacing);
  if (mask === null || mask === gridMask) return;
  gridMask = mask;
  grid.style.setProperty('--gm', mask);
}

// Dropping the moving class is what redraws the board sharp, so a short pause in a pinch or between wheel notches
// shouldn't trigger it.
function holdMoving(ms: number) {
  stage.classList.add('moving');
  clearTimeout(movingT);
  movingT = setTimeout(() => {
    stage.classList.remove('moving');
    recount(true);
  }, ms);
}

// holdMs: how long the view counts as moving after this step; fit() glides for longer than a wheel notch
export function applyView(holdMs = 300) {
  nudge();
  const transform = `translate(${session.view.x}px, ${session.view.y}px) scale(${session.view.z})`;
  // section names grow as you zoom out, so a zoomed-out board reads like a big wall of labeled areas
  const secz = Math.min(4, Math.max(1, 1 / session.view.z)).toFixed(3);
  if (world.style.getPropertyValue('--secz') !== secz) {
    world.style.setProperty('--secz', secz);
    tabsSoon(); // a bigger name tab can reach the tab of a section that holds it
  }
  world.style.transform = transform;
  if (typeof rhEl !== 'undefined') rhEl.style.setProperty('--iz', (1 / session.view.z).toFixed(4)); // the resize corner stays the same size on screen at any zoom (set on it alone: on the whole board, Safari restyled every card each zoom step)
  stage.classList.toggle('far', session.view.z < 0.55);
  // Only a view that really changed is moving: a redraw that keeps it (a layer reorder) mustn't blink the selection bar.
  if (transform !== shown) {
    shown = transform;
    holdMoving(holdMs);
  }
  paintGrid();
  $('zoom').textContent = `${Math.round(session.view.z * 100)}%`;
  recount();
}

/** Whether two views are the same to the eye: a glide from one to the other would move nothing. */
export const sameView = (a: View, b: View) =>
  Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.z - b.z) < 0.0001;

// The view's own x, y and zoom move, because the board is placed from session.view: a CSS transform would move the
// picture and leave the view behind. With motion off it jumps there. Timed by the clock, so a slow frame doesn't make
// it last longer. A pinch or a pan ends it by moving the view. A newer glide can't, because the older loop's frame runs
// first and moves the view under it, so each call takes `goal` over and ends the one before, also when it asks for the
// view the board already has.
let goal: View | null = null;
export function glideView(to: View, ms = 260) {
  goal = null;
  if (sameView(session.view, to)) return;
  const from = { ...session.view },
    axes = ['x', 'y', 'z'] as const;
  if (motionOff()) {
    for (const n of axes) session.view[n] = to[n];
    applyView();
    return;
  }
  const mine = { ...to };
  goal = mine;
  let t0: number | undefined;
  let left: View = { ...from };
  holdMoving(300); // a glide ended before it has moved the view has no applyView() to take the class off
  frameLoop(() => {
    if (goal !== mine) return true;
    if (axes.some(n => session.view[n] !== left[n])) {
      goal = null;
      return true;
    }
    const now = performance.now();
    t0 ??= now;
    const k = Math.min(1, (now - t0) / ms),
      e = 1 - (1 - k) ** 3;
    for (const n of axes) session.view[n] = from[n] + (to[n] - from[n]) * e;
    left = { ...session.view };
    applyView();
    if (k < 1) return false;
    goal = null;
    stage.classList.remove('moving');
    return true;
  }, 'the view gliding');
}

/** Whether what was just asked for needs no glide, given what `shows` says of a view. It needs none when it shows where
 *  the view is heading. When it shows only now, a glide under way would carry it off, so that glide ends here. */
export function staysInView(shows: (v: View) => boolean) {
  if (shows(goal ?? session.view)) return true;
  if (!shows(session.view)) return false;
  goal = null;
  return true;
}
