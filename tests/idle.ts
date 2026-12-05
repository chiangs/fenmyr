// An away window draws nothing. Once the away signal is on and what is under way has finished, the page asks for no
// frames at all, nothing that is meant to rest is still moving, and Myra's canvas stays as it is; a change to the board
// from somewhere other than the person (Myra's edits, a reload) still puts the resize corner and the selection bar
// where the cards are, and then the frames stop again; a working Myra keeps moving; and Myra comes back as she was.
import assert from 'node:assert';
import { launch } from './support/launch.ts';

type Frames = { calls: number; ran: number; last: number; goo: number; gooDraws: number };
declare global {
  interface Window {
    drawn: Frames;
    firstGoo: { armed: boolean; shot: string };
    job: { end: () => void };
    realRandom: () => number;
  }
}

const l = await launch({ settings: { motion: true, tilt: true } });
const { page, app } = l;

// Counts the page's frame requests from before any of its own script runs, as tools/idle-probe.ts does.
await app.context().addInitScript(() => {
  // a mouse that hovers, as a desktop has, so the cursor's name tag is drawn and wobbles; the page's own styles don't
  // see it, and the launch's flag for it (MOUSE) leaves the page too busy for the test helpers to call it still
  const matchMedia = window.matchMedia.bind(window);
  window.matchMedia = query => matchMedia(query.includes('hover: hover') ? 'all' : query);
  const stats = { calls: 0, ran: 0, last: 0, goo: 0, gooDraws: 0 };
  window.drawn = stats;
  const request = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = cb => {
    stats.calls++;
    return request(t => {
      stats.ran++;
      stats.last = performance.now();
      cb(t);
    });
  };
  // the first frame Myra's canvas is drawn on after this is asked for, as the canvas has it when the drawing is done
  window.firstGoo = { armed: false, shot: '' };
  const proto = CanvasRenderingContext2D.prototype,
    clear = proto.clearRect;
  proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    const first = window.firstGoo;
    if (this.canvas.id === 'goo') {
      stats.goo = performance.now();
      stats.gooDraws++;
    }
    if (first.armed && this.canvas.id === 'goo') {
      first.armed = false;
      const canvas = this.canvas;
      queueMicrotask(() => {
        first.shot = canvas.toDataURL();
      });
    }
    return clear.call(this, x, y, w, h);
  };
});
await page.reload();
await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));

const frames = (): Promise<Frames> =>
  page.evaluate(() => {
    const { calls, ran, last, goo, gooDraws } = window.drawn;
    return { calls, ran, last, goo, gooDraws };
  });
// Waits on the page's own clock, polling on a timer so the wait asks for no frames itself: the count is of the app's.
const pageTime = async (ms: number) => {
  const until = await page.evaluate(ms => performance.now() + ms, ms);
  await page.waitForFunction(until => performance.now() >= until, until, { polling: 50, timeout: 20000 });
};
// no frame was asked for or drawn for this long
const quiet = (ms = 1500, what = 'the page keeps asking for frames') =>
  page
    .waitForFunction(ms => performance.now() - window.drawn.last > ms, ms, { polling: 50, timeout: 20000 })
    .catch(() => assert.fail(what));
// frames were asked for after `from`, and then no more were for a while: what a change set going has run its course
const settledAfter = async (from: Frames, what: string) => {
  await page
    .waitForFunction(ran => window.drawn.ran > ran, from.ran, { polling: 20, timeout: 4000 })
    .catch(() => assert.fail(`${what}: no frame was asked for`));
  await quiet(1200, `${what}: the page keeps asking for frames`);
};
const goo = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('#goo')?.toDataURL() ?? '');
// The window goes away. Its decorative motion takes up to a cycle to come to rest (tests/away.ts), which the frames
// don't wait for, so only the first time waits for it.
const awaySoon = async () => {
  await page.evaluate(() => {
    window.__fenmyr.bdActive(10 * 60_000);
    window.__fenmyr.awayCheck();
  });
  await page.waitForFunction(() => window.__fenmyr.isAway(), null, { polling: 50, timeout: 20000 });
  await quiet(1500, 'an away window keeps asking for frames, so it still draws');
};
// the first row of her canvas with any of her on it: her breath stretches her upwards, so where she rests shows in it
const topInk = () =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#goo');
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return -1;
    const { data, width, height } = g.getImageData(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) if ((data[(y * width + x) * 4 + 3] ?? 0) >= 128) return y;
    return -1;
  });
const away = async () => {
  await awaySoon();
  await page.waitForFunction(() => document.body.classList.contains('away'), null, { polling: 50, timeout: 20000 });
};
// input, as the page sees it
const back = () => page.evaluate(() => dispatchEvent(new PointerEvent('pointermove')));
// the cursor's name tag wobbles in an SVG animation, which asks for a frame of the page on every frame of the screen
const tag = () =>
  page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('body > .mcur .tagbg');
    return { wobbles: !!svg?.querySelector('animate'), paused: svg?.animationsPaused() ?? false };
  });
const infinite = () =>
  page.evaluate(() =>
    document
      .getAnimations()
      .flatMap(a => {
        const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
        const live = a instanceof CSSAnimation && a.playState === 'running' && target?.getClientRects().length;
        return live && a.effect?.getComputedTiming().iterations === Infinity ? [a.animationName] : [];
      })
      .sort(),
  );

type Box = { x: number; y: number; w: number; h: number };
type Boxes = { card: Box; corner: Box; bar: Box };
const boxes = (id: string) =>
  page.evaluate((id): Boxes => {
    const at = (el: Element | null) => {
      const r = el?.getBoundingClientRect();
      return { x: r?.x ?? NaN, y: r?.y ?? NaN, w: r?.width ?? NaN, h: r?.height ?? NaN };
    };
    return {
      card: at(document.querySelector(`#cards [data-id="${id}"]`)),
      corner: at(document.getElementById('rh')),
      bar: at(document.getElementById('selbar')),
    };
  }, id);
const sameBox = (a: Box, b: Box, tolerance = 0.6) =>
  [a.x - b.x, a.y - b.y, a.w - b.w, a.h - b.h].every(d => Math.abs(d) <= tolerance);
// Somebody comes back: what was placed while nobody looked is where the loop that runs again puts it.
const comeBack = async (placed: Boxes, id: string, why: string) => {
  await back();
  await page.waitForFunction(() => !document.body.classList.contains('away'));
  await pageTime(300);
  const present = await boxes(id);
  assert.ok(sameBox(placed.card, present.card), `the card did not move when someone came back (${why})`);
  assert.ok(
    sameBox(placed.corner, present.corner),
    `the corner was where the card is (${why}): ${shows(placed)} / ${shows(present)}`,
  );
  assert.ok(
    sameBox(placed.bar, present.bar),
    `the bar was where the card is (${why}): ${shows(placed)} / ${shows(present)}`,
  );
};
const shows = (b: Boxes) => `corner ${JSON.stringify(b.corner)}, bar ${JSON.stringify(b.bar)}`;

try {
  // two cards the corner and the bar can sit on, with room around them: the corner on several cards follows where they
  // are drawn, which is still on its way while a glide lasts
  const [id, next] = await page.evaluate(() => {
    const cards = window.__fenmyr.board.cards.filter(c => c.type === 'note' && !c.locked);
    const i = Math.floor(cards.length / 2),
      mid = cards[i],
      other = cards[i + 1] ?? cards[i - 1];
    if (!mid || !other) throw new Error('no two notes on the example board');
    window.__fenmyr.selectOnly([mid.id, other.id]);
    return [mid.id, other.id] as const;
  });
  await page.waitForFunction(() => document.getElementById('rh')?.classList.contains('on'));

  // the count works: a window in use draws every frame
  const t0 = await frames();
  await pageTime(400);
  assert.ok((await frames()).ran - t0.ran > 10, 'a window in use asks for frames, so a count of none means something');

  assert.deepStrictEqual(await tag(), { wobbles: true, paused: false }, 'the name tag wobbles while she is in use');

  // she is looking off to one side as the window goes away, which she cannot rest in
  await page.evaluate(() => {
    window.realRandom = Math.random;
    Math.random = () => 0.99;
  });
  await pageTime(4600);

  // away: nothing is drawn
  await away();
  const held = await goo();
  const restHeight = await topInk();
  const before = await frames();
  await pageTime(2000);
  const after = await frames();
  assert.strictEqual(after.calls - before.calls, 0, 'an away window asks for no frames in two seconds');
  assert.strictEqual(after.ran - before.ran, 0, 'and draws none');
  assert.deepStrictEqual(await infinite(), [], 'nothing that is meant to rest is still moving');
  assert.deepStrictEqual(await tag(), { wobbles: true, paused: true }, 'and the name tag holds its wobble');
  assert.strictEqual(await goo(), held, 'Myra holds still');
  assert.strictEqual(await page.evaluate(() => window.__fenmyr.isAway()), true, 'and the window is still away');
  await page.evaluate(() => {
    Math.random = window.realRandom;
  });

  // the board changes while away, as it does when Myra edits it: the corner and the bar follow the card
  const was = await boxes(id);
  // her glide starts late, as it does on a busy machine, so it ends after the half second the board's change asked for
  const lateGlide = await page.addStyleTag({ content: '#cards .card { transition-delay: 400ms !important; }' });
  const movedFrom = await frames();
  await page.evaluate(
    ([a, b]) => {
      const move = [a, b].map(id => {
        const c = window.__fenmyr.board.cards.find(k => k.id === id);
        if (!c) throw new Error('the card is gone');
        return { id, x: c.x - 400, y: c.y + 80 };
      });
      return window.__fenmyr.applyMyra({ say: 'Moved them.', move }, 'q');
    },
    [id, next] as const,
  );
  await page.waitForFunction(
    ({ id, x }) => (document.querySelector(`#cards [data-id="${id}"]`)?.getBoundingClientRect().x ?? 0) < x - 50,
    { id, x: was.card.x },
    { polling: 50, timeout: 20000 },
  );
  // she moves it with a glide of 0.6 s, and the corner and the bar have to end where the card does
  await page.waitForFunction(id => !document.querySelector(`#cards [data-id="${id}"]`)?.getAnimations().length, id, {
    polling: 50,
    timeout: 20000,
  });
  await settledAfter(movedFrom, 'after a change to the board');
  const placed = await boxes(id);
  assert.ok(
    Math.abs(placed.corner.x - was.corner.x) > 50 &&
      Math.abs(placed.bar.y - was.bar.y) + Math.abs(placed.bar.x - was.bar.x) > 20,
    `the corner and the bar moved with the card while the window was away (${JSON.stringify(was)} then ${JSON.stringify(placed)})`,
  );
  assert.strictEqual(await page.evaluate(() => window.__fenmyr.isAway()), true, 'and it is still away');
  await lateGlide.evaluate(el => (el instanceof Element ? el.remove() : undefined));
  await comeBack(placed, id, 'Myra moved the cards');
  // the rest is about one card, whose corner follows the board's record of it
  await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
  await page.waitForFunction(() => document.getElementById('rh')?.classList.contains('on'));
  await pageTime(300);

  // the view moves while away (a reload from disk and a fit both end in it): the bar follows the card on screen
  await awaySoon();
  const still0 = await boxes(id);
  // a card is drawn again where it is now, as every change to one is, with no glide to send word of it later
  const drawnFrom = await frames();
  await page.evaluate(id => {
    const c = window.__fenmyr.board.cards.find(k => k.id === id);
    if (!c) throw new Error('the card is gone');
    c.x += 200;
    window.__fenmyr.renderCard(c);
  }, id);
  await settledAfter(drawnFrom, 'after a card was drawn again');
  const drawn = await boxes(id);
  assert.ok(
    drawn.card.x - still0.card.x > 50 && drawn.corner.x - still0.corner.x > 50,
    `the corner moved with the card while the window was away (${shows(still0)} then ${shows(drawn)})`,
  );
  const pannedFrom = await frames();
  await page.evaluate(() => {
    window.__fenmyr.view.x -= 120;
    window.__fenmyr.view.y += 90;
    window.__fenmyr.applyView();
  });
  await settledAfter(pannedFrom, 'after the view moved');
  const panned = await boxes(id);
  assert.ok(
    Math.abs(panned.card.x - drawn.card.x + 120) < 1 && Math.abs(panned.card.y - drawn.card.y - 90) < 1,
    'the card moved with the view',
  );
  await comeBack(panned, id, 'the view moved');

  // a resize, and somebody coming back, each start the loop with nothing else asking for a frame: the model moves unseen
  await awaySoon();
  const unseen = await boxes(id);
  const moveCard = (by: number) =>
    page.evaluate(
      ([id, by]) => {
        const c = window.__fenmyr.board.cards.find(k => k.id === id);
        if (c) c.x += Number(by);
      },
      [id, by] as const,
    );
  const cornerMovedFrom = (x: number, what: string) =>
    page
      .waitForFunction(x => Math.abs((document.getElementById('rh')?.getBoundingClientRect().x ?? x) - x) > 20, x, {
        polling: 50,
        timeout: 5000,
      })
      .catch(() => assert.fail(what));
  await moveCard(80);
  await page.evaluate(() => dispatchEvent(new Event('resize')));
  await cornerMovedFrom(unseen.corner.x, 'the first frame after a resize puts the corner where the card is');
  await quiet(1500, 'the page keeps asking for frames after a resize');
  const resized = await boxes(id);
  await moveCard(-80);
  await back();
  await cornerMovedFrom(resized.corner.x, 'the first frame after someone comes back puts the corner where the card is');

  // an animation she is asked for while the window is away plays to its end, and she rests after it
  const plays = async (name: string, ms: number) => {
    const [from, drawsBefore] = await page.evaluate(name => {
      window.__fenmyr.playAnim(name, false);
      return [performance.now(), window.drawn.gooDraws] as const;
    }, name);
    await page.waitForFunction(until => performance.now() >= until, from + ms, { polling: 20, timeout: 20000 });
    const [gap, draws] = await page.evaluate(
      before => [performance.now() - window.drawn.goo, window.drawn.gooDraws - before] as const,
      drawsBefore,
    );
    assert.ok(gap < 150, `she is still drawn ${ms} ms into her ${name}, but not for ${Math.round(gap)} ms`);
    // she moves about 30 times a second, so a hop she holds still through shows as a handful of draws
    assert.ok(draws > ms / 70, `she is drawn through her ${name}, not just ${draws} times in ${ms} ms`);
    await quiet(1500, `she keeps drawing after her ${name}`);
    assert.strictEqual(
      await topInk(),
      restHeight,
      `she rests at her height after her ${name}, with her breath at rest`,
    );
  };
  await awaySoon();
  await plays('wiggle', 2000);
  await plays('party', 2700);

  // a Myra who is working keeps moving while the window is away, and rests when her work ends
  await page.evaluate(() => {
    window.job = window.__fenmyr.startJob({ kind: 'rewriting' });
  });
  const working = await goo();
  const busyFrom = await frames();
  await pageTime(600);
  assert.ok((await frames()).ran - busyFrom.ran > 5, 'a working Myra keeps drawing while the window is away');
  assert.notStrictEqual(await goo(), working, 'and moving');
  await page.evaluate(() => window.job.end());
  await quiet(2500, 'Myra keeps drawing after her work ended');
  // her canvas is as she rested, even where she rested at another point of her breath
  const rested = await goo();
  await pageTime(700);
  assert.strictEqual(await goo(), rested, 'Myra holds still again once her work is over');
  assert.strictEqual(await topInk(), restHeight, 'and rests at her height, with her breath at rest');

  // and she comes back as she was: the first frame drawn after input is the frame she held
  await page.waitForFunction(
    () => {
      const p = (performance.now() / 1000) % 3.3;
      return p > 0.1 && p < 1.4;
    },
    null,
    { polling: 20, timeout: 20000 },
  );
  await page.evaluate(() => (window.firstGoo = { armed: true, shot: '' }));
  await back();
  await page.waitForFunction(() => window.firstGoo.shot !== '', null, { polling: 20, timeout: 20000 });
  const first = await page.evaluate(() => window.firstGoo.shot);
  assert.strictEqual(first, rested, 'her first frame after waking is the frame she held');
  assert.deepStrictEqual(await tag(), { wobbles: true, paused: false }, 'the name tag goes on wobbling');
  await page.waitForFunction(() => !document.body.classList.contains('away'));

  // her doze after a long quiet spell is drawn once, and held
  await page.evaluate(() => {
    window.__fenmyr.bdActive(16 * 60_000);
    window.__fenmyr.awayCheck();
    window.__fenmyr.dozeCheck();
  });
  assert.strictEqual(await page.evaluate(() => window.__fenmyr.currentPose()), 'sleepy', 'she dozes off');
  await page.waitForFunction(() => document.body.classList.contains('away'), null, { polling: 50, timeout: 20000 });
  await quiet(1500, 'a dozing Myra keeps drawing while the window is away');
  const asleep = await goo();
  await pageTime(1500);
  assert.strictEqual(await goo(), asleep, 'a dozing Myra holds still');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('idle ok');
} finally {
  await l.close();
}
