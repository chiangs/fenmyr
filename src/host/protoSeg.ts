// The segmented control every React prototype gets: the component and its stylesheet, as text. A prototype is plain
// files with no Fenmyr tokens, so the look is written here from the same measures as the app's own control, and a
// prototype colours it with --seg-track, --seg-active, --seg-ink and --seg-on-ink.

const SEG_TSX = `import { useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import './seg.css';

type Option = { value: string; label: string };

type Props = {
  label: string;
  options: Option[];
  value: string | null;
  onChange: (value: string) => void;
  small?: boolean;
  disabled?: boolean;
};

// How far the pill may overshoot its place, whatever the distance it travels.
const OVERSHOOT_PX = 4;

// A spring's curve as a CSS linear() easing that reaches \`peak\` (1.08 is 8% past the end) and settles.
function springEase(peak: number): string {
  const over = Math.min(Math.max(peak - 1, 0), 0.99);
  const zeta = over <= 0 ? 1 : -Math.log(over) / Math.sqrt(Math.PI ** 2 + Math.log(over) ** 2);
  const under = zeta < 1;
  const root = Math.sqrt(Math.max(1 - zeta * zeta, 0));
  const envelope = (w: number) => (under ? Math.exp(-zeta * w) / root : Math.exp(-w) * (1 + w));
  let lo = 0.1;
  let hi = 200;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (envelope(mid) > 0.002) lo = mid;
    else hi = mid;
  }
  const at = (t: number) =>
    under
      ? 1 - Math.exp(-zeta * hi * t) * (Math.cos(hi * root * t) + (zeta / root) * Math.sin(hi * root * t))
      : 1 - Math.exp(-hi * t) * (1 + hi * t);
  const points: string[] = [];
  for (let i = 0; i <= 40; i++) points.push(i === 0 ? '0' : i === 40 ? '1' : at(i / 40).toFixed(3));
  return 'linear(' + points.join(', ') + ')';
}

// Puts the pill under the chosen button. The pill is the group's ::before, so this is two lengths. It moves with a
// transition, except the first time and when \`still\` says the buttons themselves changed size (a font loading, a
// resize), when it just goes there.
function place(group: HTMLElement, still: boolean) {
  const chosen = group.querySelector<HTMLElement>('[aria-checked="true"]');
  if (!chosen) return;
  const x = chosen.offsetLeft;
  const was = parseFloat(group.style.getPropertyValue('--_x'));
  const first = Number.isNaN(was);
  const jump = still || first;
  if (jump) group.dataset.still = '';
  const distance = first ? 0 : Math.abs(x - was);
  if (distance > 0) group.style.setProperty('--_ease', springEase(1 + Math.min(0.08, OVERSHOOT_PX / distance)));
  group.style.setProperty('--_x', x + 'px');
  group.style.setProperty('--_w', chosen.offsetWidth + 'px');
  if (jump) requestAnimationFrame(() => requestAnimationFrame(() => delete group.dataset.still));
}

export function Seg({ label, options, value, onChange, small = false, disabled = false }: Props) {
  const group = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (group.current && value !== null) place(group.current, false);
  }, [value, options]);

  // the buttons, not the group: a group stretched to its column keeps its size when a font loads and the buttons don't
  useLayoutEffect(() => {
    const g = group.current;
    if (!g) return;
    const watcher = new ResizeObserver(() => place(g, true));
    for (const b of g.querySelectorAll('button')) watcher.observe(b);
    return () => watcher.disconnect();
  }, [options]);

  const step = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...e.currentTarget.querySelectorAll('button')];
    const here = buttons.findIndex(b => b === document.activeElement);
    const last = buttons.length - 1;
    const moves: Record<string, number> = { ArrowRight: here + 1, ArrowLeft: here - 1, Home: 0, End: last };
    const target = moves[e.key];
    if (disabled || here < 0 || target === undefined) return;
    e.preventDefault();
    const next = (target + last + 1) % (last + 1);
    buttons[next]?.focus();
    const option = options[next];
    if (option) onChange(option.value);
  };

  const chosen = options.findIndex(o => o.value === value);
  return (
    <div
      className={small ? 'seg sm' : 'seg'}
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      data-empty={value === null ? '' : undefined}
      ref={group}
      onKeyDown={step}
    >
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={i === Math.max(chosen, 0) ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
`;

const SEG_CSS = `/* The segmented control. Colour it with --seg-track (behind), --seg-active (the pill), --seg-ink (the options) and
   --seg-on-ink (the chosen one), on .seg or any element around it. --seg-r is the corner radius and --seg-pad the gap
   between the track's edge and the pill. */

.seg {
  --_r: var(--seg-r, 12px);
  --_pad: var(--seg-pad, 3px);
  --_track: var(--seg-track, color-mix(in oklab, currentColor 8%, transparent));
  --_active: var(--seg-active, color-mix(in oklab, currentColor 18%, transparent));
  --_ink: var(--seg-ink, color-mix(in oklab, currentColor 62%, transparent));
  --_on: var(--seg-on-ink, currentColor);
  --_dur: 260ms;
  --_spring: linear(0, 0.03, 0.106, 0.212, 0.333, 0.459, 0.58, 0.691, 0.79, 0.873, 0.94, 0.992, 1.03, 1.056, 1.072, 1.079, 1.08, 1.076, 1.069, 1.06, 1.05, 1.04, 1.03, 1.022, 1.014, 1.008, 1.003, 0.999, 0.997, 0.995, 0.994, 0.994, 0.994, 0.994, 0.995, 0.996, 0.996, 0.997, 0.998, 0.998, 1);
  --_size: linear(0, 0.045, 0.144, 0.264, 0.385, 0.496, 0.594, 0.677, 0.745, 0.801, 0.845, 0.881, 0.908, 0.93, 0.947, 0.96, 0.969, 0.977, 0.983, 0.987, 0.99, 0.993, 0.995, 0.996, 1);
  --_x: 0px;
  --_w: 0px;
  position: relative;
  isolation: isolate;
  display: inline-flex;
  flex: none;
  padding: var(--_pad);
  border-radius: var(--_r);
  corner-shape: squircle;
  background: var(--_track);
  overflow: clip;
}

/* the pill: placed by --_x and --_w from the chosen button. Its width can't be a scale, which would stretch the corners. */
.seg::before {
  content: "";
  position: absolute;
  z-index: 0;
  left: 0;
  top: var(--_pad);
  bottom: var(--_pad);
  width: var(--_w);
  translate: var(--_x) 0;
  border-radius: calc(var(--_r) - var(--_pad));
  corner-shape: squircle;
  background: var(--_active);
  transition: translate var(--_dur) var(--_ease, var(--_spring)), width var(--_dur) var(--_size), background-color 200ms;
}
.seg[data-still]::before { transition: none; }
.seg[data-empty]::before { display: none; }

.seg button {
  position: relative;
  z-index: 1;
  flex: none;
  min-width: auto;
  padding: 7px 12px;
  border: 0;
  border-radius: calc(var(--_r) - var(--_pad));
  corner-shape: squircle;
  background: none;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  color: var(--_ink);
  white-space: nowrap;
  cursor: pointer;
  transition: color 200ms, background-color 200ms;
}
.seg button[aria-checked="true"] { color: var(--_on); }
.seg button:not([aria-checked="true"]):not(:disabled):hover { background: color-mix(in oklab, currentColor 6%, transparent); }
.seg button:focus-visible { outline: 3px solid var(--_on); outline-offset: 2px; }
.seg.sm button { padding: 5px 9px; font-size: 11.5px; }

.seg[aria-disabled="true"] { opacity: .5; }
.seg button:disabled { cursor: default; }

@media (prefers-reduced-motion: reduce) {
  .seg::before, .seg button { transition: none; }
}
`;

/** The files a React prototype's segmented control is made of, by their path in the prototype's folder. */
export const SEG_FILES: Record<string, string> = {
  'src/ui/Seg.tsx': SEG_TSX,
  'src/ui/seg.css': SEG_CSS,
};
