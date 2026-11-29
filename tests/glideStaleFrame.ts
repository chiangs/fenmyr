// A glide of the view is timed on the frames' own clock. After a long task the next frame is stamped before the moment
// the glide began, so a glide timed from performance.now() eased far past where it started: a zoom glide set the zoom
// below 0, and the board froze for good drawing its dots. This busies the page, starts each glide in the same task, and
// reads the view on every frame after: the page still answers, and the view only ever moves from where it was to where
// it is going.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { check } from './support/wireKit.ts';

const note = (id: string, x: number, y: number) => ({
  id,
  type: 'note',
  x,
  y,
  w: 200,
  h: 100,
  r: 0,
  title: id,
  color: 'butter',
});
const l = await launch({
  boards: [
    {
      v: 10,
      id: 'g',
      name: 'Glide',
      color: 'sky',
      cards: [note('near', 300, 200), note('far', 40000, 200)],
      wires: [],
      tray: [],
      view: { x: 0, y: 0, z: 1 },
    },
  ],
  open: 'g',
});
const { page } = l;

// the view on each frame for a while after `start` runs at the end of a 600 ms busy task, or TIMEOUT when the page froze
const framesAfterBusy = (start: 'zoom' | 'layer') =>
  Promise.race([
    page.evaluate(
      start =>
        new Promise<number[][]>(res => {
          const view = () => {
            const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\((-?[\d.e-]+)\)/.exec(
              document.getElementById('world')?.style.transform ?? '',
            );
            return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [];
          };
          setTimeout(() => {
            const out = [view()];
            const until = performance.now() + 600;
            while (performance.now() < until) {}
            if (start === 'zoom')
              dispatchEvent(new KeyboardEvent('keydown', { key: '=', ctrlKey: true, bubbles: true, cancelable: true }));
            else if (start === 'layer') {
              const row = document.querySelector('#layers .ly[data-key="far"]');
              if (row instanceof HTMLElement) row.click();
            }
            const end = performance.now() + 700;
            const frame = () => {
              out.push(view());
              if (performance.now() < end) requestAnimationFrame(frame);
              else res(out);
            };
            requestAnimationFrame(frame);
          });
        }),
      start,
    ),
    new Promise<'TIMEOUT'>(res => setTimeout(() => res('TIMEOUT'), 10000)),
  ]);
// whether every value stays between the first and the last, so the glide never went past either end
const between = (xs: number[]) => {
  const lo = Math.min(xs[0] ?? 0, xs.at(-1) ?? 0) - 0.5,
    hi = Math.max(xs[0] ?? 0, xs.at(-1) ?? 0) + 0.5;
  return xs.every(x => x >= lo && x <= hi);
};

try {
  await check(
    'a zoom glide started after a long task never sends the zoom past its ends, and the page still answers',
    async () => {
      await still(page);
      const frames = await framesAfterBusy('zoom');
      assert.notStrictEqual(frames, 'TIMEOUT', 'the page still answers');
      if (frames === 'TIMEOUT') return;
      const zooms = frames.map(f => f[2] ?? NaN);
      assert.ok((zooms.at(-1) ?? 0) > (zooms[0] ?? 0), `it zoomed in: ${zooms[0]} to ${zooms.at(-1)}`);
      assert.ok(between(zooms), `the zoom stayed between where it started and where it went: ${zooms.join(', ')}`);
    },
  );

  await check('bringing a card in from Layers after a long task never moves the view past its ends', async () => {
    await still(page);
    const frames = await framesAfterBusy('layer');
    assert.notStrictEqual(frames, 'TIMEOUT', 'the page still answers');
    if (frames === 'TIMEOUT') return;
    const xs = frames.map(f => f[0] ?? NaN);
    assert.ok((xs.at(-1) ?? 0) < (xs[0] ?? 0) - 1000, `the view moved to the far card: ${xs[0]} to ${xs.at(-1)}`);
    assert.ok(between(xs), `the view stayed between where it started and where it went: ${xs.join(', ')}`);
  });

  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
  console.log('GLIDE STALE FRAME OK');
} finally {
  await l.close();
}
