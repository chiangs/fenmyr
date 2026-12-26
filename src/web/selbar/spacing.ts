import type { Card } from '../../shared/model.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { renderWires } from '../canvas/wires.ts';
import { $ } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { fitText } from '../edit/text.ts';
import { closestTo, htmlIn, oneIn } from '../ui/dom.ts';
import { segHtml, setSeg } from '../ui/seg.ts';
import { setSlider, sliderHtml } from '../ui/slider.ts';
import { caret, closeSbPops, G, markOnce, pop, syncPair } from './barKit.ts';
import { group } from './group.ts';
import { selCards } from './selected.ts';
import { lhOf, lsOf, setSpacing, sizedCards, textSel } from './textSize.ts';

const CASES = [
  ['', 'Aa', 'As typed'],
  ['upper', 'AB', 'UPPERCASE'],
  ['lower', 'ab', 'lowercase'],
  ['title', 'Ab', 'Title Case'],
];

const spRow = (k: string, label: string, v: number, min: number, max: number, step: number, unit: string) => {
  const attrs = `data-sp="${k}"`,
    slide = sliderHtml({ label, min, max, step, value: v, unit, attrs });
  return `<div class="sbc-top"><span>${label}</span>${slide}<input type="number" min="${min}" max="${max}" step="${step}" value="${v}" data-spn="${k}" aria-label="${label}"><b class="sb-unit">${unit}</b></div>`;
};
type Spacing = 'lh' | 'ls';
// Tight, Normal and Airy (or Wide): Normal is the card's own default, the others a value of their own
const PRESETS: Record<Spacing, { label: string; options: [string, number | 'normal'][] }> = {
  lh: {
    label: 'Line height',
    options: [
      ['Tight', 1.1],
      ['Normal', 'normal'],
      ['Airy', 1.8],
    ],
  },
  ls: {
    label: 'Letter spacing',
    options: [
      ['Tight', -3],
      ['Normal', 'normal'],
      ['Wide', 8],
    ],
  },
};
// the preset a card's spacing is at: Normal when it has none of its own, and none of them at any other value
const presetOf = (k: Spacing, c: Card) => {
  const own = c[k] ?? 'normal',
    at = PRESETS[k].options.find(([, v]) => v === own);
  return at ? String(at[1]) : null;
};
const spChips = (k: Spacing, c: Card) =>
  segHtml({
    label: PRESETS[k].label,
    options: PRESETS[k].options.map(([text, v]) => ({ value: String(v), text })),
    value: presetOf(k, c),
    small: true,
    fill: true,
    attrs: `data-spq="${k}"`,
  });
const syncPreset = (k: Spacing) => {
  const group = oneIn($('selbar'), `[data-spq="${k}"]`),
    c = sizedCards()[0];
  if (group && c) setSeg(group, presetOf(k, c));
};

function spacingHtml(f: Card) {
  const lh = spRow('lh', 'Line height', lhOf(f), 0.8, 3, 0.05, '×'),
    lhChips = spChips('lh', f),
    ls = spRow('ls', 'Letters', lsOf(f), -10, 30, 0.5, '%'),
    lsChips = spChips('ls', f),
    cases = CASES.map(([k, g, t]) => {
      const cls = (f.tcase || '') === k ? 'on' : '';
      return `<button data-tcase="${k}" data-tip="${t}" class="${cls}"><b>${g}</b><small>${t}</small></button>`;
    }).join(''),
    icon = Icon('spacing', { cls: 'sb-l24' }),
    CARET = caret();
  return pop(
    'spacing',
    `${icon}${CARET}`,
    `<div class="sb-corners sb-spacing">${lh}${lhChips}<i class="sb-sprule"></i>${ls}${lsChips}<i class="sb-sprule"></i><div class="sbc-top"><span>Case</span></div><div class="sbc-chips sb-cases">${cases}</div></div>`,
    'Line height and letter spacing',
  );
}

function initSpacing(place: () => void) {
  $('selbar').addEventListener('input', e => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.value === '-') return;
    const p = syncPair(t, 'data-sp', 'data-spn');
    if (!p || (p.key !== 'lh' && p.key !== 'ls')) return;
    markOnce('sp');
    setSpacing(p.key, p.r.value);
    syncPreset(p.key);
  });

  $('selbar').addEventListener(
    'click',
    e => {
      const b = closestTo(e.target, '[data-tcase]');
      if (!b) return;
      e.stopImmediatePropagation();
      remember();
      sizedCards().forEach(c => {
        if (b.dataset.tcase) c.tcase = b.dataset.tcase;
        else delete c.tcase;
        renderCard(c);
        fitText(c);
      });
      htmlIn($('selbar'), '[data-tcase]').forEach(x => {
        x.classList.toggle('on', x === b);
      });
      selectOnly(selCards().map(c => c.id));
      renderWires();
      save();
    },
    true,
  );

  $('selbar').addEventListener(
    'click',
    e => {
      const b = closestTo(e.target, '[data-spq] button'),
        k = b?.closest<HTMLElement>('[data-spq]')?.dataset.spq,
        v = b?.dataset.v;
      if (!b) return;
      e.stopImmediatePropagation();
      if ((k !== 'lh' && k !== 'ls') || v === undefined) return;
      remember();
      setSpacing(k, v);
      syncPreset(k);
      const f = sizedCards()[0],
        rg = $('selbar').querySelector(`[data-sp="${k}"]`),
        nb = rg?.closest('.sbc-top')?.querySelector('[data-spn]');
      if (!f || !(rg instanceof HTMLInputElement) || !(nb instanceof HTMLInputElement)) return;
      const cur = k === 'lh' ? lhOf(f) : lsOf(f);
      rg.value = nb.value = String(cur);
      setSlider(rg, cur);
    },
    true,
  );

  $('selbar').addEventListener('keydown', e => {
    if (!closestTo(e.target, '[data-spn]')) return;
    e.stopPropagation();
    if (e.key === 'Enter') {
      closeSbPops();
      place();
    }
  });
}

/** Line height, letter spacing and case, in one dropdown, for the cards that have text of their own. */
export const spacing = group({
  on: textSel,
  html: ({ sized }) => G('spacing', spacingHtml(sized[0])),
  init: initSpacing,
});
