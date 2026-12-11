// Ticking off the last item of a checklist with two or more items sends confetti up from the top-left corner of the card
// like a firework, fast at first, leaning left, then curving over and dropping: 12 squares in the chip colours, each to
// its own spot, gone with their animations once they land. Unticking, undo and redo, a list that
// opens finished, a one-item list, calm mode and the system's reduce motion make none, and a second finish makes new ones.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const base = { x: 0, y: 0, w: 220, r: 0, color: 'white' };
const checklist = (id: string, x: number, n: number, done: number) => ({
  ...base,
  id,
  type: 'checklist',
  x,
  y: 400,
  h: 60 + n * 28,
  items: Array.from({ length: n }, (_, i) => ({ t: `Step ${i + 1}`, done: i < done })),
});
const board = {
  id: 'b',
  name: 'Burst',
  cards: [checklist('short', 0, 3, 2), checklist('one', 260, 1, 0), checklist('full', 520, 3, 3)],
  links: [],
  tray: [],
  view: { x: 400, y: 200, z: 1 },
};
const other = { ...board, id: 'b2', name: 'Finished', cards: [checklist('full2', 0, 2, 2)] };

declare global {
  interface Window {
    __bursts: { count: number; hold: boolean; last: HTMLElement | null };
  }
}

const l = await launch({
  boards: [board, other],
  open: 'b',
  // motion is off by default in a test launch, which is the calm mode the burst stays out of
  settings: { motion: true },
  // counts every burst from the first load, and holds one still the moment it is added when asked, so a check reads it
  // mid-flight without racing its 1000 ms
  prepare: async context => {
    await context.addInitScript(() => {
      window.__bursts = { count: 0, hold: false, last: null };
      addEventListener('DOMContentLoaded', () => {
        new MutationObserver(records => {
          for (const r of records)
            for (const n of r.addedNodes) {
              if (!(n instanceof HTMLElement) || !n.classList.contains('list-burst')) continue;
              window.__bursts.count++;
              window.__bursts.last = n;
              if (window.__bursts.hold) for (const a of n.getAnimations({ subtree: true })) a.pause();
            }
        }).observe(document.body, { childList: true, subtree: true });
      });
    });
  },
});
const { page } = l;
const c = checks({ progress: true });
const { check } = c;

const count = () => page.evaluate(() => window.__bursts.count);
const tick = (id: string, item = 'li:last-child') => page.click(`#cards .card[data-id="${id}"] ${item} input`);
const done = (id: string) =>
  page.evaluate(
    id =>
      [...document.querySelectorAll(`#cards .card[data-id="${id}"] li input`)].map(
        i => i instanceof HTMLInputElement && i.checked,
      ),
    id,
  );
// what a step left behind once the page is quiet: any burst has landed and any undo step is taken
const settle = () => quiet(page);
async function none(what: string, step: () => Promise<void>) {
  const before = await count();
  await step();
  await settle();
  assert.strictEqual(await count(), before, `${what} makes no burst`);
}

// The held burst about halfway through (520 ms of 1000): each square's translate, its background, and the colours the theme's chips have
async function midFlight() {
  return page.evaluate(() => {
    const burst = window.__bursts.last;
    if (!burst) throw new Error('no burst');
    const squares = [...burst.children].filter(e => e instanceof HTMLElement);
    for (const a of burst.getAnimations({ subtree: true })) a.currentTime = 520;
    const chips = [
      '--pink-deep',
      '--card-pink',
      '--card-butter',
      '--card-mint',
      '--card-lilac',
      '--card-sky',
      '--card-peach',
    ].map(t => {
      const p = document.createElement('div');
      p.style.background = `var(${t})`;
      burst.append(p);
      const colour = getComputedStyle(p).backgroundColor;
      p.remove();
      return colour;
    });
    return {
      connected: burst.isConnected,
      animations: burst.getAnimations({ subtree: true }).length,
      moves: squares.map(s => getComputedStyle(s).translate),
      colours: squares.map(s => getComputedStyle(s).backgroundColor),
      chips,
    };
  });
}
// the held burst at a moment of its flight: where it starts against the card, and each square's centre against that start.
// The moment is counted from when the flight starts, past any delay the lag run puts before it.
const flightAt = (ms: number) =>
  page.evaluate(ms => {
    const burst = window.__bursts.last;
    if (!burst) throw new Error('no burst');
    for (const a of burst.getAnimations({ subtree: true })) a.currentTime = ms + (a.effect?.getTiming().delay ?? 0);
    const o = burst.getBoundingClientRect(),
      card = document.querySelector('#cards .card[data-id="short"]')?.getBoundingClientRect();
    if (!card) throw new Error('no card');
    return {
      fromTopLeft: [o.left - card.left, o.top - card.top],
      squares: [...burst.children].map(e => {
        const r = e.getBoundingClientRect();
        return { x: r.left + r.width / 2 - o.left, y: r.top + r.height / 2 - o.top };
      }),
    };
  }, ms);
const release = () =>
  page.evaluate(() => {
    window.__bursts.hold = false;
    for (const a of window.__bursts.last?.getAnimations({ subtree: true }) ?? []) a.play();
  });
// once it lands: out of the page, and no animation left on it or on anything in it
async function landed() {
  await page.waitForFunction(() => !document.querySelector('.list-burst'));
  const left = await page.evaluate(() => {
    const burst = window.__bursts.last;
    const inPage = document.getAnimations().filter(a => {
      const t = a.effect instanceof KeyframeEffect ? a.effect.target : null;
      return t instanceof Element && !!t.closest('.list-burst');
    }).length;
    return { connected: !!burst?.isConnected, inPage, onSquares: burst?.getAnimations({ subtree: true }).length ?? 0 };
  });
  assert.deepStrictEqual(left, { connected: false, inPage: 0, onSquares: 0 }, 'the burst and its animations are gone');
}

let first: string[] = [];
try {
  await check('a board that opens with a finished list makes no burst', async () => {
    await settle();
    assert.strictEqual(await count(), 0, 'none on the first board');
    await none('opening another board with a finished list', async () => {
      await page.evaluate(() => window.__fenmyr.openBoard('b2'));
      await page.waitForFunction(() => document.querySelector('#cards .card[data-id="full2"]'));
      await page.evaluate(() => window.__fenmyr.openBoard('b'));
      await page.waitForFunction(() => document.querySelector('#cards .card[data-id="short"]'));
    });
  });

  await check(
    'ticking the last item of a three-item list sends 12 squares, each its own way, in the chip colours',
    async () => {
      await page.evaluate(() => {
        window.__bursts.hold = true;
      });
      await tick('short');
      assert.strictEqual(await count(), 1, 'one burst');
      assert.strictEqual(await page.locator('.list-burst').count(), 1, 'one burst in the page');
      assert.strictEqual(await page.locator('#world > .list-burst > i').count(), 12, '12 squares in #world');
      const mid = await midFlight();
      assert.strictEqual(mid.animations, 24, 'each square runs its rise and its fall');
      assert.strictEqual(new Set(mid.moves).size, 12, `every square is somewhere else: ${mid.moves.join(', ')}`);
      assert.ok(!mid.moves.includes('none') && !mid.moves.includes('0px'), 'every square has moved');
      for (const colour of mid.colours)
        assert.ok(mid.chips.includes(colour), `${colour} is one of ${mid.chips.join(', ')}`);
      assert.strictEqual(new Set(mid.colours).size, 7, 'every chip colour is used');
      first = mid.moves;
    },
  );

  await check('it starts inside the top-left corner, leaves fast, leans left, then curves over and drops', async () => {
    const start = await flightAt(0);
    for (const d of start.fromTopLeft)
      assert.ok(Math.abs(d - 16) < 1.5, `starts 16 px in from the card's top-left corner: ${start.fromTopLeft}`);
    for (const s of start.squares)
      assert.ok(Math.hypot(s.x, s.y) < 1, `every square starts there: ${JSON.stringify(s)}`);
    // each square's highest point, from the flight every 25 ms up to well past where any of them turns over
    const path: Awaited<ReturnType<typeof flightAt>>[] = [];
    for (let ms = 25; ms <= 600; ms += 25) path.push(await flightAt(ms));
    const peaks = start.squares.map((_, i) => Math.min(...path.map(p => p.squares[i]?.y ?? 0)));
    const early = await flightAt(100),
      end = await flightAt(990);
    peaks.forEach((peak, i) => {
      const y100 = early.squares[i]?.y ?? 0,
        y990 = end.squares[i]?.y ?? 0;
      assert.ok(peak < -25, `square ${i} rises: its highest is ${peak}`);
      assert.ok(y100 < peak / 2, `square ${i} is more than halfway to its highest by 100 ms: ${y100} of ${peak}`);
      assert.ok(y990 > peak + 50, `square ${i} curves over and drops: ${peak} then ${y990}`);
    });
    const meanX = end.squares.reduce((sum, s) => sum + s.x, 0) / end.squares.length;
    assert.ok(meanX < 0, `the burst leans left, away from the card: the squares end ${meanX} px across on average`);
  });

  await check('once it lands the burst is gone, with no animation left', async () => {
    await release();
    await landed();
  });

  await check('unticking an item makes no burst', async () => {
    await none('unticking', () => tick('short'));
    assert.deepStrictEqual(await done('short'), [true, true, false], 'the last item is unticked');
  });

  await check('undo and redo of the finishing tick make no burst', async () => {
    const before = await count();
    await tick('short');
    await settle();
    assert.strictEqual(await count(), before + 1, 'the tick itself bursts');
    // off the checkbox, where the keys would go to it
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    await none('undo', () => page.keyboard.press('Control+z'));
    assert.deepStrictEqual(await done('short'), [true, true, false], 'undo unticked it');
    await none('redo', () => page.keyboard.press('Control+Shift+z'));
    assert.deepStrictEqual(await done('short'), [true, true, true], 'redo ticked it again');
  });

  await check('a one-item list ticked makes no burst', async () => {
    await none('ticking a one-item list', () => tick('one'));
    assert.deepStrictEqual(await done('one'), [true], 'it is ticked');
  });

  await check('calm mode makes no burst', async () => {
    await tick('short');
    await settle();
    await page.evaluate(() => document.body.classList.add('calm'));
    try {
      await none('a finish in calm mode', () => tick('short'));
    } finally {
      await page.evaluate(() => document.body.classList.remove('calm'));
    }
  });

  await check('the system’s reduce motion makes no burst', async () => {
    await tick('short');
    await settle();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    try {
      await none('a finish with reduce motion', () => tick('short'));
    } finally {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
  });

  await check('a second finish on the same card bursts again, with new squares', async () => {
    await tick('short');
    await settle();
    const before = await count();
    await page.evaluate(() => {
      window.__bursts.hold = true;
    });
    await tick('short');
    assert.strictEqual(await count(), before + 1, 'a new burst');
    const mid = await midFlight();
    assert.strictEqual(mid.moves.length, 12, '12 squares');
    assert.notDeepStrictEqual(mid.moves, first, 'the squares go new ways');
    await release();
    await landed();
  });
  c.done();
} finally {
  await l.close();
}
