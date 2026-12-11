// A selected wire's bar sits beside the wire's middle when there is room, as it always has. When there is none, the bar
// goes above it and clears the whole wire, so it never covers an end handle you drag to reattach it, nor the line.
import assert from 'node:assert';
import { note } from './support/angledKit.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

// a short upright wire, whose middle is close to both its ends, and an angled one that turns twice between its ends,
// both with their middle at x = 100
const board = {
  id: 'clear',
  name: 'Clear',
  cards: [note('A', 0, 0), note('C', 0, 160), note('E', -130, 400), note('F', 130, 640)],
  links: [
    { id: 's', a: 'A', b: 'C' },
    { id: 'z', a: 'E', b: 'F', angled: true, pa: { u: 1, v: 0.5 }, pb: { u: 0, v: 0.5 } },
  ],
  tray: [],
  view: { x: 300, y: 100, z: 1 },
};

const l = await launch({ boards: [board], open: 'clear' });
const { page } = l;

const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
// the bar steps aside while the view settles, and is placed again in the frame after it does
const settled = async () => {
  await page.waitForFunction(() => !document.getElementById('stage')?.classList.contains('moving'));
  await frames();
};
const barUp = () =>
  page.waitForFunction(() => {
    const bar = document.getElementById('selbar');
    return !!bar?.dataset.side && !bar.classList.contains('paused');
  });

const resize = async (width: number) => {
  await l.app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0]?.setSize(w, 900), width);
  await page.waitForFunction(w => innerWidth === w, width);
  await still(page);
};
const view = async (v: { x: number; y: number; z: number }) => {
  await page.evaluate(v => {
    Object.assign(window.__fenmyr.view, v);
    window.__fenmyr.applyView();
  }, v);
  await settled();
};

type Edges = { l: number; t: number; r: number; b: number };
const meets = (a: Edges, b: Edges) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const holds = (a: Edges, p: { x: number; y: number }) => p.x >= a.l && p.x <= a.r && p.y >= a.t && p.y <= a.b;

// the bar, the wire's end dots and 80 points along its line, on screen
const drawn = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.selectWire(id), id);
  await settled();
  await barUp();
  return page.evaluate(id => {
    const edges = (r: DOMRect, grow = 0) => ({
        l: r.left - grow,
        t: r.top - grow,
        r: r.right + grow,
        b: r.bottom + grow,
      }),
      bar = document.getElementById('selbar'),
      hit = document.querySelector<SVGPathElement>(`.wires path.w-hit[data-wire="${id}"]`),
      to = hit?.getScreenCTM();
    if (!bar || !hit) throw new Error(`the bar or the wire ${id} is not on the page`);
    return {
      side: bar.dataset.side,
      bar: edges(bar.getBoundingClientRect()),
      // the dot with its outline, which its bounding box leaves out
      ends: [...document.querySelectorAll<SVGCircleElement>(`.w-end[data-wire="${id}"]`)].map(c =>
        edges(
          c.getBoundingClientRect(),
          (parseFloat(getComputedStyle(c).strokeWidth) / 2) * (c.getScreenCTM()?.a ?? 1),
        ),
      ),
      line: Array.from({ length: 81 }, (_, i) => {
        const p = hit.getPointAtLength((hit.getTotalLength() * i) / 80).matrixTransform(to ?? undefined);
        return { x: p.x, y: p.y };
      }),
    };
  }, id);
};

// the bar clears both end dots and every point of the line
async function clear(id: string) {
  const w = await drawn(id);
  assert.strictEqual(w.side, 'above', `the bar of ${id} has no room beside it, so it goes above`);
  assert.strictEqual(w.ends.length, 2, 'the wire has both its end dots');
  for (const [i, end] of w.ends.entries()) assert.ok(!meets(w.bar, end), `the bar covers end ${i} of ${id}`);
  assert.deepStrictEqual(
    w.line.filter(p => holds(w.bar, p)),
    [],
    `the bar covers points of the line of ${id}`,
  );
}

const c = checks({ after: () => page.keyboard.press('Escape') });

await c.check('with room beside it, the bar of an upright wire sits beside its middle', async () => {
  await view({ x: 300, y: 100, z: 1 });
  const w = await drawn('s');
  assert.strictEqual(w.side, 'right');
  assert.ok(
    w.line.filter(p => p.y >= w.bar.t && p.y <= w.bar.b).every(p => p.x < w.bar.l),
    'and the line, where the bar is level with it, is to its left',
  );
});

await resize(1200);

// in a 1200 px window the bar is about 490 px wide, and a wire in the middle of the view has about 300 px beside it
await c.check('with none, the bar of a short upright wire clears both its ends', async () => {
  await view({ x: 500, y: 100, z: 1 });
  await clear('s');
});

await c.check('with none, the bar of an angled wire clears the whole route', async () => {
  await view({ x: 500, y: 100, z: 1 });
  await clear('z');
});

await c.check('zoomed in, where the end dots are bigger, the bar still clears them', async () => {
  await view({ x: 350, y: -50, z: 3 });
  await clear('s');
});

const errors = [...l.errors];
await l.close();
c.done();
assert.deepStrictEqual(errors, []);
console.log('WIRE BAR CLEAR OK');
