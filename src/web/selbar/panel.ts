// The panel a selection bar of several rows is: one panel with a straight left edge and a right edge that steps to the end of
// each row's controls (outline.ts). A one-row bar is a box the stylesheet draws; this draws the same fill, shadow and glass of
// the look it is in along the outline, as layers in the bar's own stacking context, from the look's own values, so no look is
// named here:
//   - the outer shadows, clipped to the outside of the outline, so they never darken the glass,
//   - the inset shadows, clipped to the inside,
//   - the two glass layers (the blur and the tint), which web/style.css gives the rules of the `.vitre` layers a box has,
//     clipped to the outline, and the second takes the presses on the panel: what the outline clips is the board's. The second
//     also holds the outline as a line, which themes.css colours where less transparency or more contrast is asked for.
// It is drawn again only when what it depends on changes: a row's size (rows laid out again, a control that grows, typing), the
// order the rows are shown in, and the look (lookChanged, from the one place a look is applied).
import { htmlIn } from '../ui/dom.ts';
import { EDGE, outline, ROW } from './outline.ts';
import { reach, type Shade, shades } from './shadow.ts';

const NS = 'http://www.w3.org/2000/svg';

// half of a one-row bar's height, the radius where a look is a pill
const PILL = (ROW + 2 * EDGE) / 2;

// the bar that is drawn as a panel now, with what hears its rows, and what each panel was last drawn from, so a call that
// changes nothing draws nothing
let watch: { bar: HTMLElement; ro: ResizeObserver; mo: MutationObserver; rows: HTMLElement[] } | null = null;
const drawn = new WeakMap<Element, string>();

// A test draws the bar as a panel even as one row, to hold the outline against the box the stylesheet draws
let forced = false;
/** Draws a one-row bar as a panel too (and stops), for the test that compares it with its box. */
export function drawOneRowAsPanel(on: boolean) {
  forced = on;
}

const layer = (name: string) => {
  const el = document.createElement('i');
  el.className = `sb-${name}`;
  return el;
};

// the layers in the order they are painted: the shadows under the glass, the tint over the blur
const NAMES = ['out', 'in', 'blur', 'tint'] as const;

function panelOf(bar: HTMLElement) {
  const found = bar.querySelector(':scope > .sb-panel');
  if (found) return found;
  const panel = document.createElement('i');
  panel.className = 'sb-panel';
  panel.setAttribute('aria-hidden', 'true');
  panel.append(...NAMES.map(layer));
  // a look that changes the shadow with a transition has the new one only when it ends, which the layers' own do too
  panel.addEventListener('transitionend', () => draw(bar));
  bar.prepend(panel);
  return panel;
}

// the bar's rows from the top of the screen down: a bar above its card shows its rows the other way up from the page's
const visualRows = (bar: HTMLElement) =>
  htmlIn(bar, ':scope > .sb-row')
    .map(row => ({ row, box: row.getBoundingClientRect() }))
    .sort((a, b) => a.box.top - b.box.top);

function shadowsOn(host: Element, list: readonly Shade[], d: string, whole: string, inset: boolean) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  host.replaceChildren(svg);
  // the first layer of a box-shadow is the top one, so the last is drawn first
  for (const s of [...list].reverse()) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', inset ? whole + d : d);
    path.setAttribute('fill-rule', 'evenodd');
    // the spread widens the shape by a stroke of its own colour, half of it either side of the edge; the blur's standard
    // deviation is half of its radius
    const stroke = s.spread ? `stroke:${s.colour};stroke-width:${2 * s.spread}px;` : '';
    const blur = s.blur ? `filter:blur(${s.blur / 2}px)` : '';
    path.style.cssText = `fill:${s.colour};${stroke}transform:translate(${s.x}px,${s.y}px);${blur}`;
    svg.append(path);
  }
}

// the edge a box gets as a CSS outline, which would follow the layer's box and not its steps. The layer's clip leaves the inner
// half of its 2 px
function edgeOn(host: Element, d: string) {
  const svg = document.createElementNS(NS, 'svg'),
    path = document.createElementNS(NS, 'path');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('class', 'sb-edge');
  path.setAttribute('d', d);
  svg.append(path);
  host.replaceChildren(svg);
}

/** Draws the panel of the bar for its rows as they stand, when anything it depends on has changed since it was last drawn. */
function draw(bar: HTMLElement) {
  const panel = bar.querySelector(':scope > .sb-panel');
  // a bar that is not shown has no rows to measure: it is drawn when its rows are first given a size
  if (!panel || !bar.checkVisibility()) return;
  const rows = visualRows(bar);
  if (!rows.length || !rows.every(r => r.box.width > 0)) return;
  const box = bar.getBoundingClientRect(),
    style = getComputedStyle(bar),
    // the bar's padding at its sides is what every row has past its last control
    side = Number.parseFloat(style.paddingRight) || 0,
    widths = rows.map(r => r.box.right - box.left + side),
    radius = Math.min(PILL, Number.parseFloat(style.borderTopLeftRadius) || PILL),
    squircles = /squircle|superellipse\(2\)/.test(style.getPropertyValue('corner-shape')),
    shadow = getComputedStyle(panel).boxShadow;
  const key = JSON.stringify([widths, box.height, radius, squircles, shadow]);
  if (drawn.get(panel) === key) return;
  drawn.set(panel, key);
  const d = outline(widths, box.height, radius, squircles),
    list = shades(shadow),
    room = reach(list) + 4,
    whole = `M${-room},${-room}H${box.width + room}V${box.height + room}H${-room}Z`,
    layers = new Map(htmlIn(bar, ':scope > .sb-panel > i').map(el => [el.className.slice(3), el]));
  const clip = (name: string, path: string) => {
    const el = layers.get(name);
    if (el) el.style.clipPath = `path(${path})`;
  };
  clip('out', `evenodd, "${whole}${d}"`);
  clip('in', `"${d}"`);
  clip('blur', `"${d}"`);
  clip('tint', `"${d}"`);
  const out = layers.get('out'),
    inside = layers.get('in'),
    tint = layers.get('tint');
  if (tint) edgeOn(tint, d);
  if (out)
    shadowsOn(
      out,
      list.filter(s => !s.inset),
      d,
      whole,
      false,
    );
  if (inside)
    shadowsOn(
      inside,
      list.filter(s => s.inset),
      d,
      whole,
      true,
    );
}

function unwatch() {
  watch?.ro.disconnect();
  watch?.mo.disconnect();
  watch = null;
}

/** The bar is laid out in `rows` rows now: with more than one (or drawn as one, in a test) it is a panel and is drawn as
 *  one, and drawn again when a row's size or the order it is shown in changes; with one it is a box, and what drew it goes. */
export function showPanel(bar: HTMLElement, rows: number) {
  const on = rows > 1 || forced;
  bar.classList.toggle('sb-stacked', on);
  if (!on) {
    bar.querySelector(':scope > .sb-panel')?.remove();
    unwatch();
    return;
  }
  panelOf(bar);
  const now = htmlIn(bar, ':scope > .sb-row');
  if (!watch || watch.bar !== bar || now.length !== watch.rows.length || now.some((r, i) => r !== watch?.rows[i])) {
    unwatch();
    const redraw = () => draw(bar);
    const ro = new ResizeObserver(redraw),
      mo = new MutationObserver(redraw);
    for (const row of now) ro.observe(row);
    mo.observe(bar, { attributes: true, attributeFilter: ['data-side', 'data-stuck'] });
    watch = { bar, ro, mo, rows: now };
  }
  draw(bar);
}

/** A look was applied (a theme, light or dark, the panels, a panel colour, Caelestia): the panel is drawn again if the look's
 *  shadow or radius differs now. */
export function lookChanged() {
  if (watch?.bar.isConnected) draw(watch.bar);
}
