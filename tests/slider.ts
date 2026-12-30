// The shared slider (src/web/ui/slider.ts) as it is drawn and used: Opacity in the bar for the keys, Mixed, the ends and
// the end dot; a capture's read-only control; the draw bar's size; and the handle thinning while held. What is drawn is
// measured, because a slider can pass every check on its value and still draw a handle where there should be none. The two
// halves, the gap round the handle and the end dot are the look of every theme that is not raised and of a raised one with Glass
// panels, which is where all but the last block runs; the last block checks the raised look's one inset track and its disc.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { calm } from './support/calm.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { openCapture } from './support/openCapture.ts';
import { installPaint } from './support/paint.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { activeOf, apart, centreOf, geometry, handleProbe, look, pixelAt, shadowUnder } from './support/sliderProbe.ts';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const picture = (id: string, x: number, opacity: number) => ({
  id,
  type: 'box',
  x,
  y: 0,
  w: 160,
  h: 100,
  r: 0,
  src: PNG,
  img: id,
  opacity,
});
const BOARD = {
  id: 'b',
  name: 'Pictures',
  cards: [picture('one', 0, 0.4), picture('ma', 200, 0.3), picture('mb', 400, 0.7)],
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
};
const l = await launch({ boards: [BOARD], open: 'b', settings: { glassPanels: true } });
let { page } = l;
await installPaint(page);

const TRIGGER = '#selbar [data-pop="opacity"]';
const RANGE = '#selbar .sb-popw.open [data-bop]';
const WRAP = '#selbar .sb-popw.open .slider';
const c = checks({
  after: async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await still(page);
  },
});
const { check } = c;

const opacityOf = (id: string) =>
  page.evaluate(i => {
    const c = window.__fenmyr.curBoard()?.cards.find(x => x.id === i);
    return c?.type === 'box' ? (c.opacity ?? 1) : null;
  }, id);
// the bar fades in after a gesture, and its dropdown opens a moment later
const openOpacity = async (ids: string[]) => {
  await page.evaluate(i => window.__fenmyr.selectOnly(i), ids);
  await calm(page);
  await page.waitForFunction(() => {
    const bar = document.getElementById('selbar');
    return !!bar?.checkVisibility() && getComputedStyle(bar).opacity === '1';
  });
  await page.click(TRIGGER);
  await page.waitForSelector(RANGE);
  await still(page);
  // off the dropdown, so no hover lifts the track
  await page.mouse.move(2, 2);
  await still(page);
};
const read = () =>
  page.evaluate(sel => {
    const input = document.querySelector(sel);
    if (!(input instanceof HTMLInputElement)) return null;
    const wrap = input.parentElement;
    return {
      value: input.value,
      text: input.getAttribute('aria-valuetext'),
      p: wrap?.style.getPropertyValue('--p') ?? '',
      state: wrap?.dataset.state ?? '',
    };
  }, RANGE);
const setValue = (value: number) =>
  page.evaluate(
    ([sel, v]) => {
      const input = document.querySelector(sel);
      if (!(input instanceof HTMLInputElement)) return;
      input.value = String(v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    [RANGE, value] as const,
  );
const blur = () =>
  page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));

try {
  await check('an arrow raises the value by one, and it is read out with its unit', async () => {
    await openOpacity(['one']);
    assert.deepStrictEqual(await read(), { value: '40', text: '40%', p: '0.4', state: '' }, 'it starts at 40%');
    await page.focus(RANGE);
    await page.keyboard.press('ArrowRight');
    await still(page);
    assert.strictEqual(await opacityOf('one'), 0.41, 'the picture fades a step');
    assert.deepStrictEqual(
      await read(),
      { value: '41', text: '41%', p: '0.41', state: '' },
      'the value, what is read out and how far along the wrapper draws it all follow',
    );
  });

  await check('a slider that reads Mixed draws no handle, a whole unset track and no fill', async () => {
    await openOpacity(['one']);
    const single = await handleProbe(page, WRAP);
    assert.ok(
      apart(single.on, single.active) < 40,
      `with a value the handle is drawn in the active colour: ${single.on} against ${single.active}`,
    );
    assert.ok(
      apart(single.on, single.ground) > 120,
      'and the probe sees it, as the ground beside it is another colour',
    );
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await still(page);

    await openOpacity(['ma', 'mb']);
    assert.strictEqual((await read())?.text, 'Mixed', 'the two differ, so it reads Mixed');
    await blur();
    const g = await geometry(page, WRAP);
    assert.strictEqual(g.state, 'mixed', 'the wrapper says so');
    assert.strictEqual(g.before.display, 'none', 'there is no filled half');
    assert.strictEqual(g.after.display, 'block', 'and the unset half is drawn');
    assert.ok(Math.abs(g.after.left) < 0.01, 'from the start of the wrapper');
    assert.ok(Math.abs(g.after.width - g.box.width) < 0.01, 'to its end');
    const mixed = await handleProbe(page, WRAP);
    assert.ok(
      apart(mixed.on, mixed.active) > 120 && apart(mixed.on, mixed.ground) < 12,
      `no handle is drawn where it would be: ${mixed.on} is the ground ${mixed.ground}, not ${mixed.active}`,
    );
  });

  await check('at Home and End the two halves and the handle stay inside the wrapper', async () => {
    await openOpacity(['one']);
    await page.focus(RANGE);
    for (const [key, at] of [
      ['Home', 0],
      ['End', 1],
    ] as const) {
      await page.keyboard.press(key);
      const g = await geometry(page, WRAP);
      assert.strictEqual(g.along, at, `${key} takes the handle to the ${at ? 'end' : 'start'}`);
      // a half with no width has nothing to draw, and at End the unset one is left 1 px past the wrapper, which shows nothing
      for (const [name, half] of [
        ['fill', g.before],
        ['unset half', g.after],
      ] as const)
        assert.ok(
          half.width === 0 || (half.left > -0.01 && half.left + half.width < g.box.width + 0.01),
          `${key}: the ${name} stays inside the wrapper (${half.left} for ${half.width} of ${g.box.width})`,
        );
      const c = centreOf(g) - g.box.x;
      assert.ok(c >= g.thumb / 2 - 0.01 && c <= g.box.width - g.thumb / 2 + 0.01, `${key}: handle inside`);
      assert.ok(Math.abs(g.p - at) < 0.01, `${key}: --p is ${at}`);
      assert.strictEqual(at ? g.after.width : g.before.width, 0, `${key}: the half it has left behind is empty`);
    }
  });

  await check('the dot that marks the end grows with the value', async () => {
    await openOpacity(['one']);
    const dots: number[] = [];
    for (const v of [10, 85]) {
      await setValue(v);
      await blur();
      const g = await geometry(page, WRAP);
      const side = g.after.height,
        right = g.box.x + g.after.left + g.after.width,
        top = g.box.y + g.after.top;
      assert.ok(g.after.width >= side, `at ${v} the unset half is wide enough to hold the square`);
      const px = await look(page, { x: right - side, y: top, width: side, height: side });
      const active = await activeOf(page, WRAP);
      const track = pixelAt(px, right - side, top + side / 2);
      let n = 0;
      for (let y = Math.floor(top); y < Math.floor(top + side); y++)
        for (let x = Math.floor(right - side); x < Math.floor(right); x++) {
          const c = pixelAt(px, x, y);
          if (apart(c, active) < apart(c, track)) n++;
        }
      dots.push(n);
    }
    const [low = 0, high = 0] = dots;
    assert.ok(low > 0, `the dot is there from the start: ${low} pixels`);
    assert.ok(high > low, `and is bigger near the end: ${low} pixels at 10, ${high} at 85`);
  });

  await check('the handle thins while held and comes back, and with calm motion it jumps', async () => {
    await openOpacity(['one']);
    const g = await geometry(page, WRAP);
    const [x, y] = [centreOf(g), g.box.y + g.box.height / 2] as const;
    const press = () =>
      page.evaluate(sel => document.querySelector(sel)?.parentElement?.style.getPropertyValue('--_press'), RANGE);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForFunction(
      sel => document.querySelector(sel)?.parentElement?.style.getPropertyValue('--_press') === '1',
      RANGE,
    );
    await page.mouse.up();
    await page.waitForFunction(
      sel => document.querySelector(sel)?.parentElement?.style.getPropertyValue('--_press') === '0',
      RANGE,
    );

    await page.evaluate(() => document.body.classList.add('calm'));
    try {
      await page.mouse.down();
      assert.strictEqual(await press(), '1', 'with calm motion it is thin at once');
      await page.mouse.up();
      assert.strictEqual(await press(), '0', 'and thick again at once');
    } finally {
      await page.evaluate(() => document.body.classList.remove('calm'));
    }
  });

  await check('the draw bar size moves in real pixels, and is read out with them', async () => {
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await blur();
    await page.keyboard.press('p');
    await page.waitForFunction(() => !!document.getElementById('drawbar')?.checkVisibility());
    await still(page);
    const size = async () => ({
      shown: Number(await page.textContent('#dbsVal')),
      text: await page.getAttribute('#dbsInput', 'aria-valuetext'),
      p: await page.$eval('#dbsInput', i => Number(i.parentElement?.style.getPropertyValue('--p'))),
    });
    const start = (await size()).shown;
    await page.focus('#dbsInput');
    await page.keyboard.press('ArrowRight');
    const next = start + Math.max(1, Math.round(start * 0.08));
    const after = await size();
    assert.strictEqual(after.shown, next, `an arrow takes ${start} px to ${next}`);
    assert.strictEqual(after.text, `${next} px`, 'and it is read out in pixels');
    assert.ok(after.p > 0 && after.p < 1, 'the handle sits along the way');
    await page.keyboard.press('Home');
    const home = await size();
    assert.deepStrictEqual([home.shown, home.text, home.p], [2, '2 px', 0], 'Home is the thinnest, at the start');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('drawbar')?.checkVisibility());
  });

  // a capture's controls are read only: the frame keeps the values the capture was taken with
  await check("a capture's slider is drawn disabled, and neither a key nor a drag moves it", async () => {
    const { repo } = freshRepo('fenmyr-slider-');
    const git = (...a: string[]) =>
      execFileSync('git', ['-C', repo, ...a])
        .toString()
        .trim();
    git('config', 'user.name', 'Ann');
    git('config', 'user.email', 'ann@example.com');
    await openPrototype(page, repo);
    const dir = await page.evaluate(() => {
      const b = window.__fenmyr.curBoard();
      return b?.kind === 'prototype' ? b.proto.dir : '';
    });
    fs.writeFileSync(
      path.join(repo, dir, 'src/tweaks.json'),
      JSON.stringify({
        radius: { kind: 'number', label: 'Border radius', min: 0, max: 40, step: 1, unit: 'px', value: 10 },
      }),
    );
    fs.writeFileSync(
      path.join(repo, dir, 'src/App.tsx'),
      `import { useTweaks } from './tweaks';\n\nexport function App() {\n  const tweaks = useTweaks();\n  return <main><input className="field" style={{ borderRadius: \`\${tweaks.radius}px\` }} /></main>;\n}\n`,
    );
    await page.click('[data-pv="refresh"]');
    const frame = await page
      .locator('#pr-preview iframe')
      .elementHandle()
      .then(h => h?.contentFrame());
    assert.ok(frame, 'the preview has its frame');
    await frame.waitForFunction(() => {
      const i = document.querySelector('input.field');
      return !!i && getComputedStyle(i).borderTopLeftRadius === '10px';
    });
    git('add', '-A');
    git('commit', '-qm', 'A');
    const shot = git('rev-parse', 'HEAD');
    await page.click('[data-pv="capture"]');
    await page.waitForFunction(
      c => window.__fenmyr.curBoard()?.cards.some(x => Reflect.get(Object(Reflect.get(x, 'capture')), 'commit') === c),
      shot,
    );
    await openCapture(page);

    const own = '.pv-knobs .slider';
    const g = await geometry(page, own);
    assert.strictEqual(await page.locator(`${own} > input`).isDisabled(), true, 'the input is disabled');
    assert.strictEqual(await page.locator(`${own}[data-disabled]`).count(), 1, 'and the wrapper says so');
    const value = () => page.locator(`${own} > input`).inputValue();
    assert.strictEqual(await value(), '10', 'it shows the capture’s value');
    await page.locator(`${own} > input`).evaluate(i => i instanceof HTMLElement && i.focus());
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('End');
    assert.strictEqual(await value(), '10', 'a key does nothing');
    await page.mouse.move(g.box.x + g.thumb, g.box.y + g.box.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.box.x + g.box.width - 2, g.box.y + g.box.height / 2, { steps: 5 });
    await page.mouse.up();
    assert.strictEqual(await value(), '10', 'a drag does nothing');
    assert.ok(
      !(await page.$eval(own, w => (w instanceof HTMLElement ? w.style.getPropertyValue('--_press') : ''))),
      'and the handle does not thin under a press it cannot take',
    );
  });

  c.done();
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
} finally {
  await l.close();
}

// the raised look: one inset track under the whole width with the accent's fill up to the handle, and a disc for the handle
// smooth, since the handle's shadow is read from single pixels, which the matte finish's grain moves
const raised = await launch({ boards: [BOARD], open: 'b', settings: { matte: false } });
page = raised.page;
try {
  await installPaint(page);
  const r = checks({
    after: async () => {
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await still(page);
    },
  });

  await r.check('raised: a slider that reads Mixed draws no fill, a whole unset track and no handle', async () => {
    await openOpacity(['one']);
    assert.ok((await shadowUnder(page, WRAP)) > 8, 'with a value the handle is drawn, as the shadow it casts shows');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await still(page);

    await openOpacity(['ma', 'mb']);
    assert.strictEqual((await read())?.text, 'Mixed', 'the two differ, so it reads Mixed');
    await blur();
    const g = await geometry(page, WRAP);
    assert.strictEqual(g.state, 'mixed', 'the wrapper says so');
    assert.strictEqual(g.before.display, 'none', 'there is no fill');
    assert.strictEqual(g.after.display, 'block', 'and the track is drawn');
    assert.ok(Math.abs(g.after.left) < 0.01 && Math.abs(g.after.width - g.box.width) < 0.01, 'the whole width of it');
    assert.ok((await shadowUnder(page, WRAP)) < 2, 'and no handle casts a shadow');
  });

  await r.check(
    'raised: at Home and End the track is whole and the fill ends at the handle, inside the wrapper',
    async () => {
      await openOpacity(['one']);
      await page.focus(RANGE);
      for (const [key, at] of [
        ['Home', 0],
        ['End', 1],
      ] as const) {
        await page.keyboard.press(key);
        const g = await geometry(page, WRAP);
        assert.strictEqual(g.along, at, `${key} takes the handle to the ${at ? 'end' : 'start'}`);
        assert.strictEqual(g.thumb, 26, 'the handle is 26 px across');
        assert.ok(
          Math.abs(g.after.left) < 0.01 && Math.abs(g.after.width - g.box.width) < 0.01,
          `${key}: the track is the whole width of the wrapper`,
        );
        assert.ok(g.before.left >= 3 - 0.01, `${key}: the fill starts 3 px in`);
        assert.ok(
          Math.abs(g.before.left + g.before.width - (centreOf(g) - g.box.x)) < 0.01,
          `${key}: and ends at the handle's middle (${g.before.left} for ${g.before.width})`,
        );
        assert.ok(centreOf(g) - g.box.x >= g.thumb / 2 - 0.01, `${key}: the handle is inside`);
        assert.ok(centreOf(g) - g.box.x <= g.box.width - g.thumb / 2 + 0.01, `${key}: the handle is inside`);
      }
    },
  );

  await r.check('raised: no dot marks the end of the track', async () => {
    await openOpacity(['one']);
    const image = await page.$eval(WRAP, w => getComputedStyle(w, '::after').backgroundImage);
    assert.strictEqual(image, 'none');
  });

  r.done();
  assert.deepStrictEqual(raised.errors, [], 'no errors on the page');
  console.log('slider: ok');
} finally {
  await raised.close();
}
