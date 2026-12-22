import { partWord, typesWith } from '../../shared/cardTypes.ts';
import { COLLECTION_COLOURS } from '../cards/collection.ts';
import { COLOR_NAMES, COLORS, colorLabel } from '../core/base.ts';
import { remember } from '../core/history.ts';
import { btn, colourTrig, G, pop, redraw, SEP } from './barKit.ts';
import { group, onBar, only, some } from './group.ts';

const FILLABLE = typesWith('fillable');

// a chip shows the colour the card gets in the theme that is on, so it follows a theme change
const chipBg = (n: string | undefined) => (n && COLORS[n] ? `var(--card-${n})` : '');

// a card's colour is the colour of its body, so it takes Fill's glyph
export const colorPop = (cur: string, dots: string) => {
  const trig = colourTrig('fill', `<i class="sb-cur" style="background:${cur}"></i>`);
  return pop('color', trig, `<div class="sb-dots">${dots}</div>`, 'Colour');
};

export const colorDot = (attr: string, n: string, bg: string, on: boolean) => {
  const label = colorLabel(n),
    cls = on ? 'on' : '',
    style = `--sw:${bg};background:var(--sw)`;
  return `<button data-${attr}="${n}" data-tip="${label}" aria-label="${label}"
    style="${style}" class="${cls}"></button>`;
};

export const collectionColours = group({
  on: ctx => only(ctx, 'collection'),
  html: one => {
    const dots = Object.keys(COLLECTION_COLOURS)
        .map(n => colorDot('cc', n, COLLECTION_COLOURS[n]?.[0] ?? '#fff', one.color === n))
        .join(''),
      header = partWord('collection', 'head'),
      count = partWord('collection', 'count'),
      noHeader = one.head === false,
      headTip = noHeader ? `Show the ${header}` : `Hide the ${header}`,
      countTip = noHeader
        ? `Show the ${header} to count its cards`
        : one.count
          ? `Hide the ${count}`
          : `Show a ${count} of the cards`;
    return (
      G(2, colorPop(COLLECTION_COLOURS[one.color ?? '']?.[0] || '#fff', dots) + SEP) +
      btn('head', 'head', headTip, one.head !== false) +
      btn('count', 'count', countTip, !!one.count && !noHeader, noHeader)
    );
  },
  init: () => {
    onBar('cc', (cc, cs) => {
      cs[0].color = cc;
      redraw(cs);
    });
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
    });
  },
});

export const noteColours = group({
  on: some(c => FILLABLE.includes(c.type)),
  html: fill => {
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
    return G(2, colorPop(cur, dots) + SEP);
  },
  init: () =>
    onBar('c', (dot, cs) => {
      cs.filter(c => FILLABLE.includes(c.type)).forEach(c => {
        c.color = dot;
      });
      redraw(cs);
    }),
});
