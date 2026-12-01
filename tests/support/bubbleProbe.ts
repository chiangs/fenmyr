// The page side of tests/myraBubble.ts: window.__bubble.measure reads a shown bubble of hers, piece by piece, as pixels on
// what is behind each piece, and clicks Settings' own controls (el.click() works with Settings closed) so every change
// goes the way a person's click does. Needs installPaint first.
import type { Page } from 'playwright';

// what a measurement reads from the page: a colour on what is behind it, and the least it may be (WCAG)
export type Row = { what: string; fg: string; bg: string; kind: 'text' | 'dots' };
export type Snap = { colour: string; calm: string; light: string; bubble: string; yours: string | null; rows: Row[] };
declare global {
  interface Window {
    __bubble: {
      // every colour she can wear at each calm level, measured at once so a bubble that goes away can't be caught between
      measure: (scope: 'chat' | 'dock', colours: string[], calms: string[]) => Promise<Snap[]>;
    };
  }
}

// the page side: reads a shown bubble's colours as pixels, on what is behind each piece, and clicks Settings' own
// controls (el.click() works with Settings closed) so every change goes the way a person's click does
export const installBubbleProbe = (page: Page) =>
  page.evaluate(() => {
    const over = (top: number[], under: number[], alpha: number) =>
      under.map((u, i) => (top[i] ?? 0) * alpha + u * (1 - alpha));
    const hex = (c: number[]) =>
      `#${c
        .slice(0, 3)
        .map(v => Math.round(v).toString(16).padStart(2, '0'))
        .join('')}`;
    // the layers behind an element, from the first opaque one down to the element's own fill
    const behind = (el: Element) => {
      const layers: number[][] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = window.__paint(getComputedStyle(e).backgroundColor);
        layers.push(c);
        if ((c[3] ?? 0) >= 1) break;
      }
      return layers.reverse().reduce((under, c) => over(c, under, c[3] ?? 1), [255, 255, 255]);
    };
    const opacityTo = (el: Element, scope: Element) => {
      let o = 1;
      for (let e: Element | null = el; e && e !== scope; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
      return o;
    };
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const label = (el: Element) => {
      const t = (el.textContent ?? '').trim().slice(0, 18);
      return `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).trim().replace(/\s+/g, '.')}` : ''} "${t}"`;
    };
    const pieces = (scope: Element): Row[] => {
      const bg = behind(scope),
        rows: Row[] = [];
      const text = (el: Element, on: number[]) => {
        const c = window.__paint(getComputedStyle(el).color),
          o = (c[3] ?? 1) * opacityTo(el, scope);
        rows.push({ what: label(el), fg: hex(over(c, on, o)), bg: hex(on), kind: 'text' });
      };
      text(scope, bg);
      for (const el of scope.querySelectorAll(
        'small, .m-link, code, .m-summary b, .m-summary li, .m-sources b, .m-acts button',
      ))
        if (shown(el)) text(el, behind(el));
      for (const i of scope.querySelectorAll('.typing i')) {
        const c = window.__paint(getComputedStyle(i).backgroundColor);
        rows.push({ what: label(i), fg: hex(over(c, bg, c[3] ?? 1)), bg: hex(bg), kind: 'dots' });
      }
      return rows;
    };
    const click = (sel: string) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) throw new Error(`no ${sel}`);
      el.click();
    };
    window.__bubble = {
      async measure(scope, colours, calms) {
        const hers = () =>
            scope === 'dock'
              ? document.querySelector('#mBubble.on')
              : ([...document.querySelectorAll('#mcList .mc-msg.myra:not(.typing)')].find(m =>
                  (m.textContent ?? '').includes('In my words'),
                ) ?? null),
          dots = document.createElement('div');
        dots.className = 'mc-msg myra typing';
        dots.innerHTML = '<i></i><i></i><i></i>';
        const out: Snap[] = [];
        for (const calm of calms) {
          click(`[data-seg="myraCalm"] [data-v="${calm}"]`);
          for (const colour of colours) {
            click(`#myraColors [data-mc="${colour}"]`);
            // applySettings paints the colours in a microtask, so the page is read after it
            await new Promise<void>(done => queueMicrotask(done));
            // a change of settings can draw the chat's list again, which takes the dots with it
            if (scope === 'chat' && !dots.isConnected) document.getElementById('mcList')?.append(dots);
            const bubble = hers();
            if (!bubble) throw new Error(`no bubble of hers in the ${scope}`);
            const mine = document.querySelector('#mcList .mc-msg.me'),
              light = getComputedStyle(document.body).getPropertyValue('--myra-light').trim(),
              own = window.__paint(getComputedStyle(bubble).backgroundColor),
              rows = pieces(bubble);
            if (scope === 'chat') rows.push(...pieces(dots));
            out.push({
              colour,
              calm,
              light: hex(window.__paint(light)),
              bubble: own[3] === 1 ? hex(own) : `translucent ${own.join()}`,
              yours: mine && scope === 'chat' ? hex(behind(mine)) : null,
              rows,
            });
          }
        }
        dots.remove();
        return out;
      },
    };
    // a colour that fades after a change would be measured half-way between the two
    const style = document.createElement('style');
    style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
    document.head.append(style);
  });
