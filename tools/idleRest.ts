// How tools/idle-probe.ts counts the page's frames, and how it waits for them to stop before it counts. Going away wakes
// the app's frame loop for half a second (src/web/ui/away.ts), and a count that starts inside that reads as a window
// that keeps waking.
import { setTimeout as sleep } from 'node:timers/promises';
import type { BrowserContext, Page } from 'playwright';

// last is the page's performance.now() at the latest rAF callback, 0 when there has been none
type Counts = { raf: number; last: number; sites: Record<string, number>; draws: Record<string, number> };
declare global {
  interface Window {
    __idleProbe: Counts;
  }
}

/** Counts the page's rAF callbacks and canvas draws from before any of its own script runs. Reload the page after it. */
export async function countFrames(context: BrowserContext) {
  await context.addInitScript(() => {
    const counts: Counts = { raf: 0, last: 0, sites: {}, draws: {} };
    window.__idleProbe = counts;
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => {
      const site = (new Error().stack ?? '')
        .split('\n')
        .slice(2, 4)
        .map(l =>
          l
            .trim()
            .replace(/^at /, '')
            .replace(/\(?file:.*\/web\//, '('),
        )
        .join(' < ');
      counts.sites[site] = (counts.sites[site] ?? 0) + 1;
      return request(t => {
        counts.raf++;
        counts.last = performance.now();
        cb(t);
      });
    };
    const ctx = CanvasRenderingContext2D.prototype;
    for (const name of ['fillRect', 'clearRect', 'drawImage'] as const) {
      const real: (...a: never[]) => void = ctx[name];
      ctx[name] = function (this: CanvasRenderingContext2D, ...a: never[]) {
        const id = this.canvas.id || this.canvas.className || '(anon)';
        counts.draws[id] = (counts.draws[id] ?? 0) + 1;
        return real.apply(this, a);
      };
    }
  });
}

/**
 * Waits until the page has run no rAF callback for `quietMs`, or until `limitMs` has passed, and says which. It polls on
 * a timer of Node's, since a poll made in a frame would be a callback of its own. The quiet time starts no earlier than
 * the wait, so a callback that was asked for just before it is seen.
 */
export async function untilFramesStop(
  page: Page,
  { quietMs = 1000, limitMs = 8000 } = {},
): Promise<{ stopped: boolean; waitedMs: number }> {
  const started = performance.now();
  const began = await page.evaluate(() => performance.now());
  for (;;) {
    const { now, last } = await page.evaluate(() => ({ now: performance.now(), last: window.__idleProbe.last }));
    const waitedMs = Math.round(performance.now() - started);
    if (now - Math.max(last, began) >= quietMs) return { stopped: true, waitedMs };
    if (waitedMs >= limitMs) return { stopped: false, waitedMs };
    await sleep(100);
  }
}
