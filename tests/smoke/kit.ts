import type { ElectronApplication, Page } from 'playwright';
import { still } from '../support/settled.ts';

// Helpers the smoke checks use inside the page. A lookup that finds nothing throws with the selector, so a
// check that breaks says where instead of failing on null.
type PageKit = {
  wait(ms: number): Promise<void>;
  waitFor(sel: string, ms?: number): Promise<void>;
  el(sel: string): HTMLElement;
  input(sel: string): HTMLInputElement;
  field(sel: string): HTMLInputElement | HTMLTextAreaElement;
  all(sel: string): HTMLElement[];
  click(sel: string): void;
  text(sel: string): string;
  // waits, a frame at a time, until the page shows what `ready` looks for; false when it never does, so the check that
  // reads the state fails by name
  until(ready: () => unknown, ms?: number): Promise<boolean>;
  // two frames drawn: what the page did in script has reached the screen
  frames(): Promise<void>;
};

declare global {
  interface Window {
    __t: PageKit;
    // the arguments the stand-in Claude Code was last run with
    __readArgs(): Promise<string>;
    // pointer and key events, kept while the tag check waits for its box to take focus
    __tagTrace?: [number, string, string][];
    // every glow her button showed since a check began watching, in order
    __glows?: string[];
    // where her slot and perch were at the last frame landedOnPerch looked
    __sat?: string;
  }
}

// runs in the page, so it can't use anything from this file
export function installPageKit() {
  const el = (sel: string) => {
    const e = document.querySelector(sel);
    if (!(e instanceof HTMLElement)) throw new Error(`no ${sel}`);
    return e;
  };
  const wait = (ms: number) => new Promise<void>(res => setTimeout(res, ms));
  const frame = () => new Promise<void>(res => requestAnimationFrame(() => res()));
  window.__t = {
    wait,
    waitFor: async (sel, ms = 10000) => {
      const end = Date.now() + ms;
      while (!document.querySelector(sel)) {
        if (Date.now() > end) throw new Error(`no ${sel} after ${ms} ms`);
        // sleeps on purpose: the poll interval of a wait that ends when the element is there
        await wait(25);
      }
    },
    el,
    input: sel => {
      const e = document.querySelector(sel);
      if (!(e instanceof HTMLInputElement)) throw new Error(`no input ${sel}`);
      return e;
    },
    field: sel => {
      const e = document.querySelector(sel);
      if (!(e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement)) throw new Error(`no field ${sel}`);
      return e;
    },
    all: sel => [...document.querySelectorAll(sel)].filter(e => e instanceof HTMLElement),
    click: sel => el(sel).click(),
    text: sel => el(sel).textContent ?? '',
    until: async (ready, ms = 10000) => {
      const end = Date.now() + ms;
      while (!ready()) {
        if (Date.now() > end) return false;
        await frame();
      }
      return true;
    },
    frames: async () => {
      await frame();
      await frame();
    },
  };
}

// one run of the smoke test: the app, its window, its data folder, and what each check found
export type Smoke = {
  app: ElectronApplication;
  page: Page;
  data: string;
  out: string;
  errors: string[];
  results: Record<string, unknown>;
  failures: string[];
  // a single check; seen is kept in the results so a failure shows what was found
  check(name: string, ok: boolean, seen?: unknown): void;
  // every part must hold; each one that doesn't is reported by name
  checkAll(name: string, parts: Record<string, unknown>): void;
};

export function makeSmoke(o: Pick<Smoke, 'app' | 'page' | 'data' | 'out' | 'errors'>): Smoke {
  const results: Record<string, unknown> = {},
    failures: string[] = [];
  return {
    ...o,
    results,
    failures,
    check(name, ok, seen) {
      if (seen !== undefined) results[name] = seen;
      if (!ok) failures.push(name);
    },
    checkAll(name, parts) {
      results[name] = parts;
      for (const [k, v] of Object.entries(parts)) if (!v) failures.push(`${name}.${k}`);
    },
  };
}

const WAIT = 8000;

// Waits for the page to show something. A wait that runs out is left to the check that reads the state, so it fails by
// name instead of a timeout thrown from here.
export const until = (t: Smoke, ready: (arg: number | string) => unknown, arg: number | string = 0, timeout = WAIT) =>
  t.page.waitForFunction(ready, arg, { timeout }).then(
    () => undefined,
    () => undefined,
  );

// Types a line into Myra's chat box and sends it. A slash command has run by the time the box is let go; for a line
// she answers, or one that starts something later, `ready` is what the page shows once it has.
export async function send(t: Smoke, line: string, ready?: () => unknown) {
  await t.page.fill('#mcInput', line);
  await t.page.keyboard.press('ControlOrMeta+Enter');
  await until(t, () => window.__t.field('#mcInput').value === '');
  if (ready) await until(t, ready);
}

// opens the chat from her box, or folds it when it is open (her box only opens it), the way the page gets the clicks
export const pill = async (t: Smoke) =>
  (await t.page.evaluate(() => window.__t.el('#myra').classList.contains('chat')))
    ? closeChat(t)
    : t.page.evaluate(() => window.__t.click('#mPill'));
// a new, empty chat, with her animation stopped and the box let go
export const freshChat = (t: Smoke) =>
  t.page.evaluate(() => {
    window.__t.click('#mcNew');
    window.__fenmyr.stopAnim();
    window.__t.el('#mcInput').blur();
  });

// her chat closed the way a person folds it (her box only opens it)
export const closeChat = (t: Smoke) => t.page.evaluate(() => window.__t.click('#mcClose'));

// She has hopped onto her perch at the start of the chat's header and sat still there. Her hop is drawn a frame at a
// time, so still() cannot see it: she is there when her slot sits on the perch with no squash left, in the same place
// two frames running. Confetti keeps still() waiting, so a check that wants the page quiet as well calls it too.
export async function landedOnPerch(t: Smoke) {
  await until(t, () => {
    const slot = window.__t.el('#gooSlot'),
      s = slot.getBoundingClientRect(),
      p = window.__t.el('#mcPerch').getBoundingClientRect(),
      at = [s.left, s.top, p.left, p.top].join();
    const sat = window.__sat === at;
    window.__sat = at;
    return (
      sat &&
      window.__fenmyr.perched() &&
      /^translate\([^)]*\)$/.test(slot.style.transform) &&
      Math.abs(s.left - p.left) < 3 &&
      Math.abs(s.top - p.top) < 4
    );
  });
}

// She is back in her box: her slot has no offset left
export const landedHome = (t: Smoke) =>
  until(t, () => {
    const transform = window.__t.el('#gooSlot').style.transform;
    return transform === '' || transform === 'translate(0px, 0px)';
  });

// her chat panel open or closed, without the opening animation
export const chatOpen = (t: Smoke, on: boolean) =>
  t.page.evaluate(on => window.__t.el('#myra').classList.toggle('chat', on), on);

export const pose = (t: Smoke) => t.page.evaluate(() => window.__fenmyr.currentPose());

// The picker open on the newest screen, brought into view: selecting it opens the picker, and Pieces does when it was
// closed while the screen stayed selected
export async function openPicker(t: Smoke) {
  await t.page.evaluate(() => {
    const M = window.__fenmyr,
      f = M.board.cards.findLast(c => c.type === 'screen');
    if (!f) throw new Error('no screen');
    M.selectOnly([f.id]);
    M.fit([f]);
  });
  await still(t.page);
  if (await t.page.evaluate(() => window.__t.el('#piecePick').hidden)) await t.page.click('#selbar [data-pieces]');
  await t.page.locator('#piecePick').waitFor();
  await still(t.page);
}
