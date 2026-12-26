// What tests/railFold.ts gives the page and reads from it: it pauses the fold's animations and sets their time, so no check
// depends on the machine's speed.
import assert from 'node:assert';
import type { BrowserContext, Page } from 'playwright';
import type { Board } from './launch.ts';
import { still } from './settled.ts';

export type Spots = Record<string, number[]>;
declare global {
  interface Window {
    fold: ReturnType<typeof tools>;
  }
}

// What the page is given, as a script of its own: it runs in the page, so it uses nothing from this file.
function tools() {
  const marks = new Set<string>();
  new MutationObserver(rs => {
    for (const r of rs)
      if (r.target instanceof Element) for (const c of r.target.classList) if (c.startsWith('fold-')) marks.add(c);
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  const frames = () => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  const folds = () =>
    document.getAnimations().filter(a => a instanceof CSSAnimation && a.animationName.startsWith('fold-'));
  const inTools = () => folds().filter(a => a.effect instanceof KeyframeEffect && !!a.effect.target?.closest('#tools'));
  const named = (e: Element) => `${e.id || e.localName}.${e.className}`;
  const box = (e: Element) => {
    const r = e.getBoundingClientRect();
    return [r.left, r.top, r.right, r.bottom];
  };
  // a surface is drawn by its ::after, which is all that grows; an open column's is one outline round its widgets
  const glass = (e: Element) => {
    const [l = 0, t = 0, r = 0, b = 0] = box(e),
      s = getComputedStyle(e, '::after'),
      px = (v: string) => Number.parseFloat(v) || 0;
    return [l + px(s.left), t + px(s.top), r - px(s.right), b - px(s.bottom)];
  };
  const outline = (column: Element) => {
    const widgets = [...column.querySelectorAll(':scope > :is(.box, .tray):not(.rail-pop)')],
      shown = widgets.filter(e => e.checkVisibility()),
      [first = [], last = [], room = []] = [shown[0], shown.at(-1), column].map(e => (e ? box(e) : []));
    return [first[0] ?? 0, Math.max(first[1] ?? 0, room[1] ?? 0), first[2] ?? 0, Math.min(last[3] ?? 0, room[3] ?? 0)];
  };
  const hold = (ms: number) => {
    const all = folds();
    for (const a of all) {
      a.pause();
      a.currentTime = ms;
    }
    return all.length;
  };
  return {
    hold,
    // ⌥ and the key, then the animations it starts paused at `ms` once the page has run what the press queued
    press: async (code: string, ms: number) => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, code: `Key${code}`, bubbles: true }));
      hold(0);
      await frames();
      return hold(ms);
    },
    end: () => folds().map(a => a.finish()).length,
    spots: () => {
      const out: Spots = { title: box(document.querySelector('.top') ?? document.body).slice(0, 2) };
      for (const x of ['', 'R']) {
        const rail = document.querySelector(`#rail${x}`),
          column = document.querySelector(`#side${x}`) ?? document.body;
        out[x ? 'r' : 'l'] = rail?.checkVisibility() ? glass(rail) : outline(column);
      }
      out.tools = glass(document.getElementById('tools') ?? document.body);
      for (const b of document.querySelectorAll<HTMLElement>('#tools > button'))
        if (b.checkVisibility()) out[`tool ${b.dataset.add ?? b.id}`] = box(b);
      return out;
    },
    reaches: (selector: string, x: number, y: number) => !!document.elementFromPoint(x, y)?.closest(selector),
    all: (selector: string) =>
      [...document.querySelectorAll(selector)].map(e => {
        const [l = 0, t = 0, r = 0, b = 0] = box(e),
          [x, y] = [(l + r) / 2, (t + b) / 2],
          at = document.elementFromPoint(x, y);
        return { name: named(e), x, y, hit: !!at && e.contains(at), inert: !!e.closest('[inert]') };
      }),
    // what a fold leaves behind: its classes and variables, an `inert` that is not a clash card's, a --tools-h out of place
    stray: () => {
      const marked = '[class*="fold-"], [style*="--fold-"], [inert]:not([id^="cr"])';
      const stray = [...document.querySelectorAll(marked)].map(named);
      const high = `${document.getElementById('tools')?.getBoundingClientRect().height}px`;
      if (document.body.style.getPropertyValue('--tools-h')) stray.push('--tools-h on <body>');
      if (document.getElementById('sideR')?.style.getPropertyValue('--tools-h') !== high) stray.push('--tools-h');
      return stray;
    },
    cancel: () => inTools()[0]?.cancel(),
    // the toolbar's animations after another settings change, and whether they are the ones there were
    untouched: async () => {
      const before = inTools(),
        tilt = () => document.querySelector<HTMLElement>('#settings [data-set="tilt"]')?.click();
      tilt();
      await frames();
      tilt();
      const now = inTools();
      return { n: before.length, same: now.length === before.length && before.every(a => now.includes(a)) };
    },
    pick: async (code: string | null) => {
      if (code) await window.fold.press(code, 60);
      const tool = document.querySelector<HTMLElement>('#tools [data-add="coll"]'),
        pick = document.getElementById('collPick');
      const moved = tool ? getComputedStyle(tool).translate !== 'none' : false;
      tool?.click();
      window.fold.end();
      return { moved, at: `${pick?.style.left} ${pick?.style.top}`, on: !!pick?.classList.contains('on') };
    },
    seen: () => [...marks],
    forget: () => marks.clear(),
  };
}
export const prepare = async (context: BrowserContext) =>
  void (await context.addInitScript(`window.fold = (${tools})();`));

// the first note stands under the left column, so the selection bar keeps clear of it there
const note = { type: 'note', w: 220, h: 120, r: 0, color: 'butter' };
export const board: Board = {
  id: 'b',
  name: 'Launch plan',
  cards: ['n', 'm'].map((id, i) => ({ ...note, id, x: i ? 700 : -150, y: i ? 300 : 200, title: 'A note' })),
  wires: [],
  tray: Array.from({ length: 12 }, (_, i) => ({ ...note, id: `t${i}`, x: 0, y: 0, title: `Idea ${i}` })),
  view: { x: 300, y: 160, z: 1 },
};

/** The lag run delays a change that has no transition too, which would lay out what a fold measures late (cardsAtOnce.ts). */
export async function layAtOnce(page: Page) {
  if (!process.env.FENMYR_MOTION_DELAY) return;
  const area = ['#side', '#sideR', '#rail', '#railR', '#tools', '.top'].flatMap(sel => [sel, `${sel} *`]).join(',');
  await page.addStyleTag({ content: `${area} { transition-delay: 0s !important }` });
}
export const press = (page: Page, code: string, ms = 0) =>
  page.evaluate(([c, ms]) => window.fold.press(c, ms), [code, ms] as const);
export const hold = (page: Page, ms: number) => page.evaluate(ms => window.fold.hold(ms), ms);
export const spots = (page: Page) => page.evaluate(() => window.fold.spots());
export const click = (page: Page, sel: string) =>
  page.evaluate(s => document.querySelector<HTMLElement>(s)?.click(), sel);
export const finish = async (page: Page, strict = true) => {
  await page.evaluate(() => window.fold.end());
  await still(page);
  const left = await page.evaluate(() => window.fold.stray());
  if (strict) assert.ok(!left.length, `a fold left ${left.join(' ')}`);
};
export const reset = async (page: Page) => {
  await page.keyboard.press('Escape');
  await finish(page, false);
  for (const code of ['L', 'R'])
    if (await page.evaluate(c => document.body.classList.contains(`rail-${c.toLowerCase()}`), code)) {
      await press(page, code);
      await finish(page, false);
    }
};
export const reach = (xs: number[]) => {
  const [a = 0, z = 0] = [xs[0], xs.at(-1)];
  return Math.max(Math.min(a, z) - Math.min(...xs), Math.max(...xs) - Math.max(a, z));
};
export function sameSpots(a: Spots, b: Spots, why: string) {
  const shared = Object.keys(a).filter(k => b[k]),
    off = (k: string) => Math.max(...(a[k] ?? []).map((v, i) => Math.abs(v - (b[k]?.[i] ?? 0)))),
    [worst = ''] = [...shared].sort((x, y) => off(y) - off(x));
  assert.ok(shared.length >= 10, `${why}: only ${shared.length} places to compare`);
  assert.ok(off(worst) <= 1, `${why}: ${worst} is ${off(worst).toFixed(2)} px off`);
}
