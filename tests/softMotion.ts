// The raised look's controls still move (#1041): the pill of a segmented control, the switch's disc, its fill and its check, and the
// slider's thumb are each driven by a transition or a spring that runs to its end, and Calm and reduced motion stop all of it.
// The raised look bolds the chosen option, which resizes the buttons, and the group's resize observer put the pill back with no
// transition each time, so the pill jumped and the test that counted the transitions that started could not see it. This one
// reads what a click leaves running two frames later, and the events that say it ran to its end and was not cut off.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  board: Board = { id: 'b', name: 'B', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const LOOKS = [
  { name: 'Fog light', settings: { theme: 'light', lightTheme: 'fog' } },
  { name: 'Default dark', settings: { theme: 'dark' } },
] as const;

const TABS = '#setTabs';
const SWITCH = '#settings section[data-tab="myra"] .tgl[data-set="emoji"]';
const SLIDER = '#gridSize .slider';

// the pill, the switch's disc, fill and check, and the slider's thumb: what a control starts, by part and property. `progress`
// is the share of its time that has passed, not of its distance, which a spring overshoots past 1 on the way to its end
type Run = { part: string; property: string; duration: number; progress: number; state: string; easing: string };

// After the click: what is running on a control, two frames later, so a transition that is cut off at once is not counted
async function running(page: Page, selector: string, act: () => Promise<void>): Promise<Run[]> {
  await still(page);
  await act();
  return page.evaluate(async sel => {
    const frame = () => new Promise(done => requestAnimationFrame(done));
    await frame();
    await frame();
    const el = document.querySelector(sel);
    if (!el) throw new Error(`no ${sel}`);
    const group = el.closest('.seg, .tgl, .slider') ?? el,
      input = group.querySelector(':scope > input');
    const own = () =>
      document.getAnimations().filter(a => {
        const e = a.effect;
        return e instanceof KeyframeEffect && (e.target === group || e.target === input);
      });
    // a busy machine can draw those frames before a transition's clock has started, so wait for the control's own to begin
    for (let n = 0; n < 30 && own().some(a => a.playState === 'running' && !a.currentTime); n++) await frame();
    return own()
      .flatMap(a => {
        const e = a.effect;
        if (!(e instanceof KeyframeEffect)) return [];
        const t = e.getComputedTiming();
        return [
          {
            part: e.pseudoElement ?? 'element',
            property: a instanceof CSSTransition ? a.transitionProperty : '',
            duration: Number(t.duration),
            progress: Number(t.localTime) / Number(t.duration),
            state: a.playState,
            easing: e.getTiming().easing ?? '',
          },
        ];
      })
      .sort((x, y) => `${x.part}${x.property}`.localeCompare(`${y.part}${y.property}`));
  }, selector);
}

// every transition that runs, ends or is cut off on a control, written to the page's own log
async function watch(page: Page) {
  await page.evaluate(() => {
    const root = document.documentElement;
    root.dataset.motionLog = '';
    for (const type of ['transitionrun', 'transitionend', 'transitioncancel'])
      addEventListener(
        type,
        e => {
          if (!(e instanceof TransitionEvent) || !(e.target instanceof Element)) return;
          const who = e.target.matches('.seg') ? 'seg' : e.target.matches('.tgl') ? 'switch' : '';
          if (who) root.dataset.motionLog += `${who}${e.pseudoElement}:${e.propertyName}:${type}\n`;
        },
        true,
      );
  });
}
async function log(page: Page) {
  await still(page);
  return page.evaluate(() => {
    const root = document.documentElement,
      lines = (root.dataset.motionLog ?? '').split('\n').filter(Boolean);
    root.dataset.motionLog = '';
    return lines;
  });
}

// the rules that set a transition on a slider's thumb, in the order the stylesheet has them: what each is inside (Calm's
// body class, or the media query for reduced motion) and what it says
async function thumbRules(page: Page) {
  return page.evaluate(() => {
    const found: { where: string; transition: string }[] = [];
    const walk = (rules: CSSRuleList, inside: string) => {
      for (const r of rules) {
        if (r instanceof CSSStyleRule && r.selectorText.includes('::-webkit-slider-thumb') && r.style.transition) {
          const calm = r.selectorText.includes('body.calm') ? 'body.calm' : '';
          found.push({ where: calm || inside, transition: r.style.transition });
        }
        if (r instanceof CSSMediaRule && r.conditionText.includes('reduced-motion')) walk(r.cssRules, 'reduced motion');
        else if ('cssRules' in r && r.cssRules instanceof CSSRuleList) walk(r.cssRules, inside);
      }
    };
    for (const sheet of document.styleSheets) walk(sheet.cssRules, '');
    return found;
  });
}

const find = (runs: Run[], part: string, property: string) =>
  runs.find(r => r.part === part && r.property === property);
const SPRING = /^linear\(/;

const c = checks();

for (const look of LOOKS) {
  const l = await launch({
    boards: [board],
    open: 'b',
    settings: { keys: false, motion: true, emoji: true, ...look.settings },
  });
  const { page } = l;
  try {
    // this test times the motion itself, frame by frame, so the lag run's late start, in CSS and in script, is taken back off, as
    // tests/bottomBar.ts does
    if (process.env.FENMYR_MOTION_DELAY) {
      await page.addStyleTag({ content: '*, *::before, *::after { transition-delay: 0s !important; }' });
      await page.evaluate(() => delete document.documentElement.dataset.motionDelay);
    }
    await page.click('#gearBtn');
    await page.click(`${TABS} [data-tab="myra"]`);
    await still(page);
    await watch(page);
    await log(page);

    await c.check(`${look.name}: a click on a tab slides the pill on the spring and it runs to its end`, async () => {
      const runs = await running(page, TABS, () => page.click(`${TABS} [data-tab="appearance"]`));
      const slide = find(runs, '::before', 'translate'),
        grow = find(runs, '::before', 'width');
      assert.ok(slide, `the pill's move is running (${JSON.stringify(runs)})`);
      assert.ok(grow, "and so is its width's");
      assert.strictEqual(slide.duration, 260);
      assert.match(slide.easing, SPRING, 'on the switch’s spring');
      assert.ok(slide.progress > 0 && slide.progress < 1, `part way along it (${slide.progress})`);
      assert.strictEqual(slide.state, 'running');
      assert.ok(
        !(await page.evaluate(sel => document.querySelector(sel)?.hasAttribute('data-still'), TABS)),
        'and the group is not holding the pill still, which a resize does',
      );
      const lines = await log(page);
      assert.ok(lines.includes('seg::before:translate:transitionrun'), lines.join());
      assert.ok(lines.includes('seg::before:translate:transitionend'), `it ends: ${lines.join()}`);
      assert.ok(!lines.some(x => x.endsWith('transitioncancel')), `and none is cut off: ${lines.join()}`);
    });

    await c.check(
      `${look.name}: the switch slides its disc, grows its fill with it and fades its check in`,
      async () => {
        await page.click(`${TABS} [data-tab="myra"]`);
        await still(page);
        await log(page);
        for (const to of ['off', 'on']) {
          const runs = await running(page, SWITCH, () => page.locator(SWITCH).click());
          const disc = find(runs, '::after', 'translate'),
            fill = find(runs, 'element', 'background-size'),
            check = find(runs, '::before', 'opacity'),
            mark = find(runs, '::before', 'translate');
          assert.ok(
            disc && fill && check && mark,
            `turned ${to}: disc, fill and check are all running (${JSON.stringify(runs)})`,
          );
          assert.strictEqual(disc.duration, 260);
          assert.strictEqual(fill.duration, 260, 'the fill takes the disc’s time');
          assert.strictEqual(fill.easing, disc.easing, 'and its spring');
          assert.strictEqual(mark.duration, 260, 'the check rides the disc');
          assert.strictEqual(check.duration, 150);
          assert.match(disc.easing, SPRING);
          assert.ok(disc.progress > 0 && disc.progress < 1, `the disc is part way (${disc.progress})`);
          const lines = await log(page);
          for (const part of ['switch::after:translate', 'switch:background-size', 'switch::before:opacity'])
            assert.ok(lines.includes(`${part}:transitionend`), `${part} ends: ${lines.join()}`);
          // a press draws the disc in and a release puts it back, which cuts the scale short, and the press lifts the track's
          // wash before the switch turns over and sinks its track in the new fill's own light and shade, which takes the
          // shadow on from where it was: both are left out
          const cut = lines.filter(
            x => x.endsWith('transitioncancel') && !x.includes(':scale:') && !x.startsWith('switch:box-shadow:'),
          );
          assert.deepStrictEqual(cut, [], `none of them is cut off: ${lines.join()}`);
        }
      },
    );

    await c.check(
      `${look.name}: a held slider's thumb is drawn in on a spring and comes back, and a hover eases its colour`,
      async () => {
        await page.click(`${TABS} [data-tab="appearance"]`);
        await page.evaluate(() => document.getElementById('gridSize')?.scrollIntoView({ block: 'center' }));
        await still(page);
        const at = await page.locator(SLIDER).boundingBox();
        assert.ok(at, 'the slider is on the page');
        const press = () =>
          page.evaluate(
            sel => Number(document.querySelector<HTMLElement>(sel)?.style.getPropertyValue('--_press')),
            SLIDER,
          );
        const thumb = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
        await page.mouse.move(thumb.x - 60, thumb.y);
        await still(page);
        // the thumb sits by the input's value, so the pointer is put on it from the page's own geometry
        const centre = await page.evaluate(sel => {
          const w = document.querySelector(sel),
            i = w?.querySelector('input');
          if (!w || !i) throw new Error('no slider');
          const r = w.getBoundingClientRect(),
            p = (Number(i.value) - Number(i.min)) / (Number(i.max) - Number(i.min));
          return { x: r.left + 13 + p * (r.width - 26), y: r.top + r.height / 2 };
        }, SLIDER);
        await page.mouse.move(centre.x, centre.y);
        await page.mouse.down();
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const early = await press();
        assert.ok(early > 0 && early < 1, `the press is part way two frames after the pointer goes down (${early})`);
        await still(page);
        assert.ok((await press()) > 0.95, 'and settles drawn in');
        await page.mouse.up();
        await still(page);
        assert.ok(Math.abs(await press()) < 0.01, 'and comes back when it is let go');
        // The thumb is a shadow pseudo-element of the input, which neither getAnimations nor the transition events report, so
        // the rules that ease its colour on a hover are read from the stylesheet, with the two that turn the easing off
        const rules = await thumbRules(page);
        assert.deepStrictEqual(
          rules.map(r => [r.where, r.transition]),
          [
            ['', 'background-color 120ms'],
            ['body.calm', 'none'],
            ['reduced motion', 'none'],
          ],
          'the thumb eases its colour over 120 ms, and Calm and reduced motion take that off',
        );
      },
    );

    // Calm, and the system's reduced motion: nothing starts, and every part is where it was going
    for (const [how, on, off] of [
      [
        'Calm',
        () => page.evaluate(() => document.body.classList.add('calm')),
        () => page.evaluate(() => document.body.classList.remove('calm')),
      ],
      [
        'reduced motion',
        () => page.emulateMedia({ reducedMotion: 'reduce' }),
        () => page.emulateMedia({ reducedMotion: 'no-preference' }),
      ],
    ] as const)
      await c.check(
        `${look.name}: under ${how} a tab, a switch and a slider start no transition and are at their places`,
        async () => {
          await on();
          try {
            await page.click(`${TABS} [data-tab="myra"]`);
            await still(page);
            const tabs = await running(page, TABS, () => page.click(`${TABS} [data-tab="appearance"]`));
            assert.deepStrictEqual(tabs, [], 'the pill jumps');
            const rest = await page.evaluate(sel => {
              const g = document.querySelector(sel),
                b = g?.querySelector('button.on');
              return {
                x: Number.parseFloat(getComputedStyle(g ?? document.body, '::before').translate),
                to: b instanceof HTMLElement ? b.offsetLeft : -1,
              };
            }, TABS);
            assert.strictEqual(rest.x, rest.to, 'and is on its tab');
            await page.click(`${TABS} [data-tab="myra"]`);
            await still(page);
            const sw = await running(page, SWITCH, () => page.locator(SWITCH).click());
            assert.deepStrictEqual(sw, [], 'the switch starts nothing');
            const placed = await page.evaluate(sel => {
              const el = document.querySelector(sel);
              return el
                ? { disc: getComputedStyle(el, '::after').translate, on: el instanceof HTMLInputElement && el.checked }
                : null;
            }, SWITCH);
            assert.deepStrictEqual(
              placed,
              { disc: placed?.on ? '26px' : '0px', on: placed?.on },
              'and its disc is at its end',
            );
            await page.click(`${TABS} [data-tab="appearance"]`);
            await page.evaluate(() => document.getElementById('gridSize')?.scrollIntoView({ block: 'center' }));
            await still(page);
            const box = await page.locator(SLIDER).boundingBox();
            assert.ok(box);
            await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2);
            await still(page);
            const slider = await running(page, SLIDER, () =>
              page.mouse.move(box.x + box.width / 2, box.y + box.height / 2),
            );
            assert.deepStrictEqual(slider, [], 'the slider starts nothing');
          } finally {
            await off();
          }
        },
      );

    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

c.done();
