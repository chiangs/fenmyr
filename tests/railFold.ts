// A side folding into a rail, or opening again, moves as one panel, and CSS runs all of it (src/web/ui/sideFold.ts measures at
// the press, the .fold-* rules in web/style.css move). The checks pause the page's fold animations and set their time, so none
// depends on the machine's speed. Only a fold a person asks for moves: not start-up, not a prototype board, not Calm or
// reduced motion. Every finish() also holds that a fold leaves nothing on the page and --tools-h on #sideR, not <body>.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import {
  board,
  click,
  finish,
  hold,
  prepare,
  press,
  reach,
  reset,
  type Spots,
  sameSpots,
  spots,
} from './support/fold.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

let current: Page | null = null;
const c = checks({
  progress: true,
  after: async () => {
    // ignores on purpose: a page that can't be put back fails the next check by itself
    if (current) await reset(current).catch(() => {});
  },
});

async function runLook(look: string, extra: Record<string, unknown>) {
  const settings = { motion: true, keys: false, theme: 'light', ...extra };
  const opts = { boards: [board], open: 'b', prepare };
  const l = await launch({ ...opts, settings });
  const { page } = l;
  const test = (name: string, run: () => Promise<void>) => c.check(`${look}: ${name}`, run);
  current = page;
  // the lag run delays a change that has no transition too, which would lay out what a fold measures late (cardsAtOnce.ts)
  const area = ['#side', '#sideR', '#rail', '#railR', '#tools', '.top'].flatMap(sel => [sel, `${sel} *`]).join(',');
  if (process.env.FENMYR_MOTION_DELAY)
    await page.addStyleTag({ content: `${area} { transition-delay: 0s !important }` });
  await still(page);
  await test('at 0 ms everything is where it was, and a second press part way turns it round with no jump', async () => {
    for (const code of ['L', 'R'])
      for (const start of ['open', 'folded']) {
        if (start === 'folded') {
          await press(page, code);
          await finish(page);
        }
        const rest = await spots(page);
        for (const ms of [40, 90]) {
          const why = `${code} from ${start} at ${ms} ms`;
          await press(page, code);
          sameSpots(rest, await spots(page), `${why}: the first frame`);
          await hold(page, ms);
          const mid = await spots(page);
          await press(page, code);
          sameSpots(mid, await spots(page), `${why}: the press that turns it round`);
          await finish(page);
          sameSpots(rest, await spots(page), `${why}: the end`);
        }
        await reset(page);
      }
  });
  await test('what fades out takes no press, a rail button takes one at once, an opening side where its panel is', async () => {
    for (const code of ['L', 'R']) {
      const x = code === 'L' ? '' : 'R',
        button = `#rail${x} [data-rail="${code === 'L' ? 'layers' : 'tray'}"]`,
        widget = code === 'L' ? '#side > .box[data-box="boards"]' : '#tray';
      await press(page, code, 60);
      const fading = await page.evaluate(() => window.fold.all('.fold-out, .fold-tuck'));
      const bad = fading.filter(f => !f.inert || f.hit).map(f => f.name);
      assert.ok(fading.length > 2 && !bad.length, `${code}: what fades out takes no press (${bad})`);
      assert.ok(code === 'L' || fading.some(f => f.name.includes('fold-tuck')), `${code}: a tool tucks into ···`);
      const [at] = await page.evaluate(sel => window.fold.all(sel), button);
      assert.ok(at?.hit, `${code}: a press on the rail's button reaches it`);
      await page.mouse.click(at.x, at.y);
      assert.strictEqual(await page.getAttribute(button, 'aria-expanded'), 'true', `${code}: and opens its widget`);
      // the fold's animations are still paused, so what is read is the widget part way
      const pop = await page.$eval(code === 'L' ? '#side > .box[data-box="layers"]' : '#tray', e => {
        const r = e.getBoundingClientRect(),
          rail = document.querySelector('.rail:has([aria-expanded="true"])')?.getBoundingClientRect();
        return {
          marks: e.className.includes('fold-') || e.matches('[inert]'),
          shown: e.checkVisibility({ opacityProperty: true }),
          beside: !!rail && (r.left >= rail.right || r.right <= rail.left),
        };
      });
      assert.deepStrictEqual(pop, { marks: false, shown: true, beside: true }, `${code}: which shows beside the rail`);
      await finish(page);
      // now the side opens: its rail is inert, and its widget takes a press only inside the panel
      await press(page, code, 60);
      const buttons = await page.evaluate(sel => window.fold.all(sel), `#rail${x} [data-rail]`);
      assert.ok(buttons.length > 0 && buttons.every(b => b.inert), `${code}: the rail takes no press while opening`);
      const w = await page.$eval(widget, e => e.getBoundingClientRect()),
        [, pt = 0, , pb = 0] = (await spots(page))[code.toLowerCase()] ?? [],
        y = (Math.max(w.top, pt) + Math.min(w.bottom, pb)) / 2,
        reaches = (x: number) => page.evaluate(([w, x, y]) => window.fold.reaches(w, x, y), [widget, x, y] as const),
        [inner, outer] = code === 'L' ? [w.left + 8, w.right - 4] : [w.right - 8, w.left + 4],
        [inside, beyond] = [await reaches(inner), await reaches(outer)];
      assert.ok(inside && !beyond, `${code}: pressed inside the panel (${inside}), not beyond it (${beyond})`);
      await finish(page);
    }
  });
  await test('a picker opened from a tool that is moving is where it is opened at rest', async () => {
    const tool = '#tools [data-add="coll"]',
      open = (code: string | null) => page.evaluate(code => window.fold.pick(code), code);
    for (const code of ['R', 'R']) {
      const mid = await open(code);
      await still(page);
      await click(page, tool);
      const rest = await open(null);
      await click(page, tool);
      assert.ok(mid.moved && mid.on && rest.on, `${code}: the tool is on its way, and the picker opens`);
      assert.strictEqual(mid.at, rest.at, `${code}: the picker's place`);
    }
  });
  await test('a settings change part way leaves the toolbar’s motion alone, and a cancelled animation still clears up', async () => {
    await press(page, 'R', 40);
    const kept = await page.evaluate(() => window.fold.untouched());
    assert.ok(kept.n > 20, `the toolbar is moving (${kept.n} animations)`);
    assert.ok(kept.same, `the settings change leaves the toolbar's animations as they were`);
    await finish(page);
    await press(page, 'R', 40);
    await page.evaluate(() => window.fold.cancel());
    await finish(page);
  });
  await test('the selection bar has its end place in the first frame of a fold', async () => {
    const bar = () => page.evaluate(() => document.getElementById('selbar')?.style.translate);
    await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
    await still(page);
    for (const code of ['L', 'L']) {
      const was = await bar();
      await press(page, code);
      const first = await bar();
      await finish(page);
      assert.notStrictEqual(was, await bar(), `${code}: the bar moves for the side`);
      assert.strictEqual(first, await bar(), `${code}: and has its end place a frame after the press`);
    }
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
  });
  await test('the selection bar glides with a side, and goes at once again when the fold is over or cut short', async () => {
    const glides = () => page.evaluate(() => document.querySelectorAll('.fold-glide').length);
    await press(page, 'L', 60);
    assert.strictEqual(await glides(), 2, 'the selection bar and the mode card glide');
    await finish(page);
    assert.strictEqual(await glides(), 0, 'and stop with the fold');
    await press(page, 'L', 60);
    await click(page, '#settings [data-set="motion"]');
    await press(page, 'L');
    await finish(page);
    assert.strictEqual(await glides(), 0, 'and when Calm cuts it short');
    await click(page, '#settings [data-set="motion"]');
  });
  await test('opening the right side with Myra’s chat over its column ends with no jump', async () => {
    const resize = async (w: number, h: number) => {
      await l.app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setSize(...s), [w, h] as const);
      await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [w, h] as const);
      await still(page);
    };
    const panel = async () => (await spots(page)).r ?? [];
    const bottom = () => page.$eval('#tray', e => e.getBoundingClientRect().bottom);
    await resize(1100, 600);
    try {
      await page.click('#mPill');
      await still(page);
      await press(page, 'R');
      await finish(page);
      await press(page, 'R', 400);
      const grown = await panel();
      await finish(page);
      assert.ok((await bottom()) < 500, 'the chat shortens Unsorted');
      const ended = await panel();
      assert.ok(
        grown.every((v, i) => Math.abs(v - (ended[i] ?? 0)) < 1),
        'the panel ends where its column does',
      );
    } finally {
      await resize(1440, 900);
    }
  });
  await test('the spring reaches at most 4 px, and no panel is shorter than its rail on the way', async () => {
    for (const code of ['L', 'R', 'L', 'R']) {
      await press(page, code);
      const run: Spots[] = [];
      for (let ms = 0; ms <= 260; ms += 10) {
        await hold(page, ms);
        run.push(await spots(page));
      }
      await finish(page);
      run.push(await spots(page));
      const series = (key: string, i: number) => run.map(s => s[key]?.[i] ?? 0),
        height = (key: string) => series(key, 3).map((b, i) => b - (series(key, 1)[i] ?? 0));
      for (const key of Object.keys(run[0] ?? {}).filter(k => run.every(s => s[k])))
        for (const i of [0, 1, 2, 3]) assert.ok(reach(series(key, i)) <= 4.5, `${code}: ${key} is within 4 px`);
      const side = code.toLowerCase();
      assert.ok(reach(series(side, 0)) + reach(series(side, 2)) > 0.5, `${code}: the panel springs`);
      for (const key of [side, 'tools'])
        assert.ok(reach(height(key)) <= 0.5, `${code}: ${key} is never shorter than its rail, nor taller than its end`);
    }
  });
  // the lag run (FENMYR_MOTION_DELAY) sets every animation's delay itself, so ⌥B's wait can't be read then
  if (!process.env.FENMYR_MOTION_DELAY)
    await test('⌥B sets the right side off 90 ms after the left, and only when both change', async () => {
      const wait = (sel: string) =>
        page.evaluate(sel => {
          const style = getComputedStyle(document.querySelector(sel) ?? document.body, '::after');
          return Math.max(...style.animationDelay.split(',').map(Number.parseFloat));
        }, sel);
      for (const [i, code] of ['B', 'R', 'B', 'B'].entries()) {
        await press(page, code);
        const got = [await wait('#rail'), await wait('#railR')];
        assert.deepStrictEqual(got, [0, [0.09, 0, 0, 0.09][i]], `⌥${code}, step ${i}: the left and right waits`);
        await finish(page);
      }
      await click(page, '#settings [data-set="railR"]');
      assert.strictEqual(await wait('#railR'), 0, 'a switch in Settings after ⌥B waits for nothing');
      await finish(page);
    });
  await test('Calm and reduced motion start no fold, and either switched on part way ends it', async () => {
    const quick = async (folds: boolean, how: string) => {
      const now = await page.evaluate(async () => {
        const f = window.fold;
        await f.press('L', 0);
        return [f.hold(0), f.stray(), f.seen(), document.body.classList.contains('rail-l')];
      });
      assert.deepStrictEqual(now, [0, [], [], folds], `${how}: the side changes at once and starts no fold`);
    };
    for (const how of ['Calm', 'reduced motion']) {
      const switchOn = (on: boolean) =>
        how === 'Calm'
          ? click(page, '#settings [data-set="motion"]')
          : page.emulateMedia({ reducedMotion: on ? 'reduce' : 'no-preference' });
      await page.evaluate(() => window.fold.forget());
      await switchOn(true);
      await quick(true, how);
      await quick(false, how);
      await switchOn(false);
      assert.ok((await press(page, 'L', 60)) > 0, `${how}: a fold is moving`);
      await switchOn(true);
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.strictEqual(await hold(page, 60), 0, `${how}: switched on part way, its animations stop`);
      await finish(page);
      await switchOn(false);
      await reset(page);
    }
  });
  await test('opening and leaving a prototype board start no fold', async () => {
    const { work, repo } = freshRepo('fenmyr-rail-fold-');
    const body = (sel: string) => page.evaluate(sel => document.body.matches(sel), sel);
    const seen = () => page.evaluate(() => window.fold.seen());
    await press(page, 'R');
    await finish(page);
    await page.evaluate(() => window.fold.forget());
    await openPrototype(page, repo);
    await still(page);
    assert.deepStrictEqual(await seen(), [], 'opening one');
    assert.ok(await body('.proto.rail-l.rail-r'), 'with both sides folded at once');
    await page.evaluate(() => window.__fenmyr.openBoard('b'));
    await page.waitForFunction(() => !document.body.classList.contains('proto'));
    await still(page);
    assert.deepStrictEqual(await seen(), [], 'leaving it');
    assert.ok(await body('.rail-r:not(.rail-l, .proto)'), 'and the right side is still folded');
    fs.rmSync(work, { recursive: true, force: true });
  });
  current = null;
  await l.close();

  // Unsorted is saved taller than its column has room for
  const saved = { railL: true, railR: true, panelH: { tray: 800 } };
  const folded = await launch({ ...opts, settings: { ...settings, ...saved } });
  await c.check(`${look}: opening the window with both sides folded starts no fold`, async () => {
    assert.deepStrictEqual(await folded.page.evaluate(() => window.fold.seen()), []);
    assert.ok(await folded.page.evaluate(() => document.body.matches('.rail-l.rail-r')), 'both are folded');
  });
  await c.check(`${look}: an Unsorted too tall for its column opens with no jump`, async () => {
    const bottom = async () => (await spots(folded.page)).r?.[3] ?? 0;
    await still(folded.page);
    await press(folded.page, 'R', 400);
    const grown = await bottom();
    await finish(folded.page);
    assert.ok(Math.abs(grown - (await bottom())) < 1, `the panel ends at ${grown}, its column at ${await bottom()}`);
  });
  await folded.close();
}

await runLook('Fog', { lightTheme: 'fog' });
await runLook('Glass', { glassPanels: true });
c.done();
console.log('railFold ok');
