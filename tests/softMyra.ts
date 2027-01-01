// Myra's pill in a raised look (#1041): her picture sits in an inset circle at the pill's left, and the circle is drawn only while she
// is in it. She is centred in it; with her character off there is no circle and the words sit where they did before it; while she is
// perched in the open chat's header it is not drawn either, and it is back when she has hopped home; a phone has no pill.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const board: Board = {
  id: 'b',
  name: 'B',
  cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' }],
  links: [],
  tray: [],
  view: { x: 300, y: 200, z: 1 },
};

type Box = { l: number; t: number; r: number; b: number };

// the pill, its circle (the ::before the page computes), where its words start, and the box round the pixels her canvas has drawn
async function measure(page: Page) {
  await page.waitForFunction(() => {
    const c = document.getElementById('goo');
    if (!(c instanceof HTMLCanvasElement) || getComputedStyle(c).display === 'none') return true;
    return (
      c
        .getContext('2d')
        ?.getImageData(0, 0, c.width, c.height)
        .data.some((v, i) => i % 4 === 3 && v > 0) ?? false
    );
  });
  return page.evaluate(() => {
    const pill = document.getElementById('mPill'),
      ask = document.querySelector('#mPill .m-ask'),
      goo = document.getElementById('goo');
    if (!pill || !ask || !(goo instanceof HTMLCanvasElement)) throw new Error('no pill');
    const p = pill.getBoundingClientRect(),
      s = getComputedStyle(pill),
      b = getComputedStyle(pill, '::before'),
      size = Number.parseFloat(b.width),
      high = Number.parseFloat(b.height),
      left = p.left + Number.parseFloat(b.left),
      top = p.top + Number.parseFloat(b.top) - high / 2;
    // the pixels she has drawn, in the page's coordinates
    let sprite: Box | null = null;
    if (getComputedStyle(goo).display !== 'none') {
      const g = goo.getContext('2d'),
        r = goo.getBoundingClientRect(),
        { data, width, height } = g?.getImageData(0, 0, goo.width, goo.height) ?? { data: [], width: 0, height: 0 };
      let [x0, y0, x1, y1] = [width, height, -1, -1];
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
          if ((data[(y * width + x) * 4 + 3] ?? 0) > 0)
            [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      const kx = r.width / width,
        ky = r.height / height;
      sprite = { l: r.left + x0 * kx, t: r.top + y0 * ky, r: r.left + (x1 + 1) * kx, b: r.top + (y1 + 1) * ky };
    }
    return {
      display: s.display,
      height: p.height,
      at: p.left,
      askAt: ask.getBoundingClientRect().left - p.left,
      // a circle is there when the ::before is the inset round 48 px of the raised look and is shown
      circle: b.boxShadow.includes('inset') && size === 48 && Number(b.opacity) === 1,
      round: { l: left, t: top, r: left + size, b: top + high } satisfies Box,
      sprite,
    };
  });
}
type Measured = Awaited<ReturnType<typeof measure>>;

const open = async (settings: Record<string, unknown>) => {
  const l = await launch({ boards: [board], open: 'b', settings });
  await still(l.page);
  return l;
};

const c = checks();

for (const [name, settings] of [
  ['Default light', { theme: 'light' }],
  ['Default dark', { theme: 'dark' }],
] as const) {
  const l = await open(settings);
  try {
    const m: Measured = await measure(l.page);
    await c.check(`${name}: her picture is inside the circle and centred in it`, () => {
      const { round, sprite } = m;
      assert.ok(m.circle, 'the circle is drawn');
      assert.ok(sprite, 'she is drawn');
      const [cx, cy] = [(round.l + round.r) / 2, (round.t + round.b) / 2],
        radius = (round.r - round.l) / 2;
      assert.ok(
        Math.abs((sprite.l + sprite.r) / 2 - cx) <= 2.5,
        `across: ${(sprite.l + sprite.r) / 2} in a circle about ${cx}`,
      );
      assert.ok(
        Math.abs((sprite.t + sprite.b) / 2 - cy) <= 2.5,
        `down: ${(sprite.t + sprite.b) / 2} in a circle about ${cy}`,
      );
      for (const [x, y] of [
        [sprite.l, sprite.t],
        [sprite.r, sprite.t],
        [sprite.l, sprite.b],
        [sprite.r, sprite.b],
      ] as const)
        assert.ok(Math.hypot(x - cx, y - cy) <= radius, `her box's corner ${x},${y} is outside the circle`);
    });
    await c.check(`${name}: the words start clear of the circle`, () => {
      assert.ok(
        m.askAt >= m.round.r - m.at + 4,
        `the words start ${m.askAt} px in, the circle ends ${m.round.r - m.at} in`,
      );
    });
    await c.check(
      `${name}: with the chat open she has gone from it, so the circle is not drawn, and it is back when she is`,
      async () => {
        await l.page.click('#mPill');
        await l.page.waitForFunction(() => window.__fenmyr.perched());
        await still(l.page);
        assert.strictEqual((await measure(l.page)).circle, false, 'empty while she is in the chat');
        await l.page.click('#mcClose');
        await l.page.waitForFunction(() => !window.__fenmyr.perched());
        await still(l.page);
        assert.strictEqual((await measure(l.page)).circle, true, 'drawn again once she is home');
      },
    );
    await c.check(`${name}: on a phone there is no pill, so no circle`, async () => {
      await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(600, 900));
      await l.page.waitForFunction(() => document.body.classList.contains('phone'));
      await still(l.page);
      assert.strictEqual((await measure(l.page)).display, 'none');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// with her character off the pill is as it was before the circle: no circle, and the same height and place for its words as in the looks
// that are not raised
const off = { myraCalm: 'hidden' };
const bare: Record<string, Measured> = {};
for (const [name, settings] of [
  ['Default light', { theme: 'light', ...off }],
  ['Default dark', { theme: 'dark', ...off }],
  ['Clear', { theme: 'light', lightTheme: 'clear', ...off }],
] as const) {
  const l = await open(settings);
  try {
    bare[name] = await measure(l.page);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
for (const name of ['Default light', 'Default dark'] as const) {
  await c.check(`${name}: with her character off there is no circle and the pill is as it was`, () => {
    const m = bare[name],
      before = bare.Clear;
    assert.ok(m && before);
    assert.strictEqual(m.circle, false, 'no circle');
    assert.strictEqual(m.sprite, null, 'she is not drawn');
    assert.strictEqual(m.height, before.height, 'as tall as before');
    assert.strictEqual(m.askAt, before.askAt, 'its words in the same place');
  });
}

c.done();
