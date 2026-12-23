// A side folding into a rail, or opening again, moves as one panel, and CSS runs all of it (src/web/ui/sideFold.ts measures at
// the press, the .fold-* rules in web/style.css move). The checks pause the page's fold animations and set their time, so none
// depends on the machine's speed. Only a fold a person asks for moves: not start-up, not a prototype board, not Calm or
// reduced motion. Every finish() also holds that a fold leaves nothing on the page and --tools-h on #sideR, not <body>.
import assert from 'node:assert';
import fs from 'node:fs';
import type { BrowserContext, Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

type Spots = Record<string, number[]>;
declare global {
  interface Window {
    fold: ReturnType<typeof tools>;
  }
}

// What the page is given, as a script of its own: it runs in the page, so it uses nothing from this file.
function tools() {
  const marks = new Set<string>();
  new MutationObserver(rs => {
    for (const r of rs)
      if (r.target instanceof Element) for (const c of r.target.classList) if (c.startsWith('fold-')) marks.add(c);
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  const frames = () => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  const folds = () =>
    document.getAnimations().filter(a => a instanceof CSSAnimation && a.animationName.startsWith('fold-'));
  const inTools = () => folds().filter(a => a.effect instanceof KeyframeEffect && !!a.effect.target?.closest('#tools'));
  const named = (e: Element) => `${e.id || e.localName}.${e.className}`;
  const box = (e: Element) => {
    const r = e.getBoundingClientRect();
    return [r.left, r.top, r.right, r.bottom];
  };
  // a surface is drawn by its ::after, which is all that grows; an open column's is one outline round its widgets
  const glass = (e: Element) => {
    const [l = 0, t = 0, r = 0, b = 0] = box(e),
      s = getComputedStyle(e, '::after'),
      px = (v: string) => Number.parseFloat(v) || 0;
    return [l + px(s.left), t + px(s.top), r - px(s.right), b - px(s.bottom)];
  };
  const outline = (column: Element) => {
    const widgets = [...column.querySelectorAll(':scope > :is(.box, .tray):not(.rail-pop)')],
      shown = widgets.filter(e => e.checkVisibility()),
      [first = [], last = [], room = []] = [shown[0], shown.at(-1), column].map(e => (e ? box(e) : []));
    return [first[0] ?? 0, Math.max(first[1] ?? 0, room[1] ?? 0), first[2] ?? 0, Math.min(last[3] ?? 0, room[3] ?? 0)];
  };
  const hold = (ms: number) => {
    const all = folds();
    for (const a of all) {
      a.pause();
      a.currentTime = ms;
    }
    return all.length;
  };
  return {
    hold,
    // ⌥ and the key, then the animations it starts paused at `ms` once the page has run what the press queued
    press: async (code: string, ms: number) => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, code: `Key${code}`, bubbles: true }));
      hold(0);
      await frames();
      return hold(ms);
    },
    end: () => folds().map(a => a.finish()).length,
    spots: () => {
      const out: Spots = { title: box(document.querySelector('.top') ?? document.body).slice(0, 2) };
      for (const x of ['', 'R']) {
        const rail = document.querySelector(`#rail${x}`),
          column = document.querySelector(`#side${x}`) ?? document.body;
        out[x ? 'r' : 'l'] = rail?.checkVisibility() ? glass(rail) : outline(column);
      }
      out.tools = glass(document.getElementById('tools') ?? document.body);
      for (const b of document.querySelectorAll<HTMLElement>('#tools > button'))
        if (b.checkVisibility()) out[`tool ${b.dataset.add ?? b.id}`] = box(b);
      return out;
    },
    reaches: (selector: string, x: number, y: number) => !!document.elementFromPoint(x, y)?.closest(selector),
    all: (selector: string) =>
      [...document.querySelectorAll(selector)].map(e => {
        const [l = 0, t = 0, r = 0, b = 0] = box(e),
          [x, y] = [(l + r) / 2, (t + b) / 2],
          at = document.elementFromPoint(x, y);
        return { name: named(e), x, y, hit: !!at && e.contains(at), inert: !!e.closest('[inert]') };
      }),
    // what a fold leaves behind: its classes and variables, an `inert` that is not a clash card's, a --tools-h out of place
    stray: () => {
      const marked = '[class*="fold-"], [style*="--fold-"], [inert]:not([id^="cr"])';
      const stray = [...document.querySelectorAll(marked)].map(named);
      const high = `${document.getElementById('tools')?.getBoundingClientRect().height}px`;
      if (document.body.style.getPropertyValue('--tools-h')) stray.push('--tools-h on <body>');
      if (document.getElementById('sideR')?.style.getPropertyValue('--tools-h') !== high) stray.push('--tools-h');
      return stray;
    },
    cancel: () => inTools()[0]?.cancel(),
    // the toolbar's animations after another settings change, and whether they are the ones there were
    untouched: async () => {
      const before = inTools(),
        tilt = () => document.querySelector<HTMLElement>('#settings [data-set="tilt"]')?.click();
      tilt();
      await frames();
      tilt();
      const now = inTools();
      return { n: before.length, same: now.length === before.length && before.every(a => now.includes(a)) };
    },
    pick: async (code: string | null) => {
      if (code) await window.fold.press(code, 60);
      const tool = document.querySelector<HTMLElement>('#tools [data-add="coll"]'),
        pick = document.getElementById('collPick');
      const moved = tool ? getComputedStyle(tool).translate !== 'none' : false;
      tool?.click();
      window.fold.end();
      return { moved, at: `${pick?.style.left} ${pick?.style.top}`, on: !!pick?.classList.contains('on') };
    },
    seen: () => [...marks],
    forget: () => marks.clear(),
  };
}
const prepare = async (context: BrowserContext) => void (await context.addInitScript(`window.fold = (${tools})();`));

// the first note stands under the left column, so the selection bar keeps clear of it there
const note = { type: 'note', w: 220, h: 120, r: 0, color: 'butter' };
const board: Board = {
  id: 'b',
  name: 'Launch plan',
  cards: ['n', 'm'].map((id, i) => ({ ...note, id, x: i ? 700 : -150, y: i ? 300 : 200, title: 'A note' })),
  wires: [],
  tray: Array.from({ length: 12 }, (_, i) => ({ ...note, id: `t${i}`, x: 0, y: 0, title: `Idea ${i}` })),
  view: { x: 300, y: 160, z: 1 },
};

const press = (page: Page, code: string, ms = 0) =>
  page.evaluate(([c, ms]) => window.fold.press(c, ms), [code, ms] as const);
const hold = (page: Page, ms: number) => page.evaluate(ms => window.fold.hold(ms), ms);
const spots = (page: Page) => page.evaluate(() => window.fold.spots());
const click = (page: Page, sel: string) => page.evaluate(s => document.querySelector<HTMLElement>(s)?.click(), sel);
const finish = async (page: Page, strict = true) => {
  await page.evaluate(() => window.fold.end());
  await still(page);
  const left = await page.evaluate(() => window.fold.stray());
  if (strict) assert.ok(!left.length, `a fold left ${left.join(' ')}`);
};
const reset = async (page: Page) => {
  await page.keyboard.press('Escape');
  await finish(page, false);
  for (const code of ['L', 'R'])
    if (await page.evaluate(c => document.body.classList.contains(`rail-${c.toLowerCase()}`), code)) {
      await press(page, code);
      await finish(page, false);
    }
};
const reach = (xs: number[]) => {
  const [a = 0, z = 0] = [xs[0], xs.at(-1)];
  return Math.max(Math.min(a, z) - Math.min(...xs), Math.max(...xs) - Math.max(a, z));
};
function sameSpots(a: Spots, b: Spots, why: string) {
  const shared = Object.keys(a).filter(k => b[k]),
    off = (k: string) => Math.max(...(a[k] ?? []).map((v, i) => Math.abs(v - (b[k]?.[i] ?? 0)))),
    [worst = ''] = [...shared].sort((x, y) => off(y) - off(x));
  assert.ok(shared.length >= 10, `${why}: only ${shared.length} places to compare`);
  assert.ok(off(worst) <= 1, `${why}: ${worst} is ${off(worst).toFixed(2)} px off`);
}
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

  const folded = await launch({ ...opts, settings: { ...settings, railL: true, railR: true } });
  await c.check(`${look}: opening the window with both sides folded starts no fold`, async () => {
    assert.deepStrictEqual(await folded.page.evaluate(() => window.fold.seen()), []);
    assert.ok(await folded.page.evaluate(() => document.body.matches('.rail-l.rail-r')), 'both are folded');
  });
  await folded.close();
}

await runLook('Fog', { lightTheme: 'fog' });
await runLook('Glass', { glassPanels: true });
c.done();
console.log('railFold ok');
