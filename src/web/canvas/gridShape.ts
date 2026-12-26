import { $, grid } from '../core/dom.ts';
import { settings } from '../settings/settings.ts';
import { applySettings } from '../settings/widgets.ts';
import { child, closestTo, htmlIn } from '../ui/dom.ts';
import { setSlider, sliderHtml } from '../ui/slider.ts';
import { GLYPH_TILE, GRID_SHAPES, type GridShape, gridGlyph, gridLook, gridName, isGridShape } from './gridLook.ts';
import { DEFAULT_GRID, GRID_SIZES, snapTile } from './gridTile.ts';
import { applyView } from './view.ts';

// The board's grid and the cursor preview in Settings are painted the same way, from the same look and spacing, so they
// cannot disagree. The board's mask depends on the zoom, so applyView() sets it (view.ts); the preview sits at zoom 1.
function paint(el: HTMLElement, shape: GridShape, size: number) {
  const dpr = devicePixelRatio || 1,
    tile = snapTile(size, dpr),
    { visible, mask } = gridLook(shape, tile.css, dpr, size);
  el.classList.toggle('off', !visible);
  el.classList.toggle('shaped', mask !== null);
  el.dataset.shape = shape;
  el.dataset.size = String(size);
  if (el === grid) return;
  el.style.setProperty('--gs', `${tile.css}px`);
  if (mask) el.style.setProperty('--gm', mask);
  else el.style.removeProperty('--gm');
}

function fillPicker(box: HTMLElement, dpr: number) {
  const size = `${snapTile(GLYPH_TILE, dpr).css}px`;
  box.dataset.dpr = String(dpr);
  box.innerHTML = GRID_SHAPES.map(id => {
    const name = gridName(id),
      mask = gridGlyph(id, dpr).replace(/"/g, '&quot;');
    const look = `--gm:${mask};--gs:${size}`;
    return `<button type="button" data-gshape="${id}" data-tip="${name}" aria-label="${name}"><i style="${look}"></i></button>`;
  }).join('');
  box.onclick = e => {
    const id = closestTo(e.target, '[data-gshape]')?.dataset.gshape;
    if (!isGridShape(id)) return;
    settings.gridShape = id;
    applySettings();
  };
}

// The Grid size slider moves over the presets' places in GRID_SIZES, a tick under each, with the chosen one's name
// beside it
const sizeAt = (px: number) => {
  const at = GRID_SIZES.findIndex(s => s.px === px);
  return at < 0 ? GRID_SIZES.findIndex(s => s.px === DEFAULT_GRID) : at;
};

function fillSizes(box: HTMLElement) {
  const last = GRID_SIZES.length - 1,
    ticks = GRID_SIZES.map((_, i) => {
      const at = i / last;
      return `<i class="gsz-tick" style="--t:${at}"></i>`;
    }).join(''),
    slider = sliderHtml({
      label: 'Grid size',
      min: 0,
      max: last,
      step: 1,
      value: sizeAt(settings.gridSize),
      attrs: 'data-gsize',
      inner: ticks,
    });
  box.innerHTML = `${slider}<span class="gsz-name"></span>`;
  const input = child(box, '[data-gsize]', HTMLInputElement);
  input.oninput = () => {
    const size = GRID_SIZES[Number(input.value)];
    if (!size || size.px === settings.gridSize) return;
    settings.gridSize = size.px;
    applySettings();
  };
}

function showSize(box: HTMLElement) {
  if (!box.children.length) fillSizes(box);
  const at = sizeAt(settings.gridSize),
    { px, name } = GRID_SIZES[at] ?? GRID_SIZES[0];
  setSlider(child(box, '[data-gsize]', HTMLInputElement), at, `${name}, ${px} px`);
  child(box, '.gsz-name').textContent = name;
}

export function applyGridShape() {
  const shape = settings.gridShape,
    size = settings.gridSize;
  paint(grid, shape, size);
  const preview = document.getElementById('curPrev');
  if (preview) paint(preview, shape, size);
  applyView();
  const sizes = document.getElementById('gridSize');
  if (sizes) showSize(sizes);
  const box = $('gridShapes');
  if (!box) return;
  const dpr = devicePixelRatio || 1;
  if (!box.children.length || box.dataset.dpr !== String(dpr)) fillPicker(box, dpr);
  for (const b of htmlIn(box, '[data-gshape]')) b.classList.toggle('on', b.dataset.gshape === shape);
}

let density: MediaQueryList | undefined; // held, so the browser keeps reporting to it

// A window moved to a screen of another density changes devicePixelRatio, which a media query on it reports once, so each
// report asks to be told the next. An event, not a loop: nothing runs while the density stays the same.
export function initGridShape() {
  const watch = () => {
    density = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    density.addEventListener(
      'change',
      () => {
        applyGridShape();
        watch();
      },
      { once: true },
    );
  };
  watch();
}
