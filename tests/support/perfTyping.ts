// The typing steps of tests/perf.ts (#596): 40 characters, one key at a time, into a note's words, a note's title, a list
// item, Myra's chat input and (from perfDoc.ts) a doc, so each key is an interaction of its own. A surface reports the
// main thread's time per key, and how long a key took to reach the next paint at p95, which is what a person feels.
import type { Page } from 'playwright';
import { quiet, still } from './settled.ts';

export type Counter = 'TaskDuration' | 'ScriptDuration';
/** How perf.ts reads the main thread's time over an action, in milliseconds. */
export type Task = (act: () => Promise<unknown>, counter?: Counter) => Promise<number>;

export type TypingMetrics = {
  noteKeyTaskMs: number;
  noteKeyP95Ms: number;
  noteKeyScriptMs: number;
  notePauseTaskMs: number;
  titleKeyTaskMs: number;
  titleKeyP95Ms: number;
  listKeyTaskMs: number;
  listKeyP95Ms: number;
  chatKeyTaskMs: number;
  chatKeyP95Ms: number;
};

// 40 characters, with no # or / or * in them, which a note or the chat would act on
const TYPED = 'the five boxing wizards jump quickly now';
const KEYS = TYPED.length;
// Chromium reports no event faster than this many milliseconds, so a key that paints sooner is missing from the list
const SHORTEST_REPORTED = 16;
const P95 = 0.95;

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

// Runs in the page. Keeps the longest event of each interaction (a key's down, press and up are one), and hands the list
// over when asked, which also takes the entries the observer has not been called with yet.
function watchKeys(threshold: number) {
  const longest = new Map<number, number>();
  const note = (entries: PerformanceEntryList) => {
    for (const e of entries)
      if (e instanceof PerformanceEventTiming && e.interactionId > 0)
        longest.set(e.interactionId, Math.max(longest.get(e.interactionId) ?? 0, e.duration));
  };
  const seen = new PerformanceObserver(list => note(list.getEntries()));
  // the typings of lib.dom lack durationThreshold, which a variable, unlike a literal, is not checked for
  const init = { type: 'event', buffered: false, durationThreshold: threshold };
  seen.observe(init);
  return {
    stop: () => {
      note(seen.takeRecords());
      seen.disconnect();
      return [...longest.values()];
    },
  };
}

// The keys that paint faster than the observer's threshold have no entry, and count as no wait at all.
function p95Of(longest: number[]) {
  const missing = Array.from({ length: Math.max(0, KEYS - longest.length) }, () => 0);
  const all = [...longest, ...missing].sort((a, b) => a - b);
  return all[Math.ceil(P95 * all.length) - 1] ?? 0;
}

/** Runs `act`, which ends once its presses have painted, and returns the longest of them from the press to the next paint. */
export async function slowestPress(page: Page, act: () => Promise<unknown>): Promise<number> {
  const watch = await page.evaluateHandle(watchKeys, SHORTEST_REPORTED);
  await act();
  const longest = await watch.evaluate(w => w.stop());
  await watch.dispose();
  return Math.max(0, ...longest);
}

/**
 * Types the 40 characters into the field that has the focus, a `page.keyboard.type` for each, and waits two frames for
 * the last one to paint. Returns the main thread's time per key (read with `counter`) and key to next paint at p95.
 * Fails when the field does not end with what was typed, so a surface that took no keys is not timed as a fast one.
 */
export async function typeKeys(page: Page, task: Task, what: string, counter: Counter = 'TaskDuration') {
  const watch = await page.evaluateHandle(watchKeys, SHORTEST_REPORTED);
  const ms = await task(async () => {
    for (const ch of TYPED) await page.keyboard.type(ch);
    await twoFrames(page);
  }, counter);
  const longest = await watch.evaluate(w => w.stop());
  await watch.dispose();
  const text = await page.evaluate(() => {
    const at = document.activeElement;
    return (at instanceof HTMLTextAreaElement ? at.value : (at?.textContent ?? '')).replace(/ /g, ' ');
  });
  if (!text.endsWith(TYPED)) throw new Error(`typing in ${what}: the field ends "${text.slice(-60)}", not the 40 keys`);
  return { perKeyMs: ms / KEYS, p95Ms: p95Of(longest) };
}

/** The word in the top bar: "saving" appears with the first change, and "saved" once the write has it. */
export async function saved(page: Page) {
  await page.waitForFunction(() => /saving/i.test(document.getElementById('saved')?.textContent ?? ''));
  await page.waitForFunction(() => document.getElementById('saved')?.textContent === 'saved');
}

type Point = { x: number; y: number };

// Where a double-click lands on each of `parts` of the first card `cards` finds, all of them in the window and none under
// something else: a highlighter lies over the board, and so do the bars.
const findSpot = (page: Page, cards: string, parts: string[]) =>
  page.evaluate(
    ({ cards, parts }) => {
      for (const el of document.querySelectorAll<HTMLElement>(cards)) {
        const r = el.getBoundingClientRect();
        if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) continue;
        const at: Point[] = [];
        for (const selector of parts) {
          const part = el.querySelector(selector);
          if (!part) break;
          const q = part.getBoundingClientRect();
          const x = q.left + q.width / 2;
          const y = q.top + q.height / 2;
          const hit = document.elementFromPoint(x, y);
          if (!hit || !part.contains(hit)) break;
          at.push({ x, y });
        }
        if (at.length === parts.length) return { id: el.dataset.id ?? '', at };
      }
      return null;
    },
    { cards, parts },
  );

async function spotOn(page: Page, cards: string, parts: string[]) {
  const found = await findSpot(page, cards, parts);
  const [first] = found?.at ?? [];
  if (!found || !first) throw new Error(`no card of ${cards} in view with ${parts.join(' and ')} uncovered`);
  return { id: found.id, first, at: found.at };
}

const isEditing = (page: Page, id: string | null) => page.waitForFunction(id => window.__fenmyr.editing === id, id);

// Leaves the edit with Escape, and waits for the change it made to be written, so it is not written while the next
// surface is typed in.
async function leave(page: Page) {
  await page.keyboard.press('Escape');
  await isEditing(page, null);
  await quiet(page);
}

// the tail of a card's words is where the caret goes; End puts a part that opened with all its words selected there too
async function startAtEnd(page: Page, id: string) {
  await isEditing(page, id);
  await page.keyboard.press('End');
  await quiet(page);
}

/**
 * Types in each surface of the big board, in turn, and puts each back as it was: a note's words (and the pause
 * after them, which is the undo step and the board write, and a second round read with ScriptDuration), the same
 * note's title, an item of a list, and Myra's chat input. The doc is typed in by perfDoc.ts, on its own board.
 */
export async function measureTyping(page: Page, task: Task): Promise<TypingMetrics> {
  // as the drag step has it, with the notes and lists it needs at 100% and in view
  await page.keyboard.press('Control+0');
  await still(page);

  // a note with plain words, whose own words and title are both clear of the highlighters
  const plain = '#cards .card.note:not(:has(.note-body :is(li, strong, em)))';
  const noteSpot = await spotOn(page, plain, ['.note-body', '.note-title']);
  await page.mouse.dblclick(noteSpot.first.x, noteSpot.first.y);
  await startAtEnd(page, noteSpot.id);
  const note = await typeKeys(page, task, 'a note');
  const notePauseTaskMs = await task(() => saved(page));
  const script = await typeKeys(page, task, 'a note', 'ScriptDuration');
  await leave(page);

  // the same note's title, which a double-click on it types in
  const titleSpot = await spotOn(page, `#cards [data-id="${noteSpot.id}"]`, ['.note-title']);
  await page.mouse.dblclick(titleSpot.first.x, titleSpot.first.y);
  await startAtEnd(page, noteSpot.id);
  const title = await typeKeys(page, task, 'a title');
  await leave(page);

  // a list's item, which one click types in
  const itemSpot = await spotOn(page, '#cards .card.checklist', ['li:nth-of-type(2) span']);
  await page.mouse.click(itemSpot.first.x, itemSpot.first.y);
  await startAtEnd(page, itemSpot.id);
  const list = await typeKeys(page, task, 'a list item');
  await leave(page);

  // Myra's chat, which her button opens with the cursor in the input. What is typed is cleared and the chat closed, so
  // the find that follows opens it as it would on a board that was never typed into.
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await page.waitForFunction(() => document.activeElement?.id === 'mcInput');
  await still(page);
  const chat = await typeKeys(page, task, "Myra's chat");
  await page.fill('#mcInput', '');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await quiet(page);

  return {
    noteKeyTaskMs: note.perKeyMs,
    noteKeyP95Ms: note.p95Ms,
    noteKeyScriptMs: script.perKeyMs,
    notePauseTaskMs,
    titleKeyTaskMs: title.perKeyMs,
    titleKeyP95Ms: title.p95Ms,
    listKeyTaskMs: list.perKeyMs,
    listKeyP95Ms: list.p95Ms,
    chatKeyTaskMs: chat.perKeyMs,
    chatKeyP95Ms: chat.p95Ms,
  };
}
