// A watch on what a process preview's page does while it works its runs out: how long it is held up, how long a changed flow
// takes, the long tasks, what the status line says and when, and each count line written. Read back with `seenNow`.
import assert from 'node:assert';
import type { FrameLocator } from 'playwright';

// what the page keeps of how it was worked out: the longest the page was held up (the longest gap between two timers set for no
// time at all, which a page that is free keeps to a few ms), the longest it took to work a changed flow out, the tasks the
// browser calls long, what the status line said, what was on the page while the runs were going, and each count line written
type Seen = {
  gap: number;
  work: number;
  long: number;
  status: string[];
  again: string[];
  loading: number;
  counts: string[];
};
declare global {
  interface Window {
    __sim?: Seen;
  }
}

export function pageWatch(frame: FrameLocator) {
  const watch = () =>
    frame.locator('body').evaluate(() => {
      const seen: Seen = { gap: 0, work: 0, long: 0, status: [], again: [], loading: 0, counts: [] };
      window.__sim = seen;
      new PerformanceObserver(list => {
        seen.long += list.getEntries().length;
      }).observe({ type: 'longtask' });
      let at = performance.now();
      const tick = () => {
        const now = performance.now();
        seen.gap = Math.max(seen.gap, now - at);
        at = now;
        setTimeout(tick, 0);
      };
      tick();
      let last = '';
      let since: number | undefined;
      new MutationObserver(() => {
        const now = document.querySelector('[role="tabpanel"] p[role="status"]')?.textContent ?? '';
        if (now !== last && now !== '') seen.status.push(now);
        last = now;
        const h = document.querySelector('[role="tabpanel"] h2')?.textContent ?? '';
        const all = document.querySelector('[role="tabpanel"]')?.textContent ?? '';
        if (all.includes('Working it out again…')) {
          seen.again.push(h);
          since ??= performance.now();
        } else if (since !== undefined) {
          seen.work = Math.max(seen.work, performance.now() - since);
          since = undefined;
        }
        if (all.includes('Working out the runs…')) seen.loading++;
        for (const p of document.querySelectorAll('[role="tabpanel"] p:not([role="status"])')) {
          const t = p.textContent ?? '';
          if (t.includes('made-up') && seen.counts.at(-1) !== t) seen.counts.push(t);
        }
      }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    });
  const seenNow = async () => {
    const got = await frame.locator('body').evaluate(() => window.__sim);
    assert.ok(got, 'the page is being watched');
    return got;
  };
  const resetGap = () =>
    frame.locator('body').evaluate(() => {
      if (window.__sim) Object.assign(window.__sim, { gap: 0, work: 0 });
    });
  return { watch, seenNow, resetGap };
}
