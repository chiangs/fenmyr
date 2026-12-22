import { openColor } from '../ui/colorPicker.ts';
import { type ColourFormat, readColour, writeColour } from '../ui/colourFormat.ts';
import { closestTo, esc } from '../ui/dom.ts';
import { placeSegs, segHtml, setSeg } from '../ui/seg.ts';
import { setSlider, sliderHtml } from '../ui/slider.ts';
import { ownKnobLabel } from './knobNames.ts';

// The prototype's controls from its src/tweaks.json, drawn above the preview the same way in every prototype. Moving
// one changes the preview at once; nothing is saved until Keep these values. A custom control is the prototype's own
// and shows inside the frame instead; its changes still come back here to be kept.
export type Knob =
  | { kind: 'choice'; label: string; options: string[]; value: string }
  | { kind: 'number'; label: string; min: number; max: number; step: number; unit: string; value: number }
  | { kind: 'text'; label: string; value: string }
  | { kind: 'colour'; label: string; value: string }
  | { kind: 'toggle'; label: string; value: boolean }
  | { kind: 'custom'; label: string; value: unknown };

let knobs: Record<string, Knob> = {};
// The times and numbers a process prototype's views set for the process (src/kit/process/views/Planned.tsx), which no
// tweaks.json need list (knobNames.ts): these are the keys made so since tweaks.json was read, which Reset takes away again.
const made = new Set<string>();
// The kept ones that were put back to what the flow itself says: Keep leaves them out of tweaks.json, so that a later build's
// number is the one that runs, and Reset brings them back.
let dropped: Record<string, Knob> = {};
let current: Record<string, unknown> = {};
let saved = '';
let where: { root: string; dir: string } | null = null;
// the format each colour control is written in, HSL until the person picks another
const formats: Record<string, ColourFormat> = {};

const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d);

// tweaks.json is the prototype's own file, so each entry is checked here and one it can't read is left out
function readKnob(x: unknown): Knob | null {
  if (typeof x !== 'object' || x === null) return null;
  const t: Record<string, unknown> = { ...x },
    label = str(t.label, 'Control');
  switch (t.kind) {
    case 'choice': {
      const options = Array.isArray(t.options) ? t.options.filter(o => typeof o === 'string') : [];
      return options.length ? { kind: 'choice', label, options, value: str(t.value, options[0]) } : null;
    }
    case 'number':
      return {
        kind: 'number',
        label,
        min: num(t.min, 0),
        max: num(t.max, 100),
        step: num(t.step, 1),
        unit: str(t.unit),
        value: num(t.value, num(t.min, 0)),
      };
    case 'text':
      return { kind: 'text', label, value: str(t.value) };
    case 'colour':
      return { kind: 'colour', label, value: readColour(str(t.value)) ? str(t.value) : '#000000' };
    case 'toggle':
      return { kind: 'toggle', label, value: t.value === true };
    case 'custom':
      return { kind: 'custom', label, value: t.value };
    default:
      return null;
  }
}

// src/tweaks.json's text as controls by key, leaving out what can't be read
export function readKnobs(raw: string): Record<string, Knob> {
  let parsed: unknown = {};
  try {
    parsed = JSON.parse(raw);
    // ignores on purpose: tweaks that don't parse have no controls, as the line above says
  } catch {}
  const entries = typeof parsed === 'object' && parsed !== null ? Object.entries(parsed) : [];
  return Object.fromEntries(
    entries.flatMap(([key, x]) => {
      const k = readKnob(x);
      return k ? [[key, k]] : [];
    }),
  );
}

// `values` are the ones shown; readonly draws the controls of a capture, which can't be moved
const field = (
  key: string,
  k: Exclude<Knob, { kind: 'custom' }>,
  values: Record<string, unknown>,
  readonly = false,
) => {
  const label = esc(k.label),
    name = esc(key),
    off = readonly ? ' disabled' : '';
  switch (k.kind) {
    case 'choice': {
      const group = segHtml({
        label: k.label,
        small: true,
        disabled: readonly,
        value: str(values[key], ''),
        options: k.options.map(o => ({ value: o, text: o })),
        attrs: `data-k="${name}"`,
      });
      return `<div class="kb"><span>${label}</span>${group}</div>`;
    }
    case 'number': {
      const v = num(values[key], k.value),
        shown = esc(`${v}${k.unit}`),
        attrs = `data-k="${name}"`,
        slider = sliderHtml({
          label: k.label,
          min: k.min,
          max: k.max,
          step: k.step,
          value: v,
          unit: k.unit,
          disabled: readonly,
          attrs,
        });
      return `<label class="kb"><span>${label}<b>${shown}</b></span>${slider}</label>`;
    }
    case 'text': {
      const v = esc(str(values[key], k.value));
      return `<label class="kb"><span>${label}</span><input type="text" data-k="${name}" value="${v}"${off}></label>`;
    }
    case 'colour': {
      const hex = readColour(str(values[key], k.value)) ?? '#000000',
        shown = esc(writeColour(hex, formats[key] ?? 'hsl'));
      return `<div class="kb"><span>${label}<b>${shown}</b></span><button class="kb-colour" data-colour="${name}" style="background:${hex}" data-tip="Choose a colour" aria-label="Choose a colour"${off}></button></div>`;
    }
    case 'toggle': {
      const checked = values[key] === true ? ' checked' : '';
      return `<label class="kb kb-toggle"><span>${label}</span><input type="checkbox" class="tgl" data-k="${name}"${checked}${off}></label>`;
    }
    default: {
      const unhandled: never = k;
      return unhandled;
    }
  }
};

// the values as one text, whatever order they were set in
const textOf = (values: Record<string, unknown>) =>
  JSON.stringify(Object.fromEntries(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1))));

// moved but not kept: a capture waits for these, since they are not in any commit
export const knobsChanged = () => textOf(current) !== saved;

// Reset and Keep, shown once something was moved; drawn on their own so a slider being dragged is never replaced
function drawActs(el: HTMLElement) {
  const acts = el.querySelector('.kb-acts');
  if (!acts) return;
  acts.innerHTML = knobsChanged()
    ? '<button class="pv-btn kb-reset">Reset</button><button class="pv-btn hot kb-keep">Keep these values</button>'
    : '';
}

function draw(el: HTMLElement) {
  const shown = Object.entries(knobs).flatMap(([key, k]) => (k.kind === 'custom' ? [] : [field(key, k, current)])),
    fields = shown.join('');
  el.classList.remove('then');
  // a prototype whose only controls are its own, inside the frame, has nothing to draw until one is moved and can be kept
  el.hidden = fields === '' && !knobsChanged();
  el.innerHTML = `${fields}<div class="kb-acts"></div>`;
  placeSegs(el);
  drawActs(el);
}

// The controls of a capture, as its commit's src/tweaks.json had them and only to look at: what is live (the controls,
// what was moved and not kept) is left as it is, to come back with Back to latest.
export function showCaptured(el: HTMLElement, raw: string) {
  const then = readKnobs(raw),
    values = Object.fromEntries(Object.entries(then).map(([key, k]) => [key, k.value])),
    shown = Object.entries(then).flatMap(([key, k]) => (k.kind === 'custom' ? [] : [field(key, k, values, true)]));
  el.oninput = null;
  el.onclick = null;
  el.classList.add('then');
  el.hidden = !shown.length;
  el.innerHTML = shown.join('');
  placeSegs(el);
}

// `gone` are controls with no value now, which the frame is told of since it adds what it is sent to what it has, as it is of
// the ones put back, which a frame just loaded still has from tweaks.json
export function sendTweaks(frame: HTMLIFrameElement | null, gone: string[] = []) {
  const none = Object.fromEntries([...gone, ...Object.keys(dropped)].map(key => [key, undefined]));
  frame?.contentWindow?.postMessage({ fenmyrTweaks: { ...none, ...current } }, '*');
}

// after each build: the controls in tweaks.json, keeping what was moved but not yet kept in this prototype. Another one's is
// let go, since two can have controls of the same names.
export async function loadKnobs(
  el: HTMLElement,
  at: { root: string; dir: string; files: string[] },
  frame: () => HTMLIFrameElement | null,
  kept: () => void,
) {
  const { root, dir, files } = at;
  const same = where?.root === root && where.dir === dir,
    before = same ? current : {},
    unkept = same ? Object.entries(knobs).filter(([key]) => made.has(key)) : [],
    back = same ? Object.keys(dropped) : [];
  where = { root, dir };
  made.clear();
  dropped = {};
  const raw = files.includes('src/tweaks.json')
    ? await Fenmyr.protoRead({ root, dir, file: 'src/tweaks.json' }).catch(() => '{}')
    : '{}';
  knobs = readKnobs(raw);
  saved = textOf(Object.fromEntries(Object.entries(knobs).map(([key, k]) => [key, k.value])));
  for (const key of back) drop(key);
  for (const [key, k] of unkept)
    if (!(key in knobs)) {
      knobs[key] = k;
      made.add(key);
    }
  current = Object.fromEntries(Object.entries(knobs).map(([key, k]) => [key, key in before ? before[key] : k.value]));
  draw(el);
  el.oninput = e => {
    const input = e.target instanceof HTMLInputElement ? e.target : null,
      key = input?.dataset.k;
    if (!input || !key) return;
    current[key] =
      input.type === 'range' ? Number(input.value) : input.type === 'checkbox' ? input.checked : input.value;
    if (input.type === 'range') setSlider(input, Number(input.value));
    sendTweaks(frame());
    const k = knobs[key],
      readout = input.closest('.kb')?.querySelector('b');
    if (k?.kind === 'number' && readout) readout.textContent = `${current[key]}${k.unit}`;
    drawActs(el);
  };
  // the colour picker Fenmyr uses everywhere, in HSL unless the person picks RGB or hex
  const pickColour = (key: string, at: DOMRect) => {
    const k = knobs[key];
    if (k?.kind !== 'colour') return;
    const set = (hex: string) => {
      current[key] = writeColour(hex, formats[key] ?? 'hsl');
      sendTweaks(frame());
      draw(el);
    };
    openColor({
      tint: true,
      title: k.label,
      hex: readColour(str(current[key], k.value)) ?? '#000000',
      presets: [],
      at: { x: at.left, y: at.bottom + 8 },
      format: {
        value: formats[key] ?? 'hsl',
        pick: f => {
          formats[key] = f;
          set(readColour(str(current[key], k.value)) ?? '#000000');
        },
      },
      apply: set,
      reset: () => {
        current[key] = k.value;
        sendTweaks(frame());
        draw(el);
      },
    });
  };
  el.onclick = async e => {
    const t = e.target instanceof HTMLElement ? e.target : null;
    if (t?.dataset.colour) return pickColour(t.dataset.colour, t.getBoundingClientRect());
    // the group stays where it is, so the pill slides to the new choice and the keyboard keeps its place
    const choice = closestTo(t, '.seg[data-k] [data-v]'),
      group = choice?.closest<HTMLElement>('.seg');
    if (choice?.dataset.v !== undefined && group?.dataset.k) {
      current[group.dataset.k] = choice.dataset.v;
      setSeg(group, choice.dataset.v);
      sendTweaks(frame());
      drawActs(el);
    }
    if (t?.classList.contains('kb-reset')) {
      const gone = [...made];
      for (const key of gone) delete knobs[key];
      made.clear();
      knobs = { ...knobs, ...dropped };
      dropped = {};
      current = { ...JSON.parse(saved) };
      sendTweaks(frame(), gone);
      draw(el);
    }
    if (t?.classList.contains('kb-keep') && where) {
      const next = Object.fromEntries(Object.entries(knobs).map(([key, k]) => [key, { ...k, value: current[key] }]));
      await Fenmyr.protoWriteTweaks({ ...where, json: JSON.stringify(next) });
      knobs = Object.fromEntries(
        Object.entries(knobs).map(([key, k]) => [key, readKnob({ ...k, value: current[key] }) ?? k]),
      );
      saved = textOf(current);
      made.clear();
      dropped = {};
      draw(el);
      kept();
    }
  };
}

// a control the frame made is put back: one that was kept is held in `dropped` until Keep or Reset
function drop(key: string) {
  const k = knobs[key];
  if (k && !made.delete(key)) dropped[key] = k;
  delete knobs[key];
  delete current[key];
}

// a custom control inside the frame moved: its value is kept with the rest. `own`: it was put back to the flow's own value, so
// there is nothing to keep of it
export function tweakFromFrame(el: HTMLElement, key: string, value: string, own = false) {
  const label = ownKnobLabel(key);
  if (own && !(key in knobs)) return;
  if (own && label !== undefined && knobs[key]?.kind === 'custom') {
    drop(key);
    draw(el);
    return;
  }
  const was = dropped[key];
  if (was) {
    knobs[key] = was;
    delete dropped[key];
  } else if (!(key in knobs) && label !== undefined) {
    knobs[key] = { kind: 'custom', label, value: undefined };
    made.add(key);
  }
  if (!(key in knobs)) return;
  try {
    current[key] = JSON.parse(value);
  } catch {
    return;
  }
  draw(el);
}
