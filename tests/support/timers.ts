// A sleep after a click guesses how long the app's own timers take: a debounce, a delayed fit, a toast that leaves. This
// counts the timers instead, so quiet() (tests/support/settled.ts) waits for exactly the ones the page has pending.
// launch() installs it before the page's scripts run (the page's setTimeout is wrapped, nothing in src/ changes), and
// window.__pendingTimers() answers with the timers under SHORT_MS that have not fired and were not cleared.
//
// A poll is left out. Myra's face redraws from a 32 ms timer for as long as she is on screen (src/web/gooLoop.ts), and a
// window left alone for 8 seconds arms about 260 of them, so counting it would make "no timer pending" never true. The page
// tells a poll from a one-off by where it is set and when: every timer is keyed by the line that called setTimeout, and one
// set within REARM_MS of the last timer from that line firing carries on its chain (the poll goes through a frame between
// firing and arming, so the arming is not inside the callback and the callback's own function is no help). The third in
// a row, `chain` 2, is a poll and is not counted. A debounce is set again by a key press or a click, not by its own firing,
// so its chain stays 0. Measured on an idle board over 8 s: 259 of 277 short timers came from that one line, and no other
// line armed a second timer. A poll that waits more than REARM_MS between a firing and the next arming is counted, as
// each of its timers is pending while it runs.
import type { BrowserContext } from 'playwright';

export type PendingTimer = { ms: number; site: string };

declare global {
  interface Window {
    // set by launch() through watchTimers(); a page opened another way has none
    __pendingTimers?: () => PendingTimer[];
  }
}

/** Timers this long or longer are not waited for: a test that needs one waits on the state it changes. */
const SHORT_MS = 1500;
const REARM_MS = 150;
const POLL_CHAIN = 2;

type Limits = { short: number; rearm: number; poll: number };

// Runs in the page, so it can't use anything from this file.
function install({ short, rearm, poll }: Limits) {
  type Waiting = { ms: number; site: string; chain: number };
  const waiting = new Map<number, Waiting>();
  const lastFired = new Map<string, { at: number; chain: number }>();
  const set = window.setTimeout.bind(window);
  const clear = window.clearTimeout.bind(window);
  const stopInterval = window.clearInterval.bind(window);
  // the line that called setTimeout: the stack's frames are this function, the wrapper, then the caller
  const siteOf = () => {
    const keep = Error.stackTraceLimit;
    Error.stackTraceLimit = 3;
    const line = new Error().stack?.split('\n')[3]?.trim() ?? '';
    Error.stackTraceLimit = keep;
    return line.replace(/^at /, '').replace(/file:\/\/[^\s)]*\//, '');
  };
  const counted = (handler: TimerHandler, ms?: number, ...args: unknown[]): number => {
    const delay = Math.max(0, Number(ms) || 0);
    if (typeof handler !== 'function' || delay >= short) return set(handler, ms, ...args);
    const site = siteOf();
    const before = lastFired.get(site);
    const chain = before && performance.now() - before.at <= rearm ? before.chain + 1 : 0;
    const id: number = set(() => {
      waiting.delete(id);
      lastFired.set(site, { at: performance.now(), chain });
      return Reflect.apply(handler, window, args);
    }, ms);
    waiting.set(id, { ms: delay, site, chain });
    return id;
  };
  const cleared = (id?: number) => {
    if (id !== undefined) waiting.delete(id);
    clear(id);
  };
  // the browser lets either clear the other's id
  const stopped = (id?: number) => {
    if (id !== undefined) waiting.delete(id);
    stopInterval(id);
  };
  // Reflect.set, because the page's setTimeout and Node's are both typed on window and neither type takes the other's
  Reflect.set(window, 'setTimeout', counted);
  Reflect.set(window, 'clearTimeout', cleared);
  Reflect.set(window, 'clearInterval', stopped);
  window.__pendingTimers = () =>
    [...waiting.values()].filter(w => w.chain < poll).map(({ ms, site }) => ({ ms, site }));
}

/** Installs the count on every page the context opens, from the first script on. Before installClock, which replaces
 *  setTimeout with the test's own and so leaves nothing here to count: its timers fire when the test runs the clock. */
export const watchTimers = (context: BrowserContext) =>
  context.addInitScript(install, { short: SHORT_MS, rearm: REARM_MS, poll: POLL_CHAIN });
