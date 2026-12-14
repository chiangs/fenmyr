// A window that is watched but left alone runs no script frame by frame, and the bars still follow the board. The shared
// loop (whileLooking in src/web/ui/away.ts) used to run in every frame, which made Chrome bring every running CSS
// animation's style up to date 60 times a second; now it runs after something changes and stops once the board has
// settled. This counts the main thread's frames in a window with Myra calm (so her canvas rests), and then makes each
// kind of change that nothing announces and checks that the selection bar and the resize corner end up on the card.
import assert from 'node:assert';
import { calm } from './support/calm.ts';
import * as counts from './support/idleCounts.ts';
import { launch } from './support/launch.ts';
import { between, mark, startTrace } from './support/trace.ts';

declare global {
  interface Window {
    watchedFrames: Record<string, number>;
  }
}

// four notes in a row, two of them wired together, and no collection: a collection lays itself out again when a plan is
// worked out, which touches its cards and wakes the loop by itself
const note = (id: string, x: number) => ({
  id,
  type: 'note',
  x,
  y: 500,
  w: 220,
  h: 140,
  r: 0,
  color: 'white',
  text: `Note ${id}`,
});
const BOARD = {
  id: 'watch',
  name: 'Watched',
  cards: [note('n1', 0), note('n2', 260), note('n3', 520), note('n4', 780)],
  links: [
    { id: 'L1', a: 'n1', b: 'n2' },
    { id: 'L2', a: 'n3', b: 'n4', arrow: true },
  ],
  tray: [],
  view: { x: 160, y: 140, z: 1 },
};

const WINDOW_MS = 2000;
// Calm keeps Myra's body and her props still but not her blink, so her canvas is drawn as her eyes shut and again as
// they open, every 3.3 s, and a timer or two ask for a frame as well: a window with nobody touching it still draws a
// frame or two a second. A loop that ran in every frame would draw 60.
const MAX_FRAMES_PER_SECOND = 4;
// the frames of her blink in a window of this length: two to four. Moving, she is drawn 60 times in it.
const BLINK_FRAMES = 6;

const l = await launch({
  boards: [BOARD],
  open: 'watch',
  settings: { motion: true, tilt: true, myraCalm: 'calm' },
  prepare: async context => {
    await counts.install(context);
    // the frames each canvas draws: every one of Myra's starts with one clearRect
    await context.addInitScript(() => {
      const frames: Record<string, number> = {};
      window.watchedFrames = frames;
      const real = CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect = function (this: CanvasRenderingContext2D, ...a) {
        const id = this.canvas.id || this.canvas.className || '(anon)';
        frames[id] = (frames[id] ?? 0) + 1;
        return real.apply(this, a);
      };
    });
  },
});
const { page, app } = l;
const cdp = await app.context().newCDPSession(page);

// the window is watched: it has focus and has just had input, so the away signal is off whatever the test runner did
const watched = async () => {
  await page.evaluate(() => {
    dispatchEvent(new Event('focus'));
    window.__fenmyr.bdActive(0);
    window.__fenmyr.awayCheck();
  });
  assert.strictEqual(await page.evaluate(() => window.__fenmyr.isAway()), false, 'the window is watched');
};
// Waits for the page to run no frame for a while, which is the loop having stopped. A loop that never stops is not for
// this to say: the count that follows does, with how many frames it drew.
const rests = async () => {
  await calm(page);
  await counts.quiet(page, 700, 4000).catch(() => undefined);
};

// Counts the main thread's frames and the frames each canvas draws in a window of `ms`, with no input
async function look(ms: number) {
  await watched();
  await rests();
  const trace = await startTrace(cdp);
  await page.evaluate(() => {
    for (const id of Object.keys(window.watchedFrames)) delete window.watchedFrames[id];
  });
  await mark(page, 'window-start');
  // sleeps on purpose: the window is the measurement
  await page.waitForTimeout(ms);
  await mark(page, 'window-end');
  const canvases = await page.evaluate(() => ({ ...window.watchedFrames }));
  const events = between(await trace.stop(), 'window-start', 'window-end');
  await watched();
  return { frames: events.filter(e => e.name === 'BeginMainThreadFrame').length, canvases };
}

const idle = async (name: string) => {
  const { frames, canvases } = await look(WINDOW_MS);
  const perSecond = (frames * 1000) / WINDOW_MS;
  assert.ok(
    perSecond <= MAX_FRAMES_PER_SECOND,
    `${name}: the main thread drew ${frames} frames in ${WINDOW_MS} ms (${perSecond.toFixed(1)} a second), more than ${MAX_FRAMES_PER_SECOND} a second`,
  );
  assert.deepStrictEqual(
    Object.keys(canvases).filter(id => id !== 'goo'),
    [],
    `${name}: a canvas that is not Myra's drew while nobody touched the window`,
  );
  assert.ok(
    (canvases.goo ?? 0) <= BLINK_FRAMES,
    `${name}: Myra's canvas drew ${canvases.goo} frames in ${WINDOW_MS} ms, and calm lets her draw only her blink, not up to 60`,
  );
  console.log(`ok    ${name}: ${frames} frames in ${WINDOW_MS} ms`);
};

// Where the bar, the card and the resize corner are, read in the page: the bar sits just above the card, or just under it
// where there is no room above, over some of its width, and not faded out for a gesture, and the corner is on the card's
// bottom right
type Where = {
  above: number;
  below: number;
  overlap: boolean;
  paused: boolean;
  corner: string;
  expected: string;
  bar: string;
  ok: boolean;
};
// `always` gives it however it stands, and without it only when it is as it should be, which is what a wait asks for
function where({ id, always }: { id: string; always: boolean }): Where | null {
  const bar = document.getElementById('selbar')?.getBoundingClientRect(),
    card = document.querySelector(`#cards [data-id="${id}"]`)?.getBoundingClientRect(),
    c = window.__fenmyr.board.cards.find(k => k.id === id),
    rh = document.getElementById('rh');
  if (!bar || !card || !c || !rh) throw new Error(`no bar, card ${id} or corner on the page`);
  const above = Math.round(card.top - bar.bottom),
    below = Math.round(bar.top - card.bottom),
    overlap = bar.left < card.right && card.left < bar.right,
    // a view that is still moving pauses the bar from the next frame on, so it counts as paused already
    paused =
      !!document.getElementById('selbar')?.classList.contains('paused') ||
      !!document.getElementById('stage')?.classList.contains('moving'),
    corner = `${rh.style.left} ${rh.style.top}`,
    expected = `${c.x + c.w}px ${c.y + c.h}px`,
    at = `bar ${Math.round(bar.left)},${Math.round(bar.top)} to ${Math.round(bar.right)},${Math.round(bar.bottom)}, card ${Math.round(card.left)},${Math.round(card.top)} to ${Math.round(card.right)},${Math.round(card.bottom)}`;
  // the turn dot's room, 42 px, stands between the bar and the top of a card that can turn
  const near = (above >= 0 && above <= 70) || (below >= 0 && below <= 40);
  // the page writes a position to three places of decimals
  const on =
    Math.abs(parseFloat(rh.style.left) - (c.x + c.w)) < 0.01 && Math.abs(parseFloat(rh.style.top) - (c.y + c.h)) < 0.01;
  const ok = !paused && near && overlap && on;
  return always || ok ? { above, below, overlap, paused, corner, expected, bar: at, ok } : null;
}

// With no input at all, waits for the bar and the corner to reach the card. It is polled on a timer, as a poll made in
// every frame is a frame that the loop under test would not have asked for.
async function follows(id: string, what: string) {
  const reached = await page
    .waitForFunction(where, { id, always: false }, { polling: 100, timeout: 10000 })
    .then(() => true)
    .catch((e: unknown) => {
      if (e instanceof Error && e.name === 'TimeoutError') return false;
      throw e;
    });
  // read again only to say what was wrong: a second look at a board that has moved since would fail a wait that passed
  const w = reached ? null : await page.evaluate(where, { id, always: true });
  assert.ok(reached, `${what}: the bar and the corner did not reach ${id}: ${JSON.stringify(w)}`);
}

// One notch of the wheel, waited on until the board is drawn where it took it: until then the bar still stands by its
// card from before, which is what a wait for the bar asks for.
async function notch(dy: number) {
  const from = await page.evaluate(() => document.getElementById('world')?.style.transform ?? '');
  await page.mouse.wheel(0, dy);
  await page.waitForFunction(from => document.getElementById('world')?.style.transform !== from, from, {
    polling: 100,
    timeout: 10000,
  });
}

// a pointer move, as the page sees one: input, which is what puts the bar up after a selection made by code
const input = () => page.evaluate(() => dispatchEvent(new PointerEvent('pointermove')));
const selectByCode = (ids: string[]) => page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
const select = async (ids: string[]) => {
  await selectByCode(ids);
  await input();
};
const cardAt = (id: string) =>
  page.evaluate(id => {
    const k = window.__fenmyr.board.cards.find(c => c.id === id);
    return k && { x: k.x, y: k.y };
  }, id);

try {
  // (a) nobody touches the window, in each state a person leaves it
  await idle('nothing selected');
  await select(['n2']);
  await follows('n2', 'one card selected');
  await idle('one card selected');
  await select(['n1', 'n3']);
  await page.waitForFunction(() => document.getElementById('rh')?.classList.contains('on'), null, { polling: 100 });
  await idle('two cards selected');
  await page.evaluate(() => window.__fenmyr.selectWire('L1'));
  await input();
  await page.waitForFunction(() => document.getElementById('selbar')?.classList.contains('on'), null, { polling: 100 });
  await idle('a wire selected');
  await select(['n2']);
  await follows('n2', 'one card selected again');

  // (b) a change that no input makes, and that no event says: the bar and the corner still end up on the card
  const start = await cardAt('n2');
  assert.ok(start, 'n2 is on the board');
  // as Myra's reply would move it: the card glides there
  await page.evaluate(
    ({ x, y }) => window.__fenmyr.applyMyra({ say: 'There.', move: [{ id: 'n2', x: x + 260, y: y - 180 }] }, 'q'),
    start,
  );
  await follows('n2', "Myra's move");
  // as a layout pass moves it: the model and the element change, and nothing says so, once the loop has stopped
  await rests();
  await page.evaluate(() => {
    const c = window.__fenmyr.board.cards.find(k => k.id === 'n2');
    const el = document.querySelector<HTMLElement>('#cards [data-id="n2"]');
    if (!c || !el) throw new Error('no n2');
    c.x -= 200;
    c.y += 150;
    el.style.left = `${c.x}px`;
    el.style.top = `${c.y}px`;
  });
  await follows('n2', 'a card moved by its element alone');
  // as a selection that code makes would: the bar and the corner go to the other card
  await rests();
  await selectByCode(['n4']);
  await follows('n4', 'a selection made by code');
  await rests();
  await selectByCode(['n2']);
  await follows('n2', 'the selection back');
  // as a picker that opens, a crop or a tag asks for it: the bar is to be built again, which it says by emptying its key.
  // It waits two seconds, as Myra's bubble starts a transition now and then, which wakes the loop for a moment.
  await rests();
  await page.evaluate(() => {
    const bar = document.getElementById('selbar');
    if (bar) bar.dataset.key = '';
  });
  await page
    .waitForFunction(() => document.getElementById('selbar')?.dataset.key !== '', null, {
      polling: 100,
      timeout: 2000,
    })
    .catch(() => {
      throw new Error('the bar was asked to be built again, and nothing woke the loop that builds it');
    });
  await follows('n2', 'the bar built again');

  // (c) a drag and the wheel, with the pointer, still keep the bar on its card
  const box = await page.locator('#cards [data-id="n2"]').boundingBox();
  assert.ok(box, 'n2 has a box');
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy - 60, { steps: 8 });
  await page.mouse.move(cx + 240, cy - 120, { steps: 8 });
  await page.mouse.up();
  await follows('n2', 'after a drag');
  const after = await page.locator('#cards [data-id="n2"]').boundingBox();
  assert.ok(after, 'n2 still has a box');
  await page.mouse.move(after.x + after.width / 2, after.y + after.height / 2);
  await notch(-90);
  await follows('n2', 'after the wheel pans');
  await page.keyboard.down('Control');
  for (let i = 0; i < 2; i++) await notch(-120);
  await follows('n2', 'after zooming in with the wheel');
  for (let i = 0; i < 3; i++) await notch(120);
  await page.keyboard.up('Control');
  await follows('n2', 'after zooming out with the wheel');

  // (d) her answer waits as a plan, which no card and no input announces: the board shows its preview. Her words fade in
  // and out with transitions, any of which would wake the loop, so there are none while it arrives.
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.id = 'noMotion';
    style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
    document.head.append(style);
  });
  await rests();
  await page.evaluate(() => window.__fenmyr.answerMyra({ say: 'Shall I clear that one?', remove: ['n3'] }, 'q'));
  await page
    .waitForFunction(() => document.querySelectorAll('#planPreview .pp-box').length > 0, null, {
      polling: 100,
      timeout: 10000,
    })
    .catch(() => {
      throw new Error('a plan waits, and the board shows no preview of it: nothing woke the loop that draws it');
    });
  await page.evaluate(() => document.getElementById('noMotion')?.remove());

  // and it stops again once the board has settled
  await page.mouse.move(5, 5);
  await idle('after all of that, with a plan waiting');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('watchedIdle ok');
} finally {
  await l.close();
}
