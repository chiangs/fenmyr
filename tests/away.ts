// The away signal (src/web/ui/away.ts) and what it does to decorative motion. Away comes on when the window has been
// blurred past its grace or has had no input for a long time, and ends on input or focus. While it is on, the pill's
// glow and wobble and the moving stamps play out the cycle they are in and hold still, with no jump; a busy glow keeps
// going; and the first input starts them again from the start of a cycle.
import assert from 'node:assert';
import { launch } from './support/launch.ts';

const stamp = (id: string, mv: string, x: number) => ({
  id,
  type: 'stamp',
  x,
  y: 40,
  w: 90,
  h: 90,
  r: 0,
  src: 'stamps/myra-love.png',
  mv,
});
// the birthday note's Myra spins, which is not a stamp's image but rests with them
const birthday = { id: 'bd', type: 'note', x: 40, y: 180, w: 240, h: 120, r: 0, myra: true, myraMv: 'spin' };
// wiggle and float end their cycle on a pose that isn't the stamp's plain one, so a rest that dropped the animation would jump
const board = {
  id: 'away',
  name: 'Away',
  cards: [stamp('sp', 'pulse', 40), stamp('sw', 'wiggle', 160), stamp('sf', 'float', 280), birthday],
  links: [],
  tray: [],
};
const l = await launch({ boards: [board], open: 'away', settings: { motion: true, tilt: true } });
const { page } = l;
// the tour's ring pulses to catch the eye, which it needn't while nobody is looking, so it is part of the cast
await page.evaluate(() => window.__fenmyr.startTour());
await page.waitForFunction(() => document.getElementById('coachRing')?.hidden === false);

const away = () => page.evaluate(() => window.__fenmyr.isAway());
const bodyAway = () => page.evaluate(() => document.body.classList.contains('away'));
const blurFor = (ms: number) =>
  page.evaluate(ago => {
    dispatchEvent(new Event('blur'));
    window.__fenmyr.blurredAgo(ago);
    window.__fenmyr.awayCheck();
  }, ms);
const quietFor = (ms: number) =>
  page.evaluate(ago => {
    window.__fenmyr.bdActive(ago);
    window.__fenmyr.awayCheck();
  }, ms);
const focus = () => page.evaluate(() => dispatchEvent(new Event('focus')));
// a pointer move, as the page sees one
const nudge = () => page.evaluate(() => dispatchEvent(new PointerEvent('pointermove')));
const awayAfter = () => page.waitForFunction(() => window.__fenmyr.isAway(), null, { timeout: 5000 });
const classOn = () => page.waitForFunction(() => document.body.classList.contains('away'), null, { timeout: 15000 });

// the names of the infinite animations running on something that is drawn, each once: a stamp's picture and the copy of it
// that carries its edge run the same one
const running = () =>
  page.evaluate(() => {
    const names = document.getAnimations().flatMap(a => {
      const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
      const live = a instanceof CSSAnimation && a.playState === 'running' && target && target.getClientRects().length;
      return live && a.effect?.getComputedTiming().iterations === Infinity ? [a.animationName] : [];
    });
    return [...new Set(names)].sort();
  });
// puts each animation of this name part of the way through its cycle, so what it does next can't pass for rest
const seek = (name: string, at: number) =>
  page.evaluate(
    ([n, part]) => {
      for (const a of document.getAnimations()) {
        const t = a.effect?.getComputedTiming();
        if (a instanceof CSSAnimation && a.animationName === n && t)
          a.currentTime = Number(t.delay) + Number(part) * Number(t.duration);
      }
    },
    [name, at] as const,
  );
const midCycle = async () => {
  await seek('m-glow', 0.5);
  await seek('m-glow-rest', 0.5);
  await seek('m-glow-still', 0.5);
  await seek('m-wobble', 0.9);
  await seek('mv-pulse', 0.5);
  await seek('mv-wiggle', 0.5);
  await seek('mv-float', 0.5);
  await seek('mv-spin', 0.3);
  await seek('coach-pulse', 0.25);
};
const DECORATIVE = [
  ...['coach-pulse', 'm-glow', 'm-glow-rest', 'm-glow-still', 'm-wobble'],
  ...['mv-float', 'mv-pulse', 'mv-spin', 'mv-wiggle'],
];

// how far into its cycle each running infinite animation is, in ms (the furthest, where a name has several)
const phases = () =>
  page.evaluate(() => {
    const out: Record<string, number> = {};
    for (const a of document.getAnimations()) {
      const t = a.effect?.getComputedTiming();
      if (a instanceof CSSAnimation && t && a.playState === 'running' && t.iterations === Infinity)
        out[a.animationName] = Math.max(
          out[a.animationName] ?? -Infinity,
          (Number(a.currentTime) - Number(t.delay)) % Number(t.duration),
        );
    }
    return out;
  });

// A resting animation reads as stopped at its start however long ago it began, and it is what wakes that must start it
// from there, so a test lets the page's own clock run on before it wakes the window. It waits on that clock, not a timer.
const letTimePass = async (ms: number) => {
  const t0 = await page.evaluate(() => Number(document.timeline.currentTime));
  await page.waitForFunction(([from, by]) => Number(document.timeline.currentTime) - from > by, [t0, ms] as const);
};
// input, as the page sees it, and how long the page took to show the result
const wakeUp = () =>
  page.evaluate(
    () =>
      new Promise<number>(done => {
        const t0 = performance.now();
        dispatchEvent(new PointerEvent('pointermove'));
        requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now() - t0)));
      }),
  );
const startAtRest = async (woke: number) => {
  for (const [name, at] of Object.entries(await phases()))
    assert(at <= woke + 600, `${name} restarts from the start of its cycle (it is ${Math.round(at)} ms in)`);
};

try {
  const { blurMs, idleMs } = await page.evaluate(() => window.__fenmyr.awayLimits());
  assert.strictEqual(await away(), false, 'a window in use is not away');
  assert.deepStrictEqual(await running(), [...DECORATIVE].sort(), 'the pill and the stamps move to begin with');

  // a short blur is a glance at another window
  await blurFor(blurMs - 3000);
  assert.strictEqual(await away(), false, 'a blur shorter than its grace is not away');
  await focus();
  await blurFor(blurMs + 1000);
  assert.strictEqual(await away(), true, 'a blur past its grace is away');
  await focus();
  assert.strictEqual(await away(), false, 'focus ends it');

  // one timer takes it over the line, with nothing polling
  await blurFor(blurMs - 400);
  assert.strictEqual(await away(), false, 'a blur just inside its grace is not away yet');
  await awayAfter();
  await focus();
  await quietFor(idleMs - 400);
  assert.strictEqual(await away(), false, 'a quiet spell just inside its limit is not away yet');
  await awayAfter();
  await nudge();
  assert.strictEqual(await away(), false, 'input after the timer fired ends it');

  // input ends being away by quiet, each kind of it
  const ends: [string, () => Promise<unknown>][] = [
    ['a key', () => page.keyboard.press('Shift')],
    ['a pointer move', () => page.mouse.move(300, 300)],
    ['a wheel', () => page.mouse.wheel(0, 20)],
    ['focus', focus],
  ];
  for (const [what, doIt] of ends) {
    await quietFor(idleMs + 5000);
    assert.strictEqual(await away(), true, `no input for ${idleMs} ms is away (before ${what})`);
    await doIt();
    assert.strictEqual(await away(), false, `${what} ends it`);
  }
  // and over a blurred window, input over it gives it its grace again
  await blurFor(blurMs + 1000);
  assert.strictEqual(await away(), true);
  await page.mouse.move(320, 320);
  assert.strictEqual(await away(), false, 'a pointer over a blurred window ends it for another grace');
  await focus();

  // hidden is away
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.strictEqual(await away(), true, 'a hidden page is away');
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.strictEqual(await away(), false, 'and a shown one is not');
  assert.strictEqual(await bodyAway(), false, 'a signal that went on and off before the cycles ended left no class');
  await page.evaluate(() => window.__fenmyr.awayCheck());

  // away begins mid-cycle: each decorative animation finishes before body.away applies, and nothing moves from then on
  await midCycle();
  type Row = { cls: boolean; anims: { name: string; state: string; pose: string }[] };
  const frames = await page.evaluate(
    ([ago]) =>
      new Promise<Row[]>(done => {
        const tracked = document
          .getAnimations()
          .filter(a => a instanceof CSSAnimation && /^(coach-pulse|m-glow|m-wobble|mv-)/.test(a.animationName));
        // what each one draws: a glow is the opacity of its layer, the rest a transform ('none' and the identity matrix are one pose)
        const poseOf = (a: CSSAnimation) => {
          const effect = a.effect instanceof KeyframeEffect ? a.effect : null;
          const style = effect?.target && getComputedStyle(effect.target, effect.pseudoElement);
          if (!style) return '';
          if (a.animationName === 'coach-pulse') return style.boxShadow;
          return a.animationName.startsWith('m-glow')
            ? style.opacity
            : style.transform.replace(/^none$/, 'matrix(1, 0, 0, 1, 0, 0)');
        };
        const rows: Row[] = [];
        const give = performance.now() + 12000;
        let after = 0;
        const frame = () => {
          const cls = document.body.classList.contains('away');
          rows.push({
            cls,
            anims: tracked.flatMap(a =>
              a instanceof CSSAnimation ? [{ name: a.animationName, state: a.playState, pose: poseOf(a) }] : [],
            ),
          });
          after = cls ? after + 1 : 0;
          if (after >= 4 || performance.now() > give) done(rows);
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
        dispatchEvent(new Event('blur'));
        window.__fenmyr.blurredAgo(Number(ago));
        window.__fenmyr.awayCheck();
      }),
    [blurMs + 1000] as const,
  );
  const landed = frames.findIndex(f => f.cls);
  assert(landed > 0, 'body.away comes on after a few frames, not at once');
  assert(
    frames[landed]?.anims.every(a => a.state === 'finished'),
    'every decorative animation had finished when body.away came on',
  );
  const first = frames[0]?.anims ?? [];
  assert.deepStrictEqual(
    [...new Set(first.map(a => a.name))].sort(),
    [...DECORATIVE].sort(),
    'the pill, the stamps, the birthday note’s Myra and the tour ring',
  );
  for (const [i, { name }] of first.entries()) {
    const mine = frames.map(f => f.anims[i]);
    const ended = mine.findIndex(a => a?.state === 'finished');
    assert(ended > 0, `${name} finishes its cycle`);
    // the still shadow only holds at nothing while she breathes: it has no pose to move through
    if (name !== 'm-glow-still')
      assert(new Set(mine.slice(0, ended).map(a => a?.pose)).size > 1, `${name} was moving until its cycle ended`);
    for (const a of mine.slice(ended))
      assert.strictEqual(a?.pose, mine[ended]?.pose, `${name} holds its last frame, through body.away`);
  }
  const tilted = frames[landed]?.anims.find(a => a.name === 'mv-wiggle')?.pose;
  assert(
    tilted && tilted !== 'none' && tilted !== 'matrix(1, 0, 0, 1, 0, 0)',
    'a wiggling stamp rests tilted, where its cycle ends',
  );
  assert.deepStrictEqual(await running(), [], 'no infinite animation runs while away');

  // a stamp that arrives while away is drawn at rest, and wakes from the start of its cycle however long ago it came
  await page.evaluate(() => {
    window.__fenmyr.board.cards.push({
      id: 'sh',
      type: 'stamp',
      x: 400,
      y: 40,
      w: 90,
      h: 90,
      r: 0,
      src: 'stamps/myra-love.png',
      mv: 'hop',
    });
    window.__fenmyr.renderAll();
  });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.deepStrictEqual(await running(), [], 'a stamp placed while away does not move either');
  // the tour's ring drawn anew while away, as when it moves to a step whose target was hidden
  await page.evaluate(() => {
    const ring = document.getElementById('coachRing');
    if (!ring) return;
    ring.style.display = 'none';
    void ring.offsetWidth;
    ring.style.display = '';
  });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.deepStrictEqual(await running(), [], 'nor does a tour ring that appears while away');
  await letTimePass(1000);

  // input wakes them, each from the start of a cycle
  const woke = await wakeUp();
  assert.strictEqual(await bodyAway(), false, 'input takes body.away off');
  assert.deepStrictEqual(await running(), [...DECORATIVE, 'mv-hop'].sort(), 'and every one of them runs again');
  await startAtRest(woke);

  // the signal ends before the cycles do: they carry on from where they are, and body.away never comes
  await midCycle();
  await seek('m-wobble', 0.1);
  const before = await page.evaluate(() => {
    const w = document.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'm-wobble');
    return Number(w?.currentTime);
  });
  await blurFor(blurMs + 1000);
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .filter(a => a instanceof CSSAnimation && /^mv-|^m-glow/.test(a.animationName))
        .every(a => a.playState === 'finished'),
    null,
    { timeout: 10000 },
  );
  assert.strictEqual(await bodyAway(), false, 'while the wobble still has cycle to go there is no body.away');
  await focus();
  const after = await page.evaluate(() => {
    const w = document.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'm-wobble');
    return Number(w?.currentTime);
  });
  assert.strictEqual(await bodyAway(), false);
  assert.deepStrictEqual(await running(), [...DECORATIVE, 'mv-hop'].sort(), 'waking early lets them all carry on');
  assert(after >= before && after - before < 2000, 'the wobble carries on where it was, with no jump');
  for (const [name, at] of Object.entries(await phases()))
    if (name !== 'm-wobble') assert(at < 2500, `${name} starts a cycle after waking early`);

  // a finish that is already on its way when the window wakes must not bring body.away back
  await midCycle();
  await page.evaluate(() => {
    dispatchEvent(new Event('blur'));
    window.__fenmyr.blurredAgo(20000);
    window.__fenmyr.awayCheck();
    for (const a of document.getAnimations())
      if (a instanceof CSSAnimation && a.effect?.getComputedTiming().iterations !== Infinity) a.finish();
    dispatchEvent(new Event('focus'));
  });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.strictEqual(await away(), false);
  assert.strictEqual(await bodyAway(), false, 'a late finish does not apply body.away after waking');

  // a glow that means something keeps going while the rest stops
  await page.evaluate(() => document.getElementById('mPill')?.classList.add('glow-green'));
  await midCycle();
  await blurFor(blurMs + 1000);
  await classOn();
  assert.deepStrictEqual(
    await running(),
    ['m-glow-hot', 'm-glow-hot-rest', 'm-glow-hot-still'],
    'a working Myra keeps glowing while away',
  );
  // her work ends while away: the glow that takes its place is drawn at rest, and wakes from the start of its cycle
  await page.evaluate(() => document.getElementById('mPill')?.classList.remove('glow-green'));
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.deepStrictEqual(await running(), [], 'a glow that ends while away leaves the pill at rest');
  await letTimePass(1000);
  const glowWoke = await wakeUp();
  assert.deepStrictEqual(await running(), [...DECORATIVE, 'mv-hop'].sort(), 'and then the pill glows and wobbles');
  await startAtRest(glowWoke);
  await page.evaluate(() => document.getElementById('mPill')?.classList.add('hurry'));
  await midCycle();
  await blurFor(blurMs + 1000);
  await classOn();
  assert.deepStrictEqual(
    await running(),
    ['m-glow', 'm-glow-rest', 'm-glow-still'],
    'the last two minutes keep their faster glow, and lose the wobble',
  );
  await focus();
  await page.evaluate(() => document.getElementById('mPill')?.classList.remove('hurry'));

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('away ok');
} finally {
  await l.close();
}
