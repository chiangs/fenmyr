// The slider every React prototype gets: the component and its stylesheet, as text. A prototype is plain files with no
// Fenmyr tokens, so the look is written here from the same measures as the app's own slider, and a prototype colours it
// with --slider-active and --slider-rest.
import fs from 'node:fs';
import path from 'node:path';

const SLIDER_TSX = `import type { ChangeEvent, CSSProperties } from 'react';
import './slider.css';

type Props = {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  unit?: string;
  mixed?: boolean;
  disabled?: boolean;
};

// --p is how far along the track the handle sits, from 0 to 1. slider.css draws the whole slider from it.
type Place = CSSProperties & { '--p': number };

export function Slider({ label, min, max, step, value, onChange, unit = '', mixed = false, disabled = false }: Props) {
  const span = max - min;
  const along = span > 0 ? (value - min) / span : 0;
  const place: Place = { '--p': Math.min(1, Math.max(0, along)) };
  const state = mixed ? 'mixed' : undefined;
  const off = disabled ? '' : undefined;
  const spoken = mixed ? 'Mixed' : \`\${value}\${unit}\`;
  const change = (e: ChangeEvent<HTMLInputElement>) => onChange(e.currentTarget.valueAsNumber);
  return (
    <span className="slider" style={place} data-state={state} data-disabled={off}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={change}
        aria-label={label}
        aria-valuetext={spoken}
        disabled={disabled}
      />
    </span>
  );
}
`;

// Each state of the slider changes a few variables (--_thumb*), so the two engines' handle rules say it once each.
const SLIDER_CSS = `/* The slider. Colour it with --slider-active and --slider-rest, on .slider or any element around it.
   Sizes: --slider-track-h, --slider-gap, --slider-handle-w, --slider-handle-h, --slider-dot-min, --slider-dot-max.
   --slider-hover-lift is how far a hovered slider moves toward the text colour. */

/* registered so the press can be animated: the handle thins while it is held, then settles with a small wobble */
@property --_press {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}

.slider {
  --_th: var(--slider-track-h, 10px);
  --_gap: var(--slider-gap, 3px);
  --_hw: var(--slider-handle-w, 4px);
  --_hh: var(--slider-handle-h, 28px);
  --_bw: calc(var(--_hw) * 2);
  --_active: var(--slider-active, currentColor);
  --_rest: var(--slider-rest, color-mix(in oklab, currentColor 14%, transparent));
  --_lift: var(--slider-hover-lift, 6%);
  --_active-hover: color-mix(in oklab, var(--_active), currentColor var(--_lift));
  --_rest-hover: color-mix(in oklab, var(--_rest), currentColor var(--_lift));
  --_ro: min(8px, calc(var(--_th) / 2));
  --_ri: min(2px, calc(var(--_th) / 2));
  --_edge: max(0px, min(calc(var(--_hw) - .5px), calc(var(--_hw) / 2 + var(--_hw) * var(--_press, 0) / 4)));
  --v: calc(var(--p, 0) * (100% - var(--_bw)) + var(--_bw) / 2);
  --_dmin: var(--slider-dot-min, 1.5px);
  --_dmax: var(--slider-dot-max, max(var(--_dmin), calc(var(--_th) / 2 - 1.5px)));
  --_dot: calc(var(--_dmin) + (var(--_dmax) - var(--_dmin)) * var(--p, 0));
  --_thumb: var(--_active);
  --_thumb-shadow: drop-shadow(0 1px 1px rgb(0 0 0 / .22));
  --_thumb-opacity: 1;
  --_thumb-ring: none;
  position: relative;
  display: block;
  height: var(--_hh);
  min-width: 0;
  transition: --_press 220ms cubic-bezier(.34, 1.56, .64, 1);
}
.slider:has(> input:active:not(:disabled)) { --_press: 1; }

.slider::before, .slider::after {
  content: "";
  position: absolute;
  z-index: 0;
  top: calc((var(--_hh) - var(--_th)) / 2);
  height: var(--_th);
  pointer-events: none;
  transition: background-color 120ms ease, opacity 120ms ease;
}
.slider::before {
  left: 0;
  width: max(0px, calc(var(--v) - var(--_hw) / 2 - var(--_gap)));
  background-color: var(--_active);
  border-radius: var(--_ro) var(--_ri) var(--_ri) var(--_ro);
}
.slider::after {
  left: calc(var(--v) + var(--_hw) / 2 + var(--_gap));
  width: max(0px, calc(100% - var(--v) - var(--_hw) / 2 - var(--_gap)));
  background-color: var(--_rest);
  background-image: radial-gradient(circle at calc(100% - var(--_th) / 2) 50%, var(--_active) var(--_dot), transparent calc(var(--_dot) + .5px));
  border-radius: var(--_ri) var(--_ro) var(--_ro) var(--_ri);
}

.slider > input {
  -webkit-appearance: none;
  appearance: none;
  position: absolute;
  z-index: 1;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  background: transparent;
  /* a range input's own colour is grey, which would turn currentColor in the handle grey */
  color: inherit;
  outline: none;
  cursor: pointer;
}
.slider > input::-webkit-slider-runnable-track { height: 100%; border: 0; background: transparent; }
.slider > input::-moz-range-track { height: 100%; border: 0; background: transparent; }
.slider > input::-moz-range-progress { background: transparent; }
.slider > input::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  box-sizing: border-box;
  width: var(--_bw);
  height: var(--_hh);
  margin-top: 0;
  border: 0 solid transparent;
  border-left-width: var(--_edge);
  border-right-width: var(--_edge);
  border-radius: 999px;
  background-color: var(--_thumb);
  background-clip: padding-box;
  filter: var(--_thumb-shadow);
  opacity: var(--_thumb-opacity);
  outline: var(--_thumb-ring);
  outline-offset: 3px;
}
.slider > input::-moz-range-thumb {
  box-sizing: border-box;
  width: var(--_bw);
  height: var(--_hh);
  border: 0 solid transparent;
  border-left-width: var(--_edge);
  border-right-width: var(--_edge);
  border-radius: 999px;
  background-color: var(--_thumb);
  background-clip: padding-box;
  filter: var(--_thumb-shadow);
  opacity: var(--_thumb-opacity);
  outline: var(--_thumb-ring);
  outline-offset: 3px;
}

.slider:not([data-disabled]):hover::before { background-color: var(--_active-hover); }
.slider:not([data-disabled]):hover::after { background-color: var(--_rest-hover); }
.slider:not([data-state="mixed"]):has(> input:focus-visible) { --_thumb-ring: 2px solid var(--_active); }

/* mixed: the cards disagree, so there is no handle and the whole track is the inactive part */
.slider[data-state="mixed"] { --_dot: var(--_dmin); --_thumb: transparent; --_thumb-shadow: none; }
.slider[data-state="mixed"]::before { display: none; }
.slider[data-state="mixed"]::after { left: 0; width: 100%; border-radius: var(--_ro); }
.slider[data-state="mixed"]:has(> input:focus-visible)::after { outline: 2px solid var(--_active); outline-offset: 3px; }

.slider[data-disabled]::before, .slider[data-disabled]::after { opacity: .38; }
.slider[data-disabled] { --_thumb-shadow: none; --_thumb-opacity: .38; }
.slider[data-disabled] > input { cursor: default; }

@media (prefers-reduced-motion: reduce) {
  .slider, .slider::before, .slider::after { transition: none; }
}
`;

/** The files a React prototype's slider is made of, by their path in the prototype's folder. */
export const SLIDER_FILES: Record<string, string> = {
  'src/ui/Slider.tsx': SLIDER_TSX,
  'src/ui/slider.css': SLIDER_CSS,
};

/** Writes each slider file into a React prototype's folder where it is missing and leaves every file there as it is, so
 *  a prototype made before the slider gains it at its next build and a copy the builder or the person edited stays
 *  theirs. A file that can't be written is logged and doesn't stop the build. */
export function ensureSliderFiles(dir: string) {
  for (const [rel, body] of Object.entries(SLIDER_FILES)) {
    const file = path.join(dir, rel);
    if (fs.existsSync(file)) continue;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // wx, so a file that appears between the check and the write is never overwritten
      fs.writeFileSync(file, body, { flag: 'wx' });
    } catch (e) {
      console.warn(`Fenmyr couldn't write ${file}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
