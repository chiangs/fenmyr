// The doc step of tests/perf.ts: a doc of about 5000 words opened, scrolled from top to bottom at half width and at the full
// page, and the window resized once. The doc viewer's desk is frosted glass (#623), which the board behind it is blurred
// for, so this is where its cost would show: in the time to open, in the main thread's time per scroll frame, and in the
// wall time per frame, which a slow blur makes longer than the screen's refresh. Then forty keys typed into it.
import type { ElectronApplication, Page } from 'playwright';
import type { Board } from './launch.ts';
import { type Task, typeKeys } from './perfTyping.ts';
import { quiet, still } from './settled.ts';

const WORDS = 5000;
// each paragraph is four of these sentences, 26 words each
const SENTENCE = (n: number) =>
  `Sentence ${n} of a long page, with enough plain words in it that the doc is full of text and a selection has something to hold.`;
const PER_PARAGRAPH = 4 * 26;
const PARAGRAPHS = Math.ceil(WORDS / PER_PARAGRAPH);
const FRAMES = 120;
// the narrower window the page is resized to, and the least a page of this many words stands tall
const RESIZED = { width: 1100, height: 760 };
const LEAST_SCROLL = 3000;

export const docBoard = (): Board => {
  const paragraph = (n: number) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: [0, 1, 2, 3].map(i => SENTENCE(n * 4 + i)).join(' ') }],
  });
  const doc = { type: 'doc', content: Array.from({ length: PARAGRAPHS }, (_, n) => paragraph(n)) };
  const card = { id: 'doc', type: 'doc', x: 0, y: 0, w: 240, h: 52, r: 0, color: 'white', text: 'A long doc', doc };
  return {
    id: 'doc5k',
    name: 'A doc of 5000 words',
    cards: [card],
    links: [],
    tray: [],
    view: { x: 300, y: 200, z: 1 },
  };
};

export type DocMetrics = {
  docOpenMs: number;
  docOpenTaskMs: number;
  docScrollMsPerFrame: number;
  docScrollTaskMsPerFrame: number;
  docWideScrollMsPerFrame: number;
  docWideScrollTaskMsPerFrame: number;
  docResizeTaskMs: number;
  docKeyTaskMs: number;
  docKeyP95Ms: number;
};

export async function measureDoc(page: Page, app: ElectronApplication, task: Task): Promise<DocMetrics> {
  const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(() => window.__fenmyr.openBoard('doc5k'));
  await page.waitForSelector('#cards [data-id="doc"]');
  await still(page);
  // on its icon, away from its title, which a double-click would edit
  const box = await page.locator('#cards [data-id="doc"]').boundingBox();
  if (!box) throw new Error('the doc card is not on the board');

  await page.evaluate(() =>
    addEventListener('dblclick', () => Reflect.set(window, 'docClickAt', performance.now()), {
      capture: true,
      once: true,
    }),
  );
  let docOpenMs = 0;
  const docOpenTaskMs = await task(async () => {
    await page.mouse.dblclick(box.x + 12, box.y + 15);
    docOpenMs = await page.evaluate(async paragraphs => {
      // as soon as the page has them all, which a poll on a timer would round up to its step
      await new Promise<void>(done => {
        const all = () => document.querySelectorAll('.dv-prose p').length >= paragraphs;
        if (all()) return done();
        const watch = new MutationObserver(() => {
          if (!all()) return;
          watch.disconnect();
          done();
        });
        watch.observe(document.body, { childList: true, subtree: true });
      });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - Number(Reflect.get(window, 'docClickAt'));
    }, PARAGRAPHS);
  });
  // opening puts the caret at the end a moment later, which scrolls the doc there; wait for it, then start from the top
  await page.waitForFunction(() => document.activeElement?.classList.contains('dv-prose') === true);
  await still(page);

  // the page scrolled from its top to its end, a step each frame
  const scroll = async () => {
    let ms = 0;
    const taskMs = await task(async () => {
      const done = await page.evaluate(async n => {
        const pg = document.getElementById('dvPage');
        if (!pg) throw new Error('the doc viewer has no page');
        const total = pg.scrollHeight - pg.clientHeight;
        pg.scrollTop = 0;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const t = performance.now();
        for (let i = 1; i <= n; i++) {
          pg.scrollTop = (total * i) / n;
          await new Promise(r => requestAnimationFrame(r));
        }
        return { ms: performance.now() - t, total, reached: pg.scrollTop };
      }, FRAMES);
      if (done.total < LEAST_SCROLL || done.reached < done.total - 2)
        throw new Error(
          `the doc scrolled ${done.reached} of ${done.total}px, which is not all of a ${WORDS} word page`,
        );
      ms = done.ms;
    });
    return { perFrame: ms / FRAMES, taskPerFrame: taskMs / FRAMES };
  };
  const half = await scroll();
  await page.click('#dvWide');
  await still(page);
  const wide = await scroll();

  const width = await page.evaluate(() => innerWidth);
  const docResizeTaskMs = await task(async () => {
    await app.evaluate(
      ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setSize(size.width, size.height),
      RESIZED,
    );
    await page.waitForFunction(w => innerWidth !== w, width);
    await frames();
  });

  // Last, so the scrolling and the resize above read the page as they always did. The caret goes to the end of the page, as
  // opening the doc put it there.
  await page.focus('.dv-prose');
  await page.keyboard.press('Control+End');
  await still(page);
  const typed = await typeKeys(page, task, 'the doc');
  await quiet(page);
  return {
    docOpenMs,
    docOpenTaskMs,
    docScrollMsPerFrame: half.perFrame,
    docScrollTaskMsPerFrame: half.taskPerFrame,
    docWideScrollMsPerFrame: wide.perFrame,
    docWideScrollTaskMsPerFrame: wide.taskPerFrame,
    docResizeTaskMs,
    docKeyTaskMs: typed.perKeyMs,
    docKeyP95Ms: typed.p95Ms,
  };
}
