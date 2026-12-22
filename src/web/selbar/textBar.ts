import type { Card } from '../../shared/model.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { renderWires } from '../canvas/wires.ts';
import { $ } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { formatOn, isFormat, runFormat } from '../edit/noteKeys.ts';
import { fitText } from '../edit/text.ts';
import { closestTo, htmlIn, oneIn } from '../ui/dom.ts';
import { segHtml, setSeg } from '../ui/seg.ts';
import { setSlider, sliderHtml } from '../ui/slider.ts';
import { caret, closeSbPops, G, markOnce, marks, pop, rebuildBar, redraw, syncPair } from './barKit.ts';
import { fontButton, fontTargets } from './fontPop.ts';
import { cards, group, some } from './group.ts';
import { selCards } from './selected.ts';
import { FS, FS_BASE, fitNote, fsPx, lhOf, lsOf, SIZED, setFsPx, setSpacing, sizedCards } from './textSize.ts';
import { backToNote, editedNoteBody } from './typingFocus.ts';

type Style = 'bold' | 'italic' | 'under' | 'strike';
const STYLES: [Style, string, string][] = [
  ['bold', '<b>B</b>', 'Bold · ⌘B'],
  ['italic', '<i>I</i>', 'Italic · ⌘I'],
  ['under', '<u>U</u>', 'Underline · ⌘U'],
  ['strike', '<s>S</s>', 'Strikethrough'],
];
const TYPING_FORMATS = [
  ['bullets', 'bullets', 'Bulleted list · ⇧⌘8'],
  ['numbered', 'numbered', 'Numbered list · ⇧⌘7'],
  ['clear', 'clear-format', 'Clear formatting · ⌘\\'],
] as const;
const ALIGNS = [
  ['left', 'Align left'],
  ['center', 'Centre'],
  ['right', 'Align right'],
] as const;
const SZ: Record<string, string> = { s: 'Small', m: 'Medium', l: 'Large', xl: 'Extra large' };
const CASES = [
  ['', 'Aa', 'As typed'],
  ['upper', 'AB', 'UPPERCASE'],
  ['lower', 'ab', 'lowercase'],
  ['title', 'Ab', 'Title Case'],
];

// bold is on by default for titles and collection names, off for everything else
const isOn = (c: Card, k: Style) => c[k] ?? (k === 'bold' && ['bigTitle', 'collection'].includes(c.type));
const isStyle = (k: string | undefined): k is Style =>
  k === 'bold' || k === 'italic' || k === 'under' || k === 'strike';

// the same value on every card, or '' when they differ
const shared = (cs: Card[], of: (c: Card) => string) => {
  const v = cs[0] ? of(cs[0]) : '';
  return cs.every(c => of(c) === v) ? v : '';
};

function sizeHtml(sized: Card[], first: Card) {
  const cur = shared(sized, c => String(c.fs || 'm')),
    px = shared(sized, c => String(fsPx(c))),
    shown = px || 'Size',
    list = Object.entries(SZ)
      .map(([z, n]) => {
        const cls = cur === z ? 'on' : '',
          size = Math.round((FS_BASE[first.type] || 15) * (FS[z] ?? 1));
        return `<button data-fs="${z}" class="sz-${z} ${cls}"><b>Aa</b><span>${n}</span><em>${size}</em></button>`;
      })
      .join(''),
    CARET = caret();
  return pop(
    'size',
    `<b>${shown}</b>${CARET}`,
    `<div class="sb-fsbox"><div class="sbc-top sb-fsrow"><span>Size</span><button class="sb-fsstep" data-fsstep="-1" data-tip="Smaller (⇧ for 10)">−</button><input type="number" min="6" max="400" step="1" value="${px}" placeholder="–" data-fsnum aria-label="Text size in pixels"><span class="sb-fspx">px</span><button class="sb-fsstep" data-fsstep="1" data-tip="Bigger (⇧ for 10)">+</button></div><div class="sb-sizelist">${list}</div></div>`,
    'Text size',
  );
}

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

const typedIn = (sized: Card[]) => {
  const body = editedNoteBody();
  return sized.length === 1 && body?.closest('.card')?.getAttribute('data-id') === sized[0]?.id ? body : null;
};

// The tooltip's words before its shortcut. The tooltip itself moves out of title on hover, so it can't be the name.
const nameOf = (tip: string) => tip.split(' · ')[0] ?? tip;

// Drawn with every note and shown only while it is typed in, so starting to type doesn't rebuild the bar.
function typingFormatsHtml(typing: boolean) {
  const buttons = TYPING_FORMATS.map(([k, icon, t]) => {
    const on = typing && formatOn(k),
      cls = on ? 'on' : '',
      pressed = k === 'clear' ? '' : ` aria-pressed="${on}"`,
      name = nameOf(t),
      svg = Icon(icon);
    return `<button data-fmt="${k}" data-tip="${t}" aria-label="${name}"${pressed} class="${cls}">${svg}</button>`;
  }).join('');
  return `<span class="sb-g sb-typing" data-fold="1"><div class="sb-sizes sb-style sb-align">${buttons}</div></span>`;
}

// left, centre or right: one choice of three, so the segmented control, its pill sliding in the bar it keeps
const alignOf = (cs: Card[]) => shared(cs, c => c.align || 'left') || null;
const alignHtml = (sized: Card[]) =>
  segHtml({
    label: 'Alignment',
    options: ALIGNS.map(([value, text]) => ({ value, text, icon: Icon(`text-${value}`) })),
    value: alignOf(sized),
    attrs: 'data-al',
  });

/** Keeps the alignment on the cards' own through an undo or Myra's edits, as a new alignment no longer draws the bar
 *  again. */
export function syncAlign(bar: HTMLElement) {
  const group = oneIn(bar, '[data-al]'),
    al = alignOf(sizedCards());
  if (group && group.querySelector<HTMLElement>('button.on')?.dataset.v !== (al ?? undefined)) setSeg(group, al);
}

// the text controls for notes, titles, checklists, shapes and collections
function textBarHtml({ sized, all }: { sized: [Card, ...Card[]]; all: Card[] }) {
  const first = sized[0],
    typing = typedIn(sized),
    styles = STYLES.map(([k, l, t]) => {
      const on = typing ? formatOn(k) : sized.every(c => isOn(c, k)),
        cls = on ? 'on' : '',
        name = nameOf(t);
      return `<button data-ts="${k}" data-tip="${t}" aria-label="${name}" aria-pressed="${on}" class="${cls}">${l}</button>`;
    }).join(''),
    aligns = alignHtml(sized),
    font = fontButton(fontTargets(all)),
    sep = `<span class="sb-sep"></span>`;
  return (
    G(1, `${sep}<div class="sb-sizes sb-style">${styles}</div>`) + // B I U S stay together
    (sized.length === 1 && first.type === 'note' ? typingFormatsHtml(!!typing) : '') +
    G(1, aligns) +
    G(5, sep + font) +
    G(4, sep + sizeHtml(sized, first)) +
    G(6, spacingHtml(first))
  );
}

const stepSize = (from: number, by: number) => String(Math.max(6, Math.min(400, from + by)));

function keepTypingFocus(e: MouseEvent) {
  if (editedNoteBody() && closestTo(e.target, '[data-ts], [data-fmt], [data-pop]')) e.preventDefault();
}

// what the caret has while a note is typed in, and the card's own styles otherwise
export function syncTypingFormats() {
  const typing = !!editedNoteBody(),
    cards = sizedCards();
  htmlIn($('selbar'), '[data-ts], [data-fmt]').forEach(b => {
    const f = b.dataset.ts ?? b.dataset.fmt;
    if (!isFormat(f)) return;
    const on = typing ? formatOn(f) : isStyle(f) && cards.every(c => isOn(c, f));
    b.classList.toggle('on', on);
    if (b.hasAttribute('aria-pressed')) b.ariaPressed = String(on);
  });
}

function initTextBar(place: () => void) {
  $('selbar').addEventListener('mousedown', keepTypingFocus);
  document.addEventListener('selectionchange', () => {
    if (editedNoteBody()) syncTypingFormats();
  });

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

  $('selbar').addEventListener('input', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.matches('[data-fsnum]') || !t.value) return;
    markOnce('fs');
    setFsPx(t.value);
  });

  $('selbar').addEventListener(
    'click',
    e => {
      const step = closestTo(e.target, '[data-fsstep]')?.dataset.fsstep;
      if (!step) return;
      e.stopImmediatePropagation();
      const inp = $('selbar').querySelector('[data-fsnum]'),
        first = sizedCards()[0];
      if (!(inp instanceof HTMLInputElement)) return;
      const cur = +inp.value || (first ? fsPx(first) : 15);
      markOnce('fs');
      inp.value = stepSize(cur, +step * (e.shiftKey ? 10 : 1));
      setFsPx(inp.value);
    },
    true,
  );

  $('selbar').addEventListener('keydown', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.matches('[data-fsnum]')) return;
    e.stopPropagation();
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      markOnce('fs');
      t.value = stepSize(+t.value || 15, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
      setFsPx(t.value);
    }
    if (e.key === 'Enter') {
      setFsPx(t.value);
      marks.fs = false;
      closeSbPops();
      rebuildBar();
      place();
    }
  });

  $('selbar').addEventListener(
    'click',
    e => {
      const b = closestTo(e.target, '[data-al] button'),
        al = b?.dataset.v;
      if (!b || !al) return;
      e.stopImmediatePropagation();
      remember();
      sizedCards().forEach(c => {
        if (al === 'left') delete c.align;
        else c.align = al;
        renderCard(c);
      });
      selectOnly(selCards().map(c => c.id));
      syncAlign($('selbar'));
      save();
    },
    true,
  );

  // bold, italic, underline and strikethrough; the named sizes
  $('selbar').addEventListener('click', e => {
    const body = editedNoteBody(),
      word = closestTo(e.target, '[data-ts], [data-fmt]'),
      format = word?.dataset.ts ?? word?.dataset.fmt;
    if (body && isFormat(format)) {
      backToNote();
      runFormat(body, format);
      syncTypingFormats();
      return;
    }
    const list = sizedCards(),
      ts = closestTo(e.target, '[data-ts]')?.dataset.ts,
      fs = closestTo(e.target, '[data-fs]')?.dataset.fs;
    if (isStyle(ts)) {
      const to = !list.every(c => isOn(c, ts));
      list.forEach(c => {
        c[ts] = to;
      });
      redraw(selCards());
    }
    if (fs) {
      list.forEach(c => {
        if (fs === 'm') delete c.fs;
        else c.fs = fs;
        fitNote(c);
      });
      redraw(selCards());
    }
  });
}

const someSized = some(c => SIZED.includes(c.type));
// the text controls show for the sized cards, and the Font button acts on every card the selection gives a font
export const text = group({
  on: ctx => {
    const sized = someSized(ctx);
    return sized && { sized, all: cards(ctx) ?? sized };
  },
  html: textBarHtml,
  init: initTextBar,
});
