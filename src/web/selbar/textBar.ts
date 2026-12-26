import type { Card } from '../../shared/model.ts';
import { renderCard } from '../canvas/render.ts';
import { selectOnly } from '../canvas/selection.ts';
import { $ } from '../core/dom.ts';
import { remember, save } from '../core/history.ts';
import { formatOn, isFormat, runFormat } from '../edit/noteKeys.ts';
import { closestTo, htmlIn, oneIn } from '../ui/dom.ts';
import { segHtml, setSeg } from '../ui/seg.ts';
import { caret, closeSbPops, G, markOnce, marks, pop, rebuildBar, redraw } from './barKit.ts';
import { fontButton, fontTargets } from './fontPop.ts';
import { group } from './group.ts';
import { selCards } from './selected.ts';
import { FS, FS_BASE, fitNote, fsPx, setFsPx, sizedCards, textSel } from './textSize.ts';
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
  return G('lists', `<div class="sb-sizes sb-style sb-align">${buttons}</div>`, 'sb-typing');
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

// B I U S stay together
function stylesHtml(sized: Card[]) {
  const typing = typedIn(sized),
    styles = STYLES.map(([k, l, t]) => {
      const on = typing ? formatOn(k) : sized.every(c => isOn(c, k)),
        cls = on ? 'on' : '',
        name = nameOf(t);
      return `<button data-ts="${k}" data-tip="${t}" aria-label="${name}" aria-pressed="${on}" class="${cls}">${l}</button>`;
    }).join('');
  return G('styles', `<div class="sb-sizes sb-style">${styles}</div>`);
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

// The Font button acts on every card the selection gives a font, the rest of the text controls on the sized ones.
export const font = group({
  on: textSel,
  html: ({ all }) => G('font', fontButton(fontTargets(all))),
});

export const styles = group({ on: textSel, html: ({ sized }) => stylesHtml(sized), init: initTextBar });

// Drawn with every note and shown only while it is typed in.
export const lists = group({
  on: ctx => {
    const t = textSel(ctx),
      one = t?.sized.length === 1 ? t.sized[0] : null;
    return one?.type === 'note' ? t : null;
  },
  html: ({ sized }) => typingFormatsHtml(!!typedIn(sized)),
});

export const align = group({ on: textSel, html: ({ sized }) => G('align', alignHtml(sized)) });

export const textSize = group({ on: textSel, html: ({ sized }) => G('textSize', sizeHtml(sized, sized[0])) });
