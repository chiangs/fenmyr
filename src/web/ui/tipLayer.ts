// The one tooltip. A control with a data-tip is pointed at or focused from the keyboard, and after its --tip-delay this
// layer, a single element in the body, shows the words beside it. It sits above the page, so no overflow, transform or
// filter around a control cuts it off or scales it. Where it goes comes from ui/tipPlace.ts; how it looks, from .tip-layer.
import { closestTo } from './dom.ts';
import { parseTipAt, placeTip } from './tipPlace.ts';

const DEFAULT_DELAY = 250;
// what a surface sets on its controls to colour and time its tooltip; they are copied onto the layer as it shows
const SURFACE = ['--tip-bg', '--tip-ink', '--tip-dur'];
// a one-line tip is its padding and one 11 px line; taller than that, the words wrap or break and need room between lines
const ONE_LINE = 24;

let layer: HTMLElement | null = null;
// the control whose tooltip is waiting or shown
let held: HTMLElement | SVGElement | null = null;
let timer = 0;
// hears the held control's words change, as Send's do when it becomes Stop
let rewording: MutationObserver | null = null;

// A duration as the page writes it: 0s, .25s or 250ms.
function ms(text: string): number {
  const m = /^(-?\d*\.?\d+)(ms|s)$/.exec(text.trim());
  if (!m) return DEFAULT_DELAY;
  return Number(m[1]) * (m[2] === 's' ? 1000 : 1);
}

function hide() {
  clearTimeout(timer);
  held = null;
  rewording?.disconnect();
  layer?.classList.remove('on');
}

// A surface turns a control's tooltip off with --tip-off: 1, as the toolbar does for the tool in hand, whose button already
// says what it is, and the phone's sheet does, which prints each name under its button.
const wants = (el: HTMLElement | SVGElement) =>
  (el.dataset.tip ?? '') !== '' &&
  el.getAttribute('aria-expanded') !== 'true' &&
  getComputedStyle(el).getPropertyValue('--tip-off').trim() !== '1';

function show(el: HTMLElement | SVGElement) {
  if (!layer || held !== el) return;
  if (!el.isConnected || !wants(el)) return hide();
  const cs = getComputedStyle(el);
  for (const p of SURFACE) layer.style.setProperty(p, cs.getPropertyValue(p));
  const words = el.dataset.tip ?? '';
  layer.textContent = words;
  layer.removeAttribute('data-lines');
  layer.style.left = '0px';
  layer.style.top = '0px';
  let box = layer.getBoundingClientRect();
  if (box.height > ONE_LINE) {
    layer.dataset.lines = '';
    box = layer.getBoundingClientRect();
  }
  const around = closestTo(el, '[data-tip-zone]'),
    zone = around && around.dataset.tipZone !== 'off' ? around : el; // zone="off": a group inside a zone places its own
  const at = parseTipAt(el.dataset.tipAt ?? zone.dataset.tipAt);
  const placed = placeTip(
    el.getBoundingClientRect(),
    zone.getBoundingClientRect(),
    { w: box.width, h: box.height },
    at,
    { w: innerWidth, h: innerHeight },
  );
  layer.style.left = `${placed.x}px`;
  layer.style.top = `${placed.y}px`;
  layer.dataset.side = placed.side;
  layer.classList.add('on');
}

function wait(el: HTMLElement | SVGElement) {
  if (el === held) return;
  hide();
  if (!wants(el)) return;
  held = el;
  rewording?.observe(el, { attributeFilter: ['data-tip'] });
  timer = window.setTimeout(show, ms(getComputedStyle(el).getPropertyValue('--tip-delay')), el);
}

export function initTipLayer() {
  layer = document.createElement('div');
  layer.className = 'tip-layer';
  layer.id = 'tipLayer';
  layer.setAttribute('role', 'tooltip');
  document.body.append(layer);
  rewording = new MutationObserver(() => {
    if (held && layer?.classList.contains('on')) show(held);
  });

  document.addEventListener('pointerover', e => {
    if (held && !held.isConnected) hide();
    // a touch has no hover: its tap would show the words for a moment and hide them again
    if (e.pointerType === 'touch') return;
    const el = closestTo(e.target, '[data-tip]');
    if (el) wait(el);
  });
  document.addEventListener('pointerout', e => {
    const to = e.relatedTarget instanceof Node ? e.relatedTarget : null;
    if (held && !held.contains(to)) hide();
  });
  document.addEventListener('focusin', e => {
    const el = closestTo(e.target, '[data-tip]');
    if (el?.matches(':focus-visible')) wait(el);
  });
  // A control focused by a click turns :focus-visible when a key is pressed, with no new focus event; the old CSS tooltip
  // (:focus-visible) showed then, so this does too.
  document.addEventListener('keydown', () => {
    const el = closestTo(document.activeElement, '[data-tip]');
    if (el?.matches(':focus-visible')) wait(el);
  });
  document.addEventListener('focusout', e => {
    if (held && e.target instanceof Node && held.contains(e.target)) hide();
  });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('wheel', hide, { passive: true });
}
