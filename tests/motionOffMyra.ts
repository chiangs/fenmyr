// With Motion off in Settings (body.calm) or reduced motion in the system, Myra's button holds still: her wobble and her
// resting glow stop, drawn as a glow that is there, while a glow that means something (a timer's red or green, and
// the faster glow of its last two minutes) keeps going. With motion on they run, and a window that goes away and comes
// back with Motion off still holds them.
import assert from 'node:assert';
import { launch } from './support/launch.ts';

const l = await launch({ settings: { motion: true, tilt: true } });
const { page } = l;

const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const setClass = async (name: string, on: boolean) => {
  await page.evaluate(([n, v]) => document.getElementById('mPill')?.classList.toggle(String(n), !!v), [name, on]);
  await frames();
};
const setBody = async (name: string, on: boolean) => {
  await page.evaluate(([n, v]) => document.body.classList.toggle(String(n), !!v), [name, on]);
  await frames();
};

// the endless animations running on her button, its still layer and its halo
const running = () =>
  page.evaluate(() =>
    (document.getElementById('mPill')?.getAnimations({ subtree: true }) ?? [])
      .flatMap(a => (a instanceof CSSAnimation && a.playState === 'running' ? [a.animationName] : []))
      .filter(n => /^m-(glow|wobble)/.test(n))
      .sort(),
  );
// what her glow draws now: the still layer and the halo's two share it, so a glow at rest is one layer's worth, and none would mean she lost it
const glowShown = () =>
  page.evaluate(() => {
    const pill = document.getElementById('mPill');
    const still = pill?.querySelector('.m-still');
    const halo = pill?.querySelector('.m-halo');
    const opacity = (el: Element | null | undefined, pseudo?: string) =>
      el ? Number(getComputedStyle(el, pseudo).opacity) : 0;
    return {
      glow: opacity(still) + opacity(halo, '::before') + opacity(halo, '::after'),
      tilt: pill ? getComputedStyle(pill).transform : 'no pill',
    };
  });
const holdsStill = async (why: string) => {
  assert.deepStrictEqual(await running(), [], `${why}: her wobble and glow are not running`);
  const { glow, tilt } = await glowShown();
  assert.strictEqual(glow, 1, `${why}: her glow is drawn once, at rest`);
  assert.strictEqual(tilt, 'none', `${why}: her button is not tilted`);
};
const MOVING = ['m-glow', 'm-glow-rest', 'm-glow-still', 'm-wobble'];
const HOT = ['m-glow-hot', 'm-glow-hot-rest', 'm-glow-hot-still'];

try {
  await frames();
  assert.deepStrictEqual(await running(), MOVING, 'with motion on, she wobbles and glows');

  await setBody('calm', true);
  await holdsStill('with Motion off');

  // a glow that means something keeps going, and the wobble that a busy button never had stays off
  for (const busy of ['glow-red', 'glow-green']) {
    await setClass(busy, true);
    assert.deepStrictEqual(await running(), HOT, `with Motion off, a ${busy} glow keeps going`);
    await setClass(busy, false);
    await holdsStill(`with Motion off, once ${busy} ends`);
  }
  await setClass('hurry', true);
  assert.deepStrictEqual(
    await running(),
    MOVING.slice(0, 3),
    'with Motion off, the last two minutes keep their faster glow',
  );
  await setClass('hurry', false);
  await holdsStill('with Motion off, once the last two minutes end');

  // away and back with Motion off: waking must not start them again
  const { blurMs } = await page.evaluate(() => window.__fenmyr.awayLimits());
  await page.evaluate(ago => {
    dispatchEvent(new Event('blur'));
    window.__fenmyr.blurredAgo(ago);
    window.__fenmyr.awayCheck();
  }, blurMs + 1000);
  await page.waitForFunction(() => document.body.classList.contains('away'), null, { timeout: 15000 });
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointermove')));
  await page.waitForFunction(() => !document.body.classList.contains('away'));
  await frames();
  await holdsStill('with Motion off, after the window was away and came back');

  await setBody('calm', false);
  assert.deepStrictEqual(await running(), MOVING, 'with Motion on again, she wobbles and glows');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await frames();
  await holdsStill('with reduced motion');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await frames();
  assert.deepStrictEqual(await running(), MOVING, 'and without it she moves again');

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('motionOffMyra ok');
} finally {
  await l.close();
}
