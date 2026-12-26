// Walks the tour and measures it, for tests/tour.ts and tests/protoTour.ts: what the coach card and ring show, the checks
// every step that shows must pass, and the moves between steps.
import assert from 'node:assert';
import type { ElectronApplication, Page } from 'playwright';
import { TOUR } from '../../src/web/app/tourSteps.ts';
import { PROCESS_CHAPTERS } from '../../src/web/proto/learnProcess.ts';
import { SCREENS_CHAPTERS } from '../../src/web/proto/learnScreens.ts';
import type { Launched } from './launch.ts';
import { still } from './settled.ts';

export const ALL = TOUR.map(s => s.id);
// each step's target and fallback, and whether it may show as a centred card: no target, or a null fallback. No
// two steps share an id (tests/learnChapters.ts), so one map serves the core tour and every chapter of /learn.
const SELS = Object.fromEntries(
  [...TOUR, ...[...SCREENS_CHAPTERS, ...PROCESS_CHAPTERS].flatMap(c => c.steps)].map(s => [
    s.id,
    { el: s.el, also: s.also ?? null, fallback: s.fallback ?? null, centre: s.el === null || s.fallback === null },
  ]),
);
export type Box = { x: number; y: number; w: number; h: number };
export type Look = {
  on: boolean;
  id: string;
  counter: string;
  text: string;
  tryShown: boolean;
  tryText: string;
  ring: Box | null;
  card: Box;
  target: Box | null;
  targetId: string;
  dim: boolean;
  W: number;
  H: number;
};

export const look = (page: Page): Promise<Look> =>
  page.evaluate(sels => {
    const el = (id: string) => {
      const e = document.getElementById(id);
      if (!e) throw new Error(`no #${id}`);
      return e;
    };
    const box = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    };
    // the app's own rule: a box in the window, and checkVisibility
    const seen = (e: Element) => {
      const r = e.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.right > 0 &&
        r.bottom > 0 &&
        r.left < innerWidth &&
        r.top < innerHeight &&
        e.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      );
    };
    const find = (sel: string | null) => (sel ? ([...document.querySelectorAll(sel)].find(seen) ?? null) : null);
    const card = el('coachCard'),
      ring = el('coachRing'),
      id = card.dataset.step ?? '',
      s = sels[id],
      t = find(s?.el ?? null) ?? find(s?.also ?? null) ?? find(s?.fallback ?? null);
    return {
      on: el('coach').classList.contains('on'),
      id,
      counter: el('coachStep').textContent ?? '',
      text: el('coachText').textContent ?? '',
      tryShown: el('coachTry').style.display !== 'none',
      tryText: el('coachTry').textContent ?? '',
      ring: ring.hidden ? null : box(ring),
      card: box(card),
      target: t ? box(t) : null,
      targetId: t?.id ?? '',
      dim: el('coach').classList.contains('dim'),
      W: innerWidth,
      H: innerHeight,
    };
  }, SELS);

export const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const near = (a: number, b: number) => Math.abs(a - b) < 1.5;

/** What every step that shows must be: ringing a seen element if it has a target, inside the window, clear of the ring. */
export function sound(m: Look, k: number, n: number) {
  const at = `step ${m.id} (${m.counter})`;
  assert.strictEqual(m.counter, `${k + 1} of ${n}`, `${at}: the counter counts the steps that show`);
  if (m.target || !SELS[m.id]?.centre) {
    assert.ok(m.target, `${at}: its target or fallback is seen`);
    assert.ok(m.ring, `${at}: the ring shows`);
    assert.ok(
      near(m.ring.x, m.target.x - 8) && near(m.ring.y, m.target.y - 8) && near(m.ring.w, m.target.w + 16),
      `${at}: the ring sits on its target, ${JSON.stringify(m.ring)} on ${JSON.stringify(m.target)}`,
    );
    assert.ok(!overlaps(m.card, m.ring), `${at}: the card ${JSON.stringify(m.card)} is clear of the ring`);
    assert.ok(!m.dim, `${at}: not dimmed`);
  } else assert.ok(!m.ring && m.dim, `${at}: a centred card has no ring`);
  const c = m.card;
  assert.ok(
    c.x >= 15.5 && c.y >= 15.5 && c.x + c.w <= m.W - 15.5 && c.y + c.h <= m.H - 15.5,
    `${at}: the card ${JSON.stringify(c)} is inside the ${m.W}×${m.H} window`,
  );
}

export const startTour = async (page: Page) => {
  await page.evaluate(() => window.__fenmyr.startTour());
  await page.waitForFunction(() => !!document.getElementById('coachCard')?.dataset.step);
  await still(page);
};
export const stepChange = async (page: Page, from: string) => {
  await page.waitForFunction(
    from =>
      document.getElementById('coachCard')?.dataset.step !== from ||
      !document.getElementById('coach')?.classList.contains('on'),
    from,
  );
  await still(page);
};
export const next = async (page: Page) => {
  const from = (await look(page)).id;
  await page.click('#coachNext');
  await stepChange(page, from);
};
export const toStep = async (page: Page, id: string) => {
  await startTour(page);
  for (let i = 0; i < TOUR.length && (await look(page)).id !== id; i++) await next(page);
  assert.strictEqual((await look(page)).id, id, `the tour reached ${id}`);
};
export const endTour = async (page: Page) => {
  if ((await look(page)).on) await page.click('#coachSkip');
  await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
};

/** Walks the tour with Continue, checks each step, and returns the ids of the steps it showed. `start` starts it; the
 *  core tour by default. */
export async function walk(page: Page, start = startTour): Promise<Look[]> {
  await start(page);
  const seen: Look[] = [];
  for (let i = 0; i < TOUR.length + 2; i++) {
    const m = await look(page);
    if (!m.on) break;
    seen.push(m);
    await next(page);
  }
  assert.ok(!(await look(page)).on, 'Continue on the last step ends the tour');
  seen.forEach((m, k) => {
    sound(m, k, seen.length);
  });
  return seen;
}

export async function size(app: ElectronApplication, page: Page, w: number, h: number) {
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setContentSize(s.w, s.h), { w, h });
  await page.waitForFunction(s => innerWidth === s.w && innerHeight === s.h, { w, h });
  await still(page);
}

export async function using(l: Launched, f: (page: Page, app: ElectronApplication) => Promise<void>) {
  try {
    await f(l.page, l.app);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
export const ids = (seen: Look[]) => seen.map(m => m.id);
export const box = async (page: Page, sel: string) => {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`${sel} has no box`);
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
// a spot on the bare board, clear of the panels and the tour's card
export const bare = (page: Page) =>
  page.evaluate(() => {
    const card = document.getElementById('coachCard')?.getBoundingClientRect();
    for (let y = innerHeight - 140; y > 120; y -= 30)
      for (let x = 300; x < innerWidth - 300; x += 30) {
        const off = card && x > card.left - 20 && x < card.right + 20 && y > card.top - 20 && y < card.bottom + 20;
        if (!off && ['grid', 'stage', 'world', 'cards'].includes(document.elementFromPoint(x, y)?.id ?? ''))
          return { x, y };
      }
    throw new Error('no bare spot on the board');
  });
export const nice = async (page: Page, from: string) => {
  await page.waitForFunction(() => document.getElementById('coachTry')?.textContent === 'Nice! ✦');
  await stepChange(page, from);
};

// the tour's end in each state of Myra's thinking: the words on her step, and the offers she closes with
export const ending = async (page: Page) => {
  await toStep(page, 'myra');
  const said = (await look(page)).text;
  await next(page);
  await next(page);
  await page.waitForFunction(() => document.getElementById('mBubble')?.classList.contains('on'));
  const closing = await page.evaluate(() => ({
    words: document.getElementById('mSay')?.textContent ?? '',
    offers: [...document.querySelectorAll('#mActs button')].map(b => b.textContent ?? ''),
  }));
  return { said, ...closing };
};
export const status = (page: Page, want: string[]) =>
  page.waitForFunction(want => want.includes(document.getElementById('mcStatus')?.textContent ?? ''), want);
