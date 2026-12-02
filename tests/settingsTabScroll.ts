// The Settings tab strip (#664). The pill overshoots as it lands on the last tab, and that overshoot must stay inside the
// band around the strip, so no scrollbar shows for a few frames. Each move is paused and stepped through every 2 ms of its
// transitions, so a slow runner's sparse frames can't skip the overshoot. A window too narrow for the tabs scrolls the
// band, the track covers every tab, and End brings the last tab into view.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const l = await launch({ settings: { motion: true } });
const { page } = l;
await page.click('#gearBtn');
await still(page);

const tabs = await page.$$eval('#setTabs [data-tab]', bs => bs.map(b => b.getAttribute('data-tab') ?? ''));
const last = tabs.at(-1) ?? '';
assert.ok(tabs.length > 2 && last, 'Settings has its tabs');

type Step = { past: number; scrolling: string[] };

// clicks the last tab, pauses the transitions that starts, and at every 2 ms of them reads how far the pill's right edge
// is past the strip's padding edge, and which boxes from the strip up to the Settings body can scroll sideways
const moveToLast = () =>
  page.evaluate(target => {
    const strip = document.querySelector<HTMLElement>('#setTabs'),
      button = strip?.querySelector<HTMLElement>(`[data-tab="${target}"]`),
      body = strip?.closest<HTMLElement>('.set-body');
    if (!strip || !button || !body) throw new Error('no Settings tabs');
    const boxes: HTMLElement[] = [];
    for (let el: HTMLElement | null = strip; el && el !== body.parentElement; el = el.parentElement) boxes.push(el);
    button.click();
    const moves = strip.getAnimations({ subtree: true }),
      end = Math.max(0, ...moves.map(a => Number(a.effect?.getComputedTiming().endTime ?? 0))),
      steps: Step[] = [];
    for (const a of moves) a.pause();
    for (let t = 0; t <= end; t += 2) {
      for (const a of moves) a.currentTime = t;
      const pill = getComputedStyle(strip, '::before'),
        x = parseFloat(pill.translate.split(' ')[0] ?? '0') || 0;
      steps.push({
        past: x + parseFloat(pill.width) - strip.clientWidth,
        scrolling: boxes
          .filter(b => /auto|scroll/.test(getComputedStyle(b).overflowX) && b.scrollWidth > b.clientWidth)
          .map(b => b.id || b.className),
      });
    }
    for (const a of moves) a.finish();
    return { moves: moves.length, steps };
  }, last);

for (const from of tabs.slice(0, -1)) {
  await page.click(`#setTabs [data-tab="${from}"]`);
  await still(page);
  const { moves, steps } = await moveToLast(),
    furthest = Math.max(...steps.map(s => s.past)),
    flashed = steps.filter(s => s.scrolling.length);
  assert.ok(
    moves > 0 && steps.length > 50,
    `the move from ${from} starts transitions (${moves}, ${steps.length} steps)`,
  );
  assert.ok(
    furthest > 0,
    `the pill overshoots the strip's edge from ${from}, so this move tests the room (${furthest} px)`,
  );
  assert.deepStrictEqual(
    flashed,
    [],
    `moving from ${from} to ${last} makes nothing scroll sideways at any step (${flashed.length} of ${steps.length})`,
  );
}

const fit = () =>
  page.evaluate(() => {
    const strip = document.querySelector<HTMLElement>('#setTabs'),
      band = strip?.parentElement,
      end = strip?.lastElementChild;
    if (!strip || !band || !end) throw new Error('no Settings tabs');
    const s = strip.getBoundingClientRect(),
      b = band.getBoundingClientRect(),
      e = end.getBoundingClientRect();
    return {
      bandScrolls: band.scrollWidth > band.clientWidth,
      trackRight: s.right,
      lastRight: e.right,
      lastLeft: e.left,
      bandLeft: b.left,
      bandRight: b.left + band.clientLeft + band.clientWidth,
    };
  });

const wide = await fit();
assert.strictEqual(wide.bandScrolls, false, 'at the usual width the tabs fit and nothing scrolls');

await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(380, 700));
await page.waitForFunction(() => window.innerWidth <= 380);
await page.click(`#setTabs [data-tab="${tabs[0]}"]`);
await still(page);
const narrow = await fit();
assert.strictEqual(narrow.bandScrolls, true, 'a window too narrow for the tabs scrolls the band');
assert.ok(
  narrow.lastRight <= narrow.trackRight + 0.5,
  `the track covers every tab (last tab ends at ${narrow.lastRight}, the track at ${narrow.trackRight})`,
);
assert.ok(narrow.lastRight > narrow.bandRight, 'the last tab starts out of view');

await page.focus('#setTabs button.on');
await page.keyboard.press('End');
await still(page);
const ended = await fit();
assert.ok(
  ended.lastLeft >= ended.bandLeft - 0.5 && ended.lastRight <= ended.bandRight + 0.5,
  `End brings the last tab into view (${ended.lastLeft}-${ended.lastRight} in ${ended.bandLeft}-${ended.bandRight})`,
);

await l.close();
console.log('SETTINGS TAB SCROLL OK');
