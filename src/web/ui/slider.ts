import { esc } from './dom.ts';
import { frameLoop, motionOff, type Spring, stepSpring } from './motion.ts';

// The one slider every part of the app draws: a native range input inside a `.slider` wrapper, so the keyboard, focus and
// touch come from the browser and the look comes from the wrapper's CSS. The wrapper carries the state the CSS reads:
// --p (how far along, 0 to 1), data-state="mixed" and data-disabled.
export type SliderOpts = {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  // written to data-unit and read back by setSlider, so the spoken value is "40%" or "12 px", not a bare number
  unit?: string;
  mixed?: boolean;
  disabled?: boolean;
  // the caller's own data-* hooks, already escaped
  attrs?: string;
  // extra markup inside the wrapper after the input (the draw bar's size bubble)
  inner?: string;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const along = (value: number, min: number, max: number) =>
  max > min ? Number(clamp01((value - min) / (max - min)).toFixed(4)) : 0;

export function sliderHtml(o: SliderOpts): string {
  const pos = along(o.value, o.min, o.max),
    label = esc(o.label),
    unit = esc(o.unit ?? ''),
    spoken = esc(o.mixed ? 'Mixed' : `${o.value}${o.unit ?? ''}`),
    state = o.mixed ? ' data-state="mixed"' : '',
    off = o.disabled ? ' data-disabled' : '',
    dis = o.disabled ? ' disabled' : '',
    hooks = o.attrs ? ` ${o.attrs}` : '',
    inner = o.inner ?? '';
  return `<span class="slider" style="--p:${pos}"${state}${off}><input type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${o.value}" aria-label="${label}" data-unit="${unit}" aria-valuetext="${spoken}"${dis}${hooks}>${inner}</span>`;
}

// `value` is in the input's own units. A number moves the handle; 'mixed' leaves it where it was and shows the track
// unset. `text` is what a screen reader says, for a value that isn't the number plus its unit.
export function setSlider(input: HTMLInputElement, value: number | 'mixed', text?: string): void {
  const mixed = value === 'mixed',
    wrap = input.parentElement;
  if (!mixed && input.value !== String(value)) input.value = String(value);
  // read back, so --p follows where the browser put the handle after clamping and stepping
  const shown = Number(input.value);
  input.setAttribute('aria-valuetext', text ?? (mixed ? 'Mixed' : `${shown}${input.dataset.unit ?? ''}`));
  if (!wrap) return;
  if (mixed) wrap.dataset.state = 'mixed';
  else {
    delete wrap.dataset.state;
    wrap.style.setProperty('--p', String(along(shown, Number(input.min), Number(input.max))));
  }
}

// The same spring the panel grips swell on, so a held handle thins and comes back with the same small wobble.
const PRESS: Spring = { k: 230, c: 7 };

type Press = { x: number; v: number; goal: number; tick: (dt: number) => boolean };

// frameLoop knows a loop by its tick function, so each wrapper keeps the one it made
const presses = new WeakMap<HTMLElement, Press>();

const drawPress = (wrap: HTMLElement, x: number) => wrap.style.setProperty('--_press', String(Number(x.toFixed(3))));

function pressOf(wrap: HTMLElement): Press {
  const had = presses.get(wrap);
  if (had) return had;
  const st: Press = {
    x: 0,
    v: 0,
    goal: 0,
    tick: dt => {
      [st.x, st.v] = stepSpring(st.x, st.v, st.goal, PRESS, dt);
      const settled = Math.abs(st.x - st.goal) + Math.abs(st.v) * 0.05 < 0.01;
      if (settled) {
        st.x = st.goal;
        st.v = 0;
      }
      drawPress(wrap, st.x);
      return settled;
    },
  };
  presses.set(wrap, st);
  return st;
}

function pressTo(wrap: HTMLElement, goal: 0 | 1) {
  const st = pressOf(wrap);
  st.goal = goal;
  if (motionOff()) {
    st.x = goal;
    st.v = 0;
    drawPress(wrap, goal);
  } else frameLoop(st.tick, 'a slider handle');
}

const sliderInput = (t: EventTarget | null) =>
  t instanceof HTMLInputElement && t.matches('.slider > input') && t.parentElement ? t : null;

// Capture phase, because the draw bar and the selection bar stop pointer events from reaching the document
export function startSliders(): void {
  const held = new Set<HTMLElement>();
  const release = (wrap: HTMLElement) => {
    held.delete(wrap);
    pressTo(wrap, 0);
  };
  document.addEventListener(
    'pointerdown',
    e => {
      const input = sliderInput(e.target);
      if (!input?.parentElement || input.disabled) return;
      held.add(input.parentElement);
      pressTo(input.parentElement, 1);
    },
    true,
  );
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => [...held].forEach(release), true);
  document.addEventListener(
    'focusout',
    e => {
      const wrap = sliderInput(e.target)?.parentElement;
      if (wrap) release(wrap);
    },
    true,
  );
}
