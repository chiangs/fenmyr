// The page side of tests/buttonHover.ts: lists the buttons a scene shows, each with a key that is the same from run to run,
// and reads what one paints (its fill laid over what is behind it, its label's colour, its border and its shadow) so the
// test can read a button at rest and again with :hover forced on it. Needs installPaint first.
import type { Page } from 'playwright';
import type { Rgb } from '../../src/web/ui/color.ts';

export type Paint = {
  // the fill laid over the layers behind it, as the pixel it paints
  fill: Rgb;
  // the label's colour on that fill
  ink: Rgb;
  border: string;
  shadow: string;
  // what else a hover can change that shows: the picture's strokes and fills, an outline, a filter, a transform, a gradient, an underline
  other: string;
};
export type Button = {
  // marks the element in the page, as data-hv, so the debugger can find it
  i: number;
  // where the button is and what it says: the same in every scene that shows it
  id: string;
  // the scene it was first seen in, then its id
  key: string;
  // a label of words, one of a picture alone, or neither: only the first two have a label to read
  kind: 'text' | 'icon' | 'bare';
  rest: Paint;
};

declare global {
  interface Window {
    __hover: {
      // the buttons the page shows now whose key (without the scene) is not in `skip`, marked data-hv in document order
      collect: (scene: string, skip: string[]) => Button[];
      read: (i: number) => Paint;
      // the ids of the buttons shown now, to tell when a scene has finished drawing them
      shown: () => string;
    };
  }
}

// the preview's Compare with menu is a select that sits in a row of buttons and is drawn as one
const BUTTONS = 'button, [role=button], a.set-btn, .pv-cmp select';

export const installHoverProbe = (page: Page) =>
  page.evaluate(selector => {
    const over = (top: number[], under: number[], alpha: number): number[] =>
      under.map((u, i) => (top[i] ?? 0) * alpha + u * (1 - alpha));
    const opaque = (c: number[]) => (c[3] ?? 1) >= 1;
    // what the layers behind an element add up to: from the first opaque ancestor down to its parent
    const behind = (el: Element): number[] => {
      const layers: number[][] = [];
      for (let e = el.parentElement; e; e = e.parentElement) {
        const c = window.__paint(getComputedStyle(e).backgroundColor);
        layers.push(c);
        if (opaque(c)) break;
      }
      return layers.reverse().reduce((under, c) => over(c, under, c[3] ?? 1), [255, 255, 255]);
    };
    // a border or a shadow in any colour syntax, as the pixels it paints, so two spellings of one colour compare equal
    const COLOURS = /(?:oklch|oklab|lab|lch|hsla?|hwb|color|rgba?)\((?:[^()]|\([^()]*\))*\)/g;
    const painted = (v: string) =>
      v.replace(COLOURS, c => {
        const [r, g, b, a] = window.__paint(c);
        return `rgba(${r}, ${g}, ${b}, ${Math.round((a ?? 1) * 1000) / 1000})`;
      });
    const other = (el: Element, style: CSSStyleDeclaration) => {
      const art = el.querySelector('svg *') ?? el.querySelector('svg');
      const ink = art ? getComputedStyle(art) : null;
      return [
        style.outlineStyle === 'none' ? '' : `${style.outlineColor} ${style.outlineWidth}`,
        style.filter,
        style.transform,
        style.backgroundImage,
        style.textDecorationLine,
        ink?.stroke ?? '',
        ink?.fill ?? '',
      ].join(' | ');
    };
    const paint = (el: Element): Paint => {
      const style = getComputedStyle(el);
      const own = Number(style.opacity);
      const bg = window.__paint(style.backgroundColor);
      const under = behind(el);
      const fill = over(bg, under, (bg[3] ?? 1) * own);
      const text = window.__paint(style.color);
      const ink = over(text, fill, (text[3] ?? 1) * own);
      const edges = ['top', 'right', 'bottom', 'left'].map(s => style.getPropertyValue(`border-${s}-color`));
      return {
        fill: [fill[0] ?? 0, fill[1] ?? 0, fill[2] ?? 0],
        ink: [ink[0] ?? 0, ink[1] ?? 0, ink[2] ?? 0],
        border: painted(edges.join(' ')),
        shadow: painted(style.boxShadow),
        other: painted(other(el, style)),
      };
    };
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      if (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
      if (getComputedStyle(el).visibility !== 'visible') return false;
      for (let e: Element | null = el; e; e = e.parentElement)
        if (Number(getComputedStyle(e).opacity) <= 0) return false;
      return true;
    };
    const disabled = (el: Element) =>
      el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true' || !!el.closest('fieldset:disabled');
    const cut = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 24);
    // the nearest id is the button's own, or its closest ancestor's, so a row of the same button in two panels is told apart
    const where = (el: Element) => {
      if (el.id) return `#${el.id}`;
      const up = el.parentElement?.closest('[id]');
      return up ? up.id : '';
    };
    const keyOf = (el: Element) => {
      const classes = [...el.classList].sort().join('.');
      const words = cut(
        el.getAttribute('aria-label') ||
          el.getAttribute('data-tip') ||
          el.getAttribute('title') ||
          el.textContent ||
          '',
      );
      return [where(el), classes, words].join(' | ');
    };
    window.__hover = {
      collect(scene, skip) {
        for (const old of document.querySelectorAll('[data-hv]')) old.removeAttribute('data-hv');
        const have = new Set(skip);
        const out: Button[] = [];
        for (const el of document.querySelectorAll(selector)) {
          if (el.id === 'ghost' || !shown(el) || disabled(el)) continue;
          const key = keyOf(el);
          if (have.has(key)) continue;
          have.add(key);
          const words = (el.textContent ?? '').trim() !== '';
          const kind = words ? 'text' : el.querySelector('svg') ? 'icon' : 'bare';
          const i = out.length;
          el.setAttribute('data-hv', String(i));
          out.push({ i, id: key, key: `${scene} | ${key}`, kind, rest: paint(el) });
        }
        return out;
      },
      shown() {
        return [...document.querySelectorAll(selector)]
          .filter(el => el.id !== 'ghost' && shown(el) && !disabled(el))
          .map(keyOf)
          .join('\n');
      },
      read(i) {
        const el = document.querySelector(`[data-hv="${i}"]`);
        if (!el) throw new Error(`no marked button ${i}`);
        return paint(el);
      },
    };
  }, BUTTONS);
