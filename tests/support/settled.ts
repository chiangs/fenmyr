// A test reads a box or a colour only once the page has stopped moving. A sleep guesses how long motion takes and how
// late it starts; a loaded runner breaks both guesses, and FENMYR_MOTION_DELAY (node tools/run-tests.ts --lag 50)
// breaks them on purpose. still() waits for motion alone; quiet() also waits for the page's own short timers, for a
// change to be written and for the host's answers to the page's calls, which is what a sleep after a click was
// standing in for. (node tools/run-tests.ts --host-lag 150 makes the host late on purpose.)
import type { Page } from 'playwright';
import type { Ops } from '../../src/shared/ops.ts';
import type { PendingTimer } from './timers.ts';

// The ops whose answer can take minutes because Claude, a long transcription or a person signing in elsewhere is the
// one answering, so quiet() does not wait for them and a test waits on what they show. Each has a limit of its own in
// src/web/hostTimeouts.ts. A call behind a dialog (saveFile, export, the pickers) is not here: the tests stub the
// dialogs, so it is answered. Keys of Ops, so renaming an op fails tsc here.
const LONG_CALLS: ReadonlySet<keyof Ops> = new Set<keyof Ops>([
  'ask',
  'rewrite',
  'higgsQuote',
  'higgsMake',
  'drawFill',
  'connections',
  'protoExplain',
  'transcribe',
  'ghLogin',
]);

type Motion = { target: string; kind: 'transition' | 'animation'; property: string };
export type Rect = { x: number; y: number; width: number; height: number };
type Settled = {
  moving: Motion[];
  scripts: string[];
  fontsLoaded: boolean;
  timers: PendingTimer[];
  // a change still to be written, or a write that failed and will be tried again
  saving: boolean;
  // the ops of the page's calls that the host has not yet answered
  calls: string[];
};
// `idle` also needs no short timer, no change waiting to be written and no call the host has not answered, `motion`
// that nothing is moving
type Look = { timeout: number; idle: boolean; motion: boolean };
// what the page is given: the ops it does not wait for
type Asked = Look & { leave: string[] };

const SHOWN = 6;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function parseMotion(v: unknown): Motion | null {
  if (!isRecord(v)) return null;
  const { target, kind, property } = v;
  if (typeof target !== 'string' || typeof property !== 'string') return null;
  return kind === 'transition' || kind === 'animation' ? { target, kind, property } : null;
}

function parseTimer(v: unknown): PendingTimer | null {
  if (!isRecord(v)) return null;
  const { ms, site } = v;
  return typeof ms === 'number' && typeof site === 'string' ? { ms, site } : null;
}

function parseSettled(v: unknown): Settled {
  if (
    !isRecord(v) ||
    !Array.isArray(v.moving) ||
    !Array.isArray(v.scripts) ||
    !Array.isArray(v.timers) ||
    !Array.isArray(v.calls) ||
    typeof v.fontsLoaded !== 'boolean' ||
    typeof v.saving !== 'boolean'
  )
    throw new Error(`still: the page answered ${JSON.stringify(v)}, not what it was asked for`);
  return {
    moving: v.moving.flatMap(m => parseMotion(m) ?? []),
    scripts: v.scripts.filter(n => typeof n === 'string'),
    fontsLoaded: v.fontsLoaded,
    timers: v.timers.flatMap(t => parseTimer(t) ?? []),
    saving: v.saving,
    calls: v.calls.filter(n => typeof n === 'string'),
  };
}

const isSettled = (s: Settled) =>
  s.moving.length === 0 &&
  s.scripts.length === 0 &&
  s.fontsLoaded &&
  s.timers.length === 0 &&
  !s.saving &&
  s.calls.length === 0;

function parseRect(v: unknown): Rect | null {
  if (!isRecord(v)) return null;
  const { x, y, width, height } = v;
  return typeof x === 'number' && typeof y === 'number' && typeof width === 'number' && typeof height === 'number'
    ? { x, y, width, height }
    : null;
}

function describeUnsettled({ moving, scripts, fontsLoaded, timers, saving, calls }: Settled): string {
  const named = moving.slice(0, SHOWN).map(m => `${m.target} ${m.kind} of ${m.property}`);
  if (moving.length > SHOWN) named.push(`and ${moving.length - SHOWN} more`);
  named.push(...scripts.map(n => `${n} (script)`));
  named.push(...timers.slice(0, SHOWN).map(t => `a ${t.ms} ms timer set at ${t.site}`));
  if (timers.length > SHOWN) named.push(`and ${timers.length - SHOWN} more timers`);
  if (saving) named.push('a change still to be written');
  const asked = new Map<string, number>();
  for (const op of calls) asked.set(op, (asked.get(op) ?? 0) + 1);
  named.push(...[...asked].map(([op, n]) => `the host's answer to ${op}${n > 1 ? ` (${n} calls)` : ''}`));
  if (!fontsLoaded) named.push('fonts still loading');
  return named.join(', ');
}

// Runs in the page, so it can't use anything from this file. Settled means two frames in a row with no finite animation
// or transition running or waiting out its delay, and no script motion (a spring, a hop, a glide of the view: what
// window.__fenmyr.scriptMoving names, which getAnimations() cannot see): one that ends can start the next from its
// transitionend, so a single empty look is not enough. With `idle` it also needs no short timer pending that
// tests/support/timers.ts counts (polls left out) and no change waiting to be written: a timer that fires between two
// looks can start the next motion, so those too must be absent for two looks in a row, and so must a call the host has
// not answered, bar the ops in `leave`: its answer can draw something or start a timer.
async function untilStill({ timeout, idle, motion, leave }: Asked): Promise<unknown> {
  const frame = () => new Promise<void>(done => requestAnimationFrame(() => done()));
  const name = (e: Element, pseudo: string | null) =>
    `${e.localName}${e.id ? `#${e.id}` : ''}${[...e.classList].map(c => `.${c}`).join('')}${pseudo ?? ''}`;
  const look = () =>
    document.getAnimations().flatMap(a => {
      if (!motion) return [];
      const effect = a.effect;
      if (a.playState !== 'running' || !effect || !Number.isFinite(effect.getComputedTiming().endTime)) return [];
      const target =
        effect instanceof KeyframeEffect && effect.target ? name(effect.target, effect.pseudoElement) : '?';
      if (a instanceof CSSTransition) return [{ target, kind: 'transition', property: a.transitionProperty }];
      return [
        { target, kind: 'animation', property: a instanceof CSSAnimation ? a.animationName : a.id || 'animate()' },
      ];
    });
  // the other side of a visual or perf comparison is an older build, which has no such hook until the change reaches it
  const scripts = () => (motion ? (window.__fenmyr?.scriptMoving?.() ?? []) : []);
  const pending = () => {
    if (!idle) return [];
    if (!window.__pendingTimers) throw new Error('the page counts no timers: open it with launch() in tests/support');
    return window.__pendingTimers();
  };
  const saves = () => {
    const now = idle ? window.__fenmyr?.saves?.() : undefined;
    return !!now && (now.pending || now.failing);
  };
  // an older build, the other side of a visual or perf comparison, has no such hook and so no call to wait for
  const calls = () => (idle ? (window.__fenmyr?.pendingOps?.() ?? []).filter(op => !leave.includes(op)) : []);
  const end = performance.now() + timeout;
  let calm = 0;
  // a class change takes effect, and its transition is created, at the next style recalculation, and the page often
  // queues the change itself a frame or two ahead
  await frame();
  for (;;) {
    const moving = look(),
      running = scripts(),
      timers = pending(),
      saving = saves(),
      asked = calls();
    const fontsLoaded = document.fonts.status === 'loaded';
    const calmNow =
      moving.length === 0 && running.length === 0 && fontsLoaded && timers.length === 0 && !saving && !asked.length;
    calm = calmNow ? calm + 1 : 0;
    if (calm >= 2 || performance.now() > end)
      return { moving, scripts: running, fontsLoaded, timers, saving, calls: asked };
    await frame();
  }
}

async function wait(page: Page, look: Look, what: string): Promise<void> {
  const settled = parseSettled(await page.evaluate<unknown, Asked>(untilStill, { ...look, leave: [...LONG_CALLS] }));
  if (isSettled(settled)) return;
  throw new Error(`the page was ${what} after ${look.timeout} ms: ${describeUnsettled(settled)}`);
}

export const still = (page: Page, { timeout = 5000 }: { timeout?: number } = {}) =>
  wait(page, { timeout, idle: false, motion: true }, 'still moving');

/**
 * Waits until nothing the page does by itself is left: no animation or script motion (as still() reads), no short timer
 * of the app pending (a debounce, a delayed fit, a toast on its way out; tests/support/timers.ts), no change waiting
 * to be written, and no call to the host still waiting for its answer (window.__fenmyr.pendingOps()), bar the ones that
 * wait on Claude or a sign-in (LONG_CALLS above), which a test waits for on what they show. Where a test slept after a
 * click for the page to react, this is the wait that says what it was for. Work the page has not yet begun, and what
 * the host does after it has answered, is not seen. `motion: false` leaves the first out, for a test that waits for
 * what the page does and reads no box that a long animation, such as a new card's pop, is still moving; the lag run
 * (--lag 50) fails a test that does.
 */
export const quiet = (page: Page, { timeout = 5000, motion = true }: { timeout?: number; motion?: boolean } = {}) =>
  wait(page, { timeout, idle: true, motion }, 'not quiet');

export async function rect(page: Page, selector: string): Promise<Rect> {
  await still(page);
  const box = parseRect(
    await page.evaluate<unknown, string>(sel => {
      const e = document.querySelector(sel);
      if (!e) return null;
      const { x, y, width, height } = e.getBoundingClientRect();
      return { x, y, width, height };
    }, selector),
  );
  if (!box) throw new Error(`rect: nothing on the page matches ${selector}`);
  return box;
}
