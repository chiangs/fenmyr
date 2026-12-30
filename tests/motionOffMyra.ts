// With Motion off in Settings (body.calm) or reduced motion in the system, Myra's button holds still: her wobble
// stops, while a timer's glow (red or green when it ends, cloudberry in its last two minutes) keeps going. With motion on
// she wobbles, and a window that goes away and comes back with Motion off still holds her. At rest she has no glow in either:
// her button casts what the toolbar does.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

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
// her shade at rest: the still layer's, whole, beside the toolbar's, with nothing in the halo's two layers
const shown = () =>
  page.evaluate(() => {
    const pill = document.getElementById('mPill');
    const still = pill?.querySelector('.m-still');
    const halo = pill?.querySelector('.m-halo');
    const tools = document.getElementById('tools');
    if (!still || !halo || !tools) throw new Error('her button or the toolbar is missing');
    return {
      shade: getComputedStyle(still).boxShadow,
      opacity: getComputedStyle(still).opacity,
      tools: getComputedStyle(tools).boxShadow,
      halo: ['::before', '::after'].map(p => getComputedStyle(halo, p).content),
      tilt: pill ? getComputedStyle(pill).transform : 'no pill',
    };
  });
const noGlow = async (why: string) => {
  await still(page); // a timer's glow fades out of her shade
  const { shade, opacity, tools, halo } = await shown();
  assert.notStrictEqual(shade, 'none', `${why}: her button has a shade`);
  assert.strictEqual(shade, tools, `${why}: it is the toolbar's, with no glow and no light`);
  assert.strictEqual(opacity, '1', `${why}: it is drawn whole`);
  assert.deepStrictEqual(halo, ['none', 'none'], `${why}: she has no halo`);
};
const holdsStill = async (why: string) => {
  assert.deepStrictEqual(await running(), [], `${why}: her wobble is not running`);
  await noGlow(why);
  const { tilt } = await shown();
  assert.strictEqual(tilt, 'none', `${why}: her button is not tilted`);
};
const MOVING = ['m-wobble'];
const GLOW = ['m-glow', 'm-glow-rest', 'm-glow-still'];

try {
  await frames();
  assert.deepStrictEqual(await running(), MOVING, 'with motion on, she wobbles');
  await noGlow('with motion on');

  await setBody('calm', true);
  await holdsStill('with Motion off');

  // a glow that means something keeps going, and the wobble that a busy button never had stays off
  for (const busy of ['glow-red', 'glow-green']) {
    await setClass(busy, true);
    assert.deepStrictEqual(await running(), GLOW, `with Motion off, a ${busy} glow keeps going`);
    await setClass(busy, false);
    await holdsStill(`with Motion off, once ${busy} ends`);
  }
  await setClass('hurry', true);
  assert.deepStrictEqual(await running(), GLOW, 'with Motion off, a timer’s last two minutes still glow');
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
  assert.deepStrictEqual(await running(), MOVING, 'with Motion on again, she wobbles');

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
