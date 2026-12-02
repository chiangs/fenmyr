// The Settings tab strip (#664). The pill overshoots as it lands on the last tab, and that overshoot must stay inside the
// band around the strip, so no scrollbar shows for a few frames. Every frame of each move is read, not only the end. A
// window too narrow for the tabs scrolls the band, the track covers every tab, and End brings the last tab into view.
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

type Frame = { past: number; scrolling: string[] };

// each frame from the click until every transition has ended: how far the pill's right edge is past the strip's padding
// edge, and which boxes from the strip up to the Settings body can scroll sideways
const moveToLast = (): Promise<Frame[]> =>
  page.evaluate(
    ([target, limit]) =>
      new Promise<Frame[]>(resolve => {
        const strip = document.querySelector<HTMLElement>('#setTabs'),
          button = strip?.querySelector<HTMLElement>(`[data-tab="${target}"]`),
          body = strip?.closest<HTMLElement>('.set-body');
        if (!strip || !button || !body) throw new Error('no Settings tabs');
        const boxes: HTMLElement[] = [];
        for (let el: HTMLElement | null = strip; el && el !== body.parentElement; el = el.parentElement) boxes.push(el);
        const frames: Frame[] = [],
          start = performance.now();
        let moved = false;
        const read = () => {
          const pill = getComputedStyle(strip, '::before'),
            x = parseFloat(pill.translate.split(' ')[0] ?? '0') || 0;
          frames.push({
            past: x + parseFloat(pill.width) - strip.clientWidth,
            scrolling: boxes
              .filter(b => /auto|scroll/.test(getComputedStyle(b).overflowX) && b.scrollWidth > b.clientWidth)
              .map(b => b.id || b.className),
          });
          const running = strip.getAnimations({ subtree: true }).length > 0;
          moved ||= running;
          if ((moved && !running) || performance.now() - start > limit) resolve(frames);
          else requestAnimationFrame(read);
        };
        button.click();
        requestAnimationFrame(read);
      }),
    [last, 3000] as const,
  );

for (const from of tabs.slice(0, -1)) {
  await page.click(`#setTabs [data-tab="${from}"]`);
  await still(page);
  const frames = await moveToLast(),
    furthest = Math.max(...frames.map(f => f.past)),
    flashed = frames.filter(f => f.scrolling.length);
  assert.ok(
    frames.length > 3 && frames.length < 120,
    `the move from ${from} was read over several frames and ended (${frames.length})`,
  );
  assert.ok(
    furthest > 0,
    `the pill overshoots the strip's edge from ${from}, so this move tests the room (${furthest} px)`,
  );
  assert.deepStrictEqual(
    flashed,
    [],
    `moving from ${from} to ${last} makes nothing scroll sideways in any frame (${flashed.length} of ${frames.length})`,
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
