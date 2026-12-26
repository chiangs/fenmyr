import { partWord, typesWith } from '../../shared/cardTypes.ts';
import type { CardOf } from '../../shared/model.ts';
import { COLLECTION_COLOURS } from '../cards/collection.ts';
import { COLOR_NAMES, COLORS, colorLabel } from '../core/base.ts';
import { remember } from '../core/history.ts';
import { btn, colourTrig, G, pop, redraw } from './barKit.ts';
import type { SelBarContext } from './context.ts';
import { initShapeFill, shapeFillHtml } from './fill.ts';
import { group, onBar, only, some } from './group.ts';

const FILLABLE = typesWith('fillable');

// a chip shows the colour the card gets in the theme that is on, so it follows a theme change
const chipBg = (n: string | undefined) => (n && COLORS[n] ? `var(--card-${n})` : '');

// a card's colour is the colour of its body, so it takes Fill's glyph
const colorPop = (cur: string, dots: string) => {
  const trig = colourTrig('fill', `<i class="sb-cur" style="background:${cur}"></i>`);
  return pop('color', trig, `<div class="sb-dots">${dots}</div>`, 'Colour');
};

const colorDot = (attr: string, n: string, bg: string, on: boolean) => {
  const label = colorLabel(n),
    cls = on ? 'on' : '',
    style = `--sw:${bg};background:var(--sw)`;
  return `<button data-${attr}="${n}" data-tip="${label}" aria-label="${label}"
    style="${style}" class="${cls}"></button>`;
};

const someFillable = some(c => FILLABLE.includes(c.type));

// What the Colour dropdown is for. A collection, a section and a shape are never fillable and the bar offers their own
// colours only when one of them is the only card selected, so at most one of these shows.
type Colour =
  | { kind: 'collection'; one: CardOf<'collection'> }
  | { kind: 'section'; one: CardOf<'section'> }
  | { kind: 'shape'; one: CardOf<'shape'> }
  | { kind: 'cards'; fill: NonNullable<ReturnType<typeof someFillable>> };

const colourOn = (ctx: SelBarContext): Colour | null => {
  const collection = only(ctx, 'collection'),
    section = only(ctx, 'section'),
    shape = only(ctx, 'shape'),
    fill = someFillable(ctx);
  if (collection) return { kind: 'collection', one: collection };
  if (section) return { kind: 'section', one: section };
  if (shape) return { kind: 'shape', one: shape };
  return fill && { kind: 'cards', fill };
};

const collectionHtml = (one: CardOf<'collection'>) => {
  const dots = Object.keys(COLLECTION_COLOURS)
    .map(n => colorDot('cc', n, COLLECTION_COLOURS[n]?.[0] ?? '#fff', one.color === n))
    .join('');
  return colorPop(COLLECTION_COLOURS[one.color ?? '']?.[0] || '#fff', dots);
};

const sectionHtml = (one: CardOf<'section'>) => {
  const dots = COLOR_NAMES.map(n => colorDot('sc', n, COLORS[n] ?? '', (one.color || 'white') === n)).join('');
  return colorPop(COLORS[one.color ?? ''] || '#fff', dots);
};

const cardsHtml = (fill: Extract<Colour, { kind: 'cards' }>['fill']) => {
  const [first] = fill,
    cur = fill.every(c => c.color === first.color)
      ? chipBg(first.color) || 'var(--snow)'
      : 'conic-gradient(var(--card-pink) 0 25%, var(--card-butter) 0 50%, var(--card-mint) 0 75%, var(--card-sky) 0)',
    dots = COLOR_NAMES.map(n =>
      colorDot(
        'c',
        n,
        chipBg(n),
        fill.every(c => c.color === n),
      ),
    ).join('');
  return colorPop(cur, dots);
};

const colourHtml = (t: Colour) => {
  switch (t.kind) {
    case 'collection':
      return collectionHtml(t.one);
    case 'section':
      return sectionHtml(t.one);
    case 'shape':
      return shapeFillHtml(t.one);
    case 'cards':
      return cardsHtml(t.fill);
    default: {
      const unknown: never = t;
      return unknown;
    }
  }
};

/** The card's own colour: a collection's, a section's, a shape's, or the note colours of the fillable cards. */
export const colour = group({
  on: colourOn,
  html: t => G('colour', colourHtml(t)),
  init: () => {
    onBar('cc', (cc, cs) => {
      cs[0].color = cc;
      redraw(cs);
    });
    onBar('sc', (sc, [one]) => {
      if (one.type !== 'section') return;
      remember();
      one.color = sc;
      redraw([one]);
    });
    onBar('c', (dot, cs) => {
      cs.filter(c => FILLABLE.includes(c.type)).forEach(c => {
        c.color = dot;
      });
      redraw(cs);
    });
    initShapeFill();
  },
});

export const collectionHeader = group({
  on: ctx => only(ctx, 'collection'),
  html: one => {
    const header = partWord('collection', 'head'),
      count = partWord('collection', 'count'),
      noHeader = one.head === false,
      headTip = noHeader ? `Show the ${header}` : `Hide the ${header}`,
      countTip = noHeader
        ? `Show the ${header} to count its cards`
        : one.count
          ? `Hide the ${count}`
          : `Show a ${count} of the cards`;
    return G(
      'collectionHeader',
      btn('head', 'head', headTip, one.head !== false) +
        btn('count', 'count', countTip, !!one.count && !noHeader, noHeader),
    );
  },
  init: () =>
    onBar('sb', (a, cs) => {
      const [one] = cs;
      if (a === 'head' && one.type === 'collection') {
        one.head = one.head === false;
        redraw(cs);
      }
      if (a === 'count' && one.type === 'collection' && one.head !== false) {
        remember();
        one.count = !one.count;
        redraw(cs);
      }
    }),
});
