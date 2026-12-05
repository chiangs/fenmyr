// What a window of idle time is counted with, for tests/idleScenes.ts: the page's rAF callbacks and timer callbacks that
// run while a window is open, each by the place in the app's source that asked for it, and what is still moving on
// the page when it closes (CSS and script animations that never end, SVG animations that are not paused).
import fs from 'node:fs';
import { SourceMap } from 'node:module';
import path from 'node:path';
import type { BrowserContext, Page } from 'playwright';
import { ROOT } from './launch.ts';

type Where = Record<string, number>;
type Stats = { on: boolean; raf: Where; timers: Where; last: number };
declare global {
  interface Window {
    idleCounts: Stats;
  }
}

type Moving = { animations: string[]; svg: string[] };
type Counted = { raf: Where; timers: Where } & Moving;

// a call made before the window opened, which can't be told from where it was made
const BEFORE = '(asked before the window opened)';

// Runs in the page before any of its own script, and wraps the calls that keep a page awake. A window counts from
// open() to close(); outside one the wrappers only note when the last frame ran.
function wrap(before: string) {
  const stats: Stats = { on: false, raf: {}, timers: {}, last: 0 };
  window.idleCounts = stats;
  // the two frames of the caller, below this and the wrapper that called it
  const site = () =>
    (new Error().stack ?? '')
      .split('\n')
      .slice(3, 5)
      .map(line => line.trim())
      .join('\n');
  const count = (kind: Where, where: string) => {
    if (stats.on) kind[where] = (kind[where] ?? 0) + 1;
  };
  const request = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = cb => {
    const where = stats.on ? site() : before;
    return request(t => {
      stats.last = performance.now();
      count(stats.raf, where);
      cb(t);
    });
  };
  // each timer is counted where it was set, every time it fires. defineProperty, since @types/node gives setTimeout members
  // that a function of the page's does not have
  const timers = {
    setTimeout: window.setTimeout.bind(window),
    setInterval: window.setInterval.bind(window),
  };
  for (const name of ['setTimeout', 'setInterval'] as const) {
    Object.defineProperty(window, name, {
      configurable: true,
      writable: true,
      value: (handler: TimerHandler, ms?: number, ...args: unknown[]) => {
        if (typeof handler !== 'function') return timers[name](handler, ms, ...args);
        const where = site();
        return timers[name](() => {
          count(stats.timers, where);
          handler(...args);
        }, ms);
      },
    });
  }
}

/** Wraps the page's rAF, setTimeout and setInterval from before its own script runs. Reload the page after it. */
export const install = (context: BrowserContext) => context.addInitScript(wrap, BEFORE);

/** Starts counting from nothing. */
export const open = (page: Page) =>
  page.evaluate(() => {
    const s = window.idleCounts;
    s.raf = {};
    s.timers = {};
    s.on = true;
  });

// Reads what is moving. An animation counts when it never ends and is on something drawn; SVG when an animation in it
// repeats forever and nothing has paused them.
function moving(): Moving {
  const name = (e: Element, pseudo: string | null) =>
    `${e.localName}${e.id ? `#${e.id}` : ''}${[...e.classList].map(c => `.${c}`).join('')}${pseudo ?? ''}`;
  const animations = document.getAnimations().flatMap(a => {
    const effect = a.effect;
    const target = effect instanceof KeyframeEffect ? effect.target : null;
    if (a.playState !== 'running' || effect?.getComputedTiming().iterations !== Infinity) return [];
    if (!target?.getClientRects().length) return [];
    const called = a instanceof CSSAnimation ? a.animationName : 'a script animation';
    return [`${called} on ${name(target, effect instanceof KeyframeEffect ? effect.pseudoElement : null)}`];
  });
  const svg = [...document.querySelectorAll('svg')]
    .filter(
      s => s.querySelector('[repeatCount="indefinite"]') && !s.animationsPaused() && s.getClientRects().length > 0,
    )
    .map(s => name(s.parentElement?.closest('[class], [id]') ?? s, null));
  return { animations: [...new Set(animations)].sort(), svg: [...new Set(svg)].sort() };
}

/** Stops counting and gives what ran while it was open and what is moving now. */
export async function close(page: Page): Promise<Counted> {
  const ran = await page.evaluate(() => {
    const s = window.idleCounts;
    s.on = false;
    return { raf: { ...s.raf }, timers: { ...s.timers } };
  });
  return { ...ran, ...(await page.evaluate(moving)) };
}

/**
 * Waits until no rAF callback has run for `ms`, for what a change sets going to have run its course. It lets two frames
 * pass first, so the callbacks that the change asked for are not still to come when the wait begins.
 */
export async function quiet(page: Page, ms: number, timeout: number) {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.waitForFunction(ms => performance.now() - window.idleCounts.last > ms, ms, { polling: 50, timeout });
}

let map: SourceMap | undefined;
const sourceMap = () => {
  map ??= new SourceMap(JSON.parse(fs.readFileSync(path.join(ROOT, 'web/dist/app.js.map'), 'utf8')));
  return map;
};

/** A stack of two frames in web/dist/app.js, said as the lines of source they come from. */
export function sourceOf(stack: string): string {
  if (stack === BEFORE) return stack;
  const lines = stack.split('\n').flatMap(frame => {
    const at = /app\.js:(\d+):(\d+)\)?$/.exec(frame);
    if (!at) return [];
    const origin = sourceMap().findOrigin(Number(at[1]), Number(at[2]));
    if (!('fileName' in origin)) return [];
    return [`${origin.fileName.replace(/^(\.\.\/)+/, '')}:${origin.lineNumber}`];
  });
  return lines.join(' < ') || stack.replace(/\s+/g, ' ');
}
