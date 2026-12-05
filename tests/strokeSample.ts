// The draw bar's size row shows a short stroke drawn the way the selected tool draws, and the bubble over the knob shows
// the same stroke at its true size on the board. Wording and sums that need no window are checked on the markup first:
// the stretch, the pen's outline against the marker's set width, the highlighter's see-through look, the eraser's outline
// and the bubble's size at a zoom and at its cap. Then the app draws it, and what shows is measured: that every tool at
// its thinnest, its usual and its thickest fits the slot, that the sample follows the size and the colour, and that the
// bubble grows with the board's zoom.
import assert from 'node:assert';
import { INKS } from '../src/web/tools/ink.ts';
import { type Fit, SLOT, stretch, strokeSample } from '../src/web/tools/strokeSample.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const TOOLS = ['pen', 'marker', 'hi', 'eraser'];
const SIZES: Record<string, number[]> = { pen: [2, 9, 48], marker: [2, 8, 40], hi: [8, 24, 72], eraser: [10, 28, 90] };
const slot: Fit = { kind: 'slot', ...SLOT };

// the numbers of an attribute on the sample's own <svg>
const num = (svg: string, attr: string) => Number(new RegExp(`<svg [^>]*\\b${attr}="([^"]+)"`).exec(svg)?.[1]);
const view = (svg: string) => (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '').split(' ').map(Number);
const board = (zoom: number, cap = 110): Fit => ({ kind: 'board', zoom, cap });

// ---------- no window: the markup ----------
{
  for (const tool of TOOLS) {
    let last = 0;
    for (let size = 2; size <= 90; size++) {
      const s = stretch(tool, size);
      assert.ok(s >= last && s >= 1, `${tool} ${size}: the gesture never shrinks as the size grows`);
      last = s;
    }
  }
  for (let size = 2; size <= 9; size++)
    assert.strictEqual(stretch('pen', size), 1, `the pen at ${size} keeps its gesture`);
  assert.ok(stretch('marker', 40) > 1 && stretch('hi', 72) > 1, 'a wide marker and highlighter get a longer S');

  for (const tool of TOOLS) {
    const [a, b] = [SIZES[tool]?.[0] ?? 0, SIZES[tool]?.at(-1) ?? 0];
    assert.notStrictEqual(
      strokeSample(tool, a, 'ink', slot),
      strokeSample(tool, b, 'ink', slot),
      `${tool}: it follows the size`,
    );
  }

  const pen = strokeSample('pen', 9, 'sky', slot);
  assert.ok(/<path style="fill:#4f8fc9" d="M[^"]+ Z"\/>/.test(pen), 'the pen is the ink renderer’s filled ribbon');
  assert.ok(!pen.includes('stroke-width'), 'a ribbon has no stroke width to set');

  for (const size of [2, 8, 40]) {
    const marker = strokeSample('marker', size, 'sky', slot);
    assert.ok(
      marker.includes(`stroke-width="${size}"`),
      `the marker is stroked at its set width, ${size}, before fitting`,
    );
    assert.ok(marker.includes('fill="none"') && !marker.includes('opacity'), 'and drawn solid');
  }
  assert.ok(
    /stroke-width="24"[^>]*opacity=".38"|opacity=".38"[^>]*stroke-width="24"/.test(
      strokeSample('hi', 24, 'butter', slot),
    ),
    'the highlighter is stroked at its set width, see-through at .38',
  );

  const er = strokeSample('eraser', 28, 'ink', slot);
  assert.ok(
    er.includes('var(--snow)') && er.includes('var(--ink)') && er.includes('<mask'),
    'the eraser is a snow band outlined in ink',
  );
  assert.ok(!/#[0-9a-f]{3,6}\b/i.test(er), 'with no colour of its own');
  const maskId = (svg: string) => /<mask id="([^"]+)"/.exec(svg)?.[1];
  assert.notStrictEqual(
    maskId(er),
    maskId(strokeSample('eraser', 28, 'ink', board(1))),
    'the slot’s and the bubble’s masks never share an id',
  );

  // the bubble: the stroke at the board's size times the zoom, and no bigger than its cap as a whole
  for (const zoom of [0.5, 1, 2]) {
    const s = strokeSample('marker', 2, 'ink', board(zoom)),
      [, , vw] = view(s);
    assert.ok(
      Math.abs(num(s, 'width') / (vw ?? 1) - zoom) < 0.01,
      `marker 2 at zoom ${zoom} is ${zoom} px per board unit`,
    );
  }
  const big = strokeSample('marker', 40, 'ink', board(3)),
    small = strokeSample('marker', 40, 'ink', board(3, 55)),
    [, , bw, bh] = view(big);
  assert.ok(
    Math.abs(Math.max(num(big, 'width'), num(big, 'height')) - 110) < 0.01,
    'a sample that passes 110 px is scaled to 110',
  );
  assert.ok(
    Math.abs(num(big, 'width') / num(big, 'height') - (bw ?? 1) / (bh ?? 1)) < 0.01,
    'as a whole, so its shape stays',
  );
  assert.ok(Math.abs(num(small, 'width') * 2 - num(big, 'width')) < 0.05, 'the cap is the one it is given');
}

// ---------- the app draws it ----------
type Look = {
  ink: { l: number; t: number; r: number; b: number };
  host: { l: number; t: number; r: number; b: number };
  markup: string;
};
const l = await launch({ settings: { theme: 'light' } });
const { page } = l;
await installPaint(page);
await page.keyboard.press('p');
await page.waitForFunction(() => !!document.getElementById('drawbar')?.checkVisibility());
await still(page);

// what is drawn in the slot or the bubble: the ink's box in window pixels (the sample's own paths, stroke included) and
// the box it has to sit in
const look = (host: string): Promise<Look> =>
  page.evaluate(host => {
    const el = document.querySelector(host),
      svg = el?.querySelector('svg'),
      ctm = svg?.getScreenCTM();
    if (!el || !svg || !ctm) throw new Error(`nothing is drawn in ${host}`);
    const box = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
    for (const p of svg.querySelectorAll(':scope > path')) {
      if (!(p instanceof SVGGraphicsElement)) continue;
      const bb = p.getBBox(),
        grow = (Number(p.getAttribute('stroke-width')) || 0) / 2;
      box.l = Math.min(box.l, (bb.x - grow) * ctm.a + ctm.e);
      box.r = Math.max(box.r, (bb.x + bb.width + grow) * ctm.a + ctm.e);
      box.t = Math.min(box.t, (bb.y - grow) * ctm.d + ctm.f);
      box.b = Math.max(box.b, (bb.y + bb.height + grow) * ctm.d + ctm.f);
    }
    const r = el.getBoundingClientRect();
    return { ink: box, host: { l: r.left, t: r.top, r: r.right, b: r.bottom }, markup: svg.outerHTML };
  }, host);

const pick = async (tool: string) => {
  await page.click(`[data-pen="${tool}"]`);
  await still(page);
};
const size = async () => Number(await page.textContent('#dbsVal'));
// a path's paint as pixels: [r, g, b, a], with the path's own opacity in the last
const paintOf = (host: string, which: 'fill' | 'stroke', nth = 0) =>
  page.evaluate(
    ([host, which, nth]) => {
      const p = document.querySelectorAll(`${host} svg > path`)[Number(nth)];
      if (!p) throw new Error(`no path ${nth} in ${host}`);
      const s = getComputedStyle(p),
        [r = 0, g = 0, b = 0, a = 1] = window.__paint(which === 'fill' ? s.fill : s.stroke);
      return [r, g, b, a * Number(s.opacity) * Number(which === 'stroke' ? s.strokeOpacity : s.fillOpacity)];
    },
    [host, which, nth] as const,
  );
const named = (css: string) => page.evaluate(css => window.__paint(css), css);
const rounded = (c: readonly number[]) => c.map(v => Math.round(v * 100) / 100);

const failed: string[] = [];
const check = async (name: string, run: () => Promise<void>) => {
  try {
    await run();
  } catch (e) {
    failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
};

await check(
  'every tool at its thinnest, usual and thickest fits the slot, and the sample follows the size',
  async () => {
    for (const tool of TOOLS) {
      await pick(tool);
      const seen = new Map<number, string>();
      const keys = [undefined, 'Home', 'End'];
      for (const key of keys) {
        if (key) {
          await page.focus('#dbsInput');
          await page.keyboard.press(key);
          await still(page);
        }
        const { ink, host, markup } = await look('#dbsDot'),
          px = await size();
        assert.deepStrictEqual(
          [host.r - host.l, host.b - host.t],
          [SLOT.w, SLOT.h],
          `the slot is ${SLOT.w} by ${SLOT.h}`,
        );
        const inside =
          ink.l >= host.l - 0.01 && ink.t >= host.t - 0.01 && ink.r <= host.r + 0.01 && ink.b <= host.b + 0.01;
        assert.ok(
          inside,
          `${tool} ${px}: the sample ${JSON.stringify(ink)} sits inside the slot ${JSON.stringify(host)}`,
        );
        assert.ok(ink.r - ink.l > 4, `${tool} ${px}: and shows`);
        seen.set(px, markup);
      }
      assert.strictEqual(seen.size, 3, `${tool}: its usual, thinnest and thickest are three sizes`);
      assert.strictEqual(new Set(seen.values()).size, 3, `${tool}: and three different samples`);
    }
  },
);

await check('the sample follows the selected colour, and the highlighter is see-through', async () => {
  const ink = await named(
    (await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--pen-ink'))).trim(),
  );
  for (const tool of ['pen', 'marker', 'hi']) {
    await pick(tool);
    const which = tool === 'pen' ? 'fill' : 'stroke',
      alpha = tool === 'hi' ? 0.38 : 1;
    for (const [name, want] of [
      ['sky', await named(INKS.sky ?? '')],
      ['butter', await named(INKS.butter ?? '')],
      ['ink', ink],
    ] as const) {
      await page.click(`#dbColors [data-ink="${name}"]`);
      for (const host of ['#dbsDot', '#dbsBub']) {
        const got = await paintOf(host, which);
        assert.deepStrictEqual(rounded(got.slice(0, 3)), rounded(want.slice(0, 3)), `${tool} in ${name}, ${host}`);
        assert.ok(Math.abs((got[3] ?? 0) - alpha) < 0.005, `${tool} ${host} paints at ${alpha}, not ${got[3]}`);
      }
    }
  }
});

await check('the eraser is a snow band with an ink outline', async () => {
  await pick('eraser');
  const snow = await named(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--snow'))),
    ink = await named(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--ink')));
  for (const host of ['#dbsDot', '#dbsBub']) {
    const band = await paintOf(host, 'stroke', 0),
      edge = await paintOf(host, 'stroke', 1);
    assert.deepStrictEqual(rounded(band.slice(0, 3)), rounded(snow.slice(0, 3)), `${host}: the band is snow`);
    assert.ok(Math.abs((band[3] ?? 0) - 0.6) < 0.005, `${host}: and see-through at .6`);
    assert.deepStrictEqual(rounded(edge.slice(0, 3)), rounded(ink.slice(0, 3)), `${host}: its outline is ink`);
    assert.strictEqual(edge[3], 1, `${host}: drawn solid`);
  }
});

await check('the bubble shows the stroke at its true size at the board’s zoom, and no bigger than 110', async () => {
  const zoomTo = (z: number) =>
    page.evaluate(z => {
      window.__fenmyr.view.z = z;
    }, z);
  // a press on the knob is what draws the bubble at the zoom the board has now
  const press = async () => {
    await page.evaluate(() => {
      document.getElementById('dbsInput')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup'));
    });
    await still(page);
  };
  const bubble = async (tool: string, z: number) => {
    await pick(tool);
    await zoomTo(z);
    await page.focus('#dbsInput');
    await page.keyboard.press('Home');
    await press();
    const { ink } = await look('#dbsBub'),
      px = await size();
    return { px, w: ink.r - ink.l, h: ink.b - ink.t };
  };
  // the marker is stroked at its size, so its box at 1 and at 2 differ by the zoom exactly
  const one = await bubble('marker', 1),
    two = await bubble('marker', 2);
  assert.strictEqual(one.px, two.px, 'the same size');
  assert.ok(
    Math.abs(two.w / one.w - 2) < 0.02 && Math.abs(two.h / one.h - 2) < 0.02,
    `at zoom 2 it is twice as big: ${one.w} then ${two.w}`,
  );
  const half = await bubble('marker', 0.5);
  assert.ok(Math.abs(one.w / half.w - 2) < 0.02, `and at 0.5 half: ${half.w} against ${one.w}`);
  // the biggest marker at a big zoom is more than 110 px, so it is scaled as a whole to 110
  await page.focus('#dbsInput');
  await page.keyboard.press('End');
  await zoomTo(4);
  await press();
  const capped = await look('#dbsBub');
  assert.ok(
    Math.abs(Math.max(capped.ink.r - capped.ink.l, capped.ink.b - capped.ink.t) - 110) < 0.6,
    `a stroke that passes 110 px is drawn at 110: ${JSON.stringify(capped.ink)}`,
  );
  // the eraser is a size on screen, so the board's zoom doesn't change it
  const e1 = await bubble('eraser', 1),
    e2 = await bubble('eraser', 2);
  assert.ok(Math.abs(e1.w - e2.w) < 0.02, `the eraser ignores the zoom: ${e1.w} and ${e2.w}`);
  await zoomTo(1);
});

await l.close();
assert.deepStrictEqual(failed, [], failed.join('\n'));
console.log('strokeSample: ok');
