import { closestTo, esc } from './dom.ts';

// The one segmented control every part of the app draws: a row of buttons in a `.seg` group, with the chosen one marked
// by a pill that slides to it. The pill is the group's ::before, placed by --_x and --_w, and CSS moves it, so Calm and
// reduced motion turn it off in the stylesheet. Script works out where the pill goes and how far it may overshoot.
// An option with an icon shows only the icon, its text being what a screen reader says and the tooltip shows
type SegOption = { value: string; text: string; title?: string; icon?: string };

export type SegOpts = {
  label: string;
  options: SegOption[];
  // null for a group where nothing is chosen, such as a width that no device has
  value: string | null;
  small?: boolean;
  // the options share the group's width
  fill?: boolean;
  disabled?: boolean;
  // the caller's own data-* hooks on the group, already escaped
  attrs?: string;
};

export function segHtml(o: SegOpts): string {
  const chosen = o.options.some(opt => opt.value === o.value),
    dis = o.disabled ? ' disabled' : '',
    buttons = o.options
      .map((opt, i) => {
        const on = opt.value === o.value,
          lit = on ? ' class="on"' : '',
          tab = on || (!chosen && i === 0) ? 0 : -1,
          value = esc(opt.value),
          text = esc(opt.text),
          shown = opt.icon ?? text,
          named = opt.icon ? ` aria-label="${text}"` : '',
          tip = opt.title ?? (opt.icon ? opt.text : undefined),
          title = tip ? ` data-tip="${esc(tip)}"` : '';
        return `<button type="button" role="radio" aria-checked="${on}" tabindex="${tab}" data-v="${value}"${lit}${named}${title}${dis}>${shown}</button>`;
      })
      .join(''),
    icons = o.options.some(opt => opt.icon) ? ' icons' : '',
    size = o.small ? ' sm' : '',
    fill = o.fill ? ' fill' : '',
    label = esc(o.label),
    hooks = o.attrs ? ` ${o.attrs}` : '';
  return `<div class="seg${icons}${size}${fill}" role="radiogroup" aria-label="${label}"${hooks}>${buttons}</div>`;
}

// A damped spring's step response as a CSS linear() curve, the one the switch's --tgl-ease was drawn from. The peak sets
// the damping, and the stiffness is chosen so it settles within the duration.
function springEase(peak: number): string {
  const over = Math.min(Math.max(peak - 1, 0), 0.99),
    zeta = over <= 0 ? 1 : -Math.log(over) / Math.sqrt(Math.PI ** 2 + Math.log(over) ** 2),
    under = zeta < 1,
    root = Math.sqrt(Math.max(1 - zeta * zeta, 0)),
    envelope = (w: number) => (under ? Math.exp(-zeta * w) / root : Math.exp(-w) * (1 + w));
  let lo = 0.1,
    hi = 200;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (envelope(mid) > 0.002) lo = mid;
    else hi = mid;
  }
  const w = hi,
    at = (t: number) =>
      under
        ? 1 - Math.exp(-zeta * w * t) * (Math.cos(w * root * t) + (zeta / root) * Math.sin(w * root * t))
        : 1 - Math.exp(-w * t) * (1 + w * t),
    steps = 40,
    points: string[] = [];
  for (let i = 0; i <= steps; i++)
    points.push(String(i === 0 ? 0 : i === steps ? 1 : Number(at(i / steps).toFixed(3))));
  return `linear(${points.join(', ')})`;
}

// The switch's own overshoot is 8% of its move. A pill that crosses a whole row of tabs would swing far past the end at
// that rate, so the overshoot stops at this many pixels.
const OVERSHOOT_PX = 4;
const OVERSHOOT_MAX = 0.08;

/** The switch's spring as a CSS curve for a move of `distance` pixels, its overshoot capped at 4 px. */
export const springFor = (distance: number) =>
  springEase(1 + Math.min(OVERSHOOT_MAX, OVERSHOOT_PX / Math.max(distance, 1)));

const optionsOf = (group: HTMLElement) => [...group.children].flatMap(c => (c instanceof HTMLButtonElement ? [c] : []));

const stateAttr = (b: HTMLElement) => (b.getAttribute('role') === 'tab' ? 'aria-selected' : 'aria-checked');

const pxOf = (group: HTMLElement, name: string) => Number.parseFloat(group.style.getPropertyValue(name)) || 0;

// A resize or a font loading puts the pill back with no transition, so it never trails behind its button. A choice that changes
// the buttons' sizes (the raised look bolds the chosen label) is not one: the pill was sent to the new box in the same
// frame, and a resize that finds it there leaves its slide running.
const stillGroups = new WeakMap<HTMLElement, number>();
function holdStill(group: HTMLElement) {
  const token = (stillGroups.get(group) ?? 0) + 1;
  stillGroups.set(group, token);
  group.dataset.still = '';
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (stillGroups.get(group) === token) delete group.dataset.still;
    }),
  );
}

const sitsOn = (group: HTMLElement, button: HTMLElement) =>
  !group.hasAttribute('data-none') &&
  pxOf(group, '--_x') === button.offsetLeft &&
  pxOf(group, '--_w') === button.offsetWidth;

function place(group: HTMLElement, button: HTMLElement, still: boolean) {
  const x = button.offsetLeft,
    w = button.offsetWidth,
    from = pxOf(group, '--_x'),
    gone = group.hasAttribute('data-none');
  if (still || gone) holdStill(group);
  const distance = Math.abs(x - from);
  if (!still && !gone && distance > 0) group.style.setProperty('--_ease', springFor(distance));
  group.style.setProperty('--_x', `${x}px`);
  group.style.setProperty('--_w', `${w}px`);
  group.removeAttribute('data-none');
}

const owner = new WeakMap<HTMLElement, HTMLElement>();

// Every option button is watched, not the group: a group stretched to its column keeps its size while the font loads
// and its buttons grow, and watching only the group left pills a few pixels off. The border box, so padding counts.
// Made at the first choice, not when the file loads, so importing it starts nothing.
let watcher: ResizeObserver | undefined;
const watch = () =>
  (watcher ??= new ResizeObserver(entries => {
    const groups = new Set<HTMLElement>();
    for (const e of entries) {
      const group = e.target instanceof HTMLElement ? owner.get(e.target) : undefined;
      if (group) groups.add(group);
    }
    for (const group of groups) {
      const on = optionsOf(group).find(b => b.classList.contains('on'));
      if (on && !sitsOn(group, on)) place(group, on, true);
    }
  }));

// The only place a choice changes. `.on` is what tests and the owners' own CSS read; aria-checked (aria-selected for a
// tab) is what a screen reader reads. Choosing what is already chosen moves nothing, and null leaves no pill. `jump` puts
// the pill on its option with no slide, for a group nobody is looking at yet, such as a picker that is opening.
export function setSeg(group: HTMLElement, value: string | null, jump = false): void {
  const buttons = optionsOf(group),
    chosen = value === null ? undefined : buttons.find(b => b.dataset.v === value),
    was = buttons.find(b => b.classList.contains('on')),
    placed = group.style.getPropertyValue('--_w') !== '' && !group.hasAttribute('data-none');
  const tabbable = chosen ?? buttons.find(b => !b.disabled) ?? buttons[0];
  for (const b of buttons) {
    const on = b === chosen;
    b.classList.toggle('on', on);
    b.setAttribute(stateAttr(b), String(on));
    b.tabIndex = b === tabbable ? 0 : -1;
    watch().observe(b, { box: 'border-box' });
    owner.set(b, group);
  }
  if (!chosen) {
    group.dataset.none = '';
    return;
  }
  if (chosen === was && placed) return;
  place(group, chosen, jump || !placed);
}

// Draws the pill of every group under `root` where its markup chose, for markup written with segHtml in one go
export function placeSegs(root: ParentNode): void {
  for (const group of root.querySelectorAll('.seg'))
    if (group instanceof HTMLElement)
      setSeg(group, optionsOf(group).find(b => b.classList.contains('on'))?.dataset.v ?? null);
}

const MOVES: Record<string, (at: number, last: number) => number> = {
  ArrowRight: (at, last) => (at >= last ? 0 : at + 1),
  ArrowLeft: (at, last) => (at <= 0 ? last : at - 1),
  Home: () => 0,
  End: (_at, last) => last,
};

// Capture phase, so an arrow that moves the choice doesn't also turn the tour's page or nudge a card
export function startSegs(): void {
  document.addEventListener(
    'keydown',
    e => {
      const move = MOVES[e.key];
      const group = closestTo(e.target, '.seg', HTMLElement);
      if (!move || !group || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const buttons = optionsOf(group).filter(b => !b.disabled),
        at = buttons.findIndex(b => b === e.target || b.contains(e.target instanceof Node ? e.target : null));
      if (at < 0) return;
      e.preventDefault();
      e.stopPropagation();
      const next = buttons[move(at, buttons.length - 1)];
      next?.focus();
      // the owner's own click handler stays the one path to a choice
      next?.click();
    },
    true,
  );
}
