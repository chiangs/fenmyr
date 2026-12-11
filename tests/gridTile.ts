// The board's grid tile is a whole number of device pixels at every zoom and screen density, between 20 and 40 CSS pixels,
// so the browser never resamples the shapes drawn on it; the origin is on a whole device pixel too. On a screen under 2
// device pixels per CSS pixel each shape is drawn in whole pixels for the tile it is in (every number in its drawing is a
// whole number, and the cross's bars are as thick on both axes and cross on one centre); from 2 up, the drawings are the
// 26-unit ones as they always were, in the middle of the 28 px pitch. Plain Node: nothing here needs a window.
import assert from 'node:assert';
import fs from 'node:fs';
import { GRID_SHAPES, gridLook } from '../src/web/canvas/gridLook.ts';
import { GRID_PITCH, gridTile, onDevicePixel, SHAPE_INSET, SHAPE_UNITS, snapTile } from '../src/web/canvas/gridTile.ts';

const DENSITIES = [1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-9;
const zooms: number[] = [];
for (let z = 0.05; z <= 4; z *= 1.037) zooms.push(z);

let unrounded = 0;
for (const dpr of DENSITIES) {
  for (const z of zooms) {
    const t = gridTile(z, dpr);
    assert.ok(whole(t.dev), `zoom ${z} at ${dpr}: ${t.dev} device pixels is a whole number`);
    assert.ok(whole(t.css * dpr), `zoom ${z} at ${dpr}: ${t.css} CSS pixels is whole in device pixels`);
    assert.ok(t.css >= 20 - 1e-9 && t.css <= 40 + 1e-9, `zoom ${z} at ${dpr}: ${t.css} stays between 20 and 40`);
    if (!whole(GRID_PITCH * z * dpr)) unrounded += 1;
  }
  for (const x of [0, 0.4, 100.5, 300.26, -123.7, -0.5, 1234.567]) {
    assert.ok(whole(onDevicePixel(x, dpr) * dpr), `${x} at ${dpr}: the origin is on a whole device pixel`);
    assert.ok(
      Math.abs(onDevicePixel(x, dpr) - x) <= 0.5 / dpr + 1e-9,
      `${x} at ${dpr}: and moves by half a pixel at most`,
    );
  }
}
assert.ok(unrounded > 100, 'the zooms swept would leave the tile between device pixels without the rounding');
assert.deepStrictEqual(
  gridTile(1, 1),
  { dev: GRID_PITCH, css: GRID_PITCH },
  'a tile that is whole already keeps its size',
);
assert.deepStrictEqual(gridTile(1, 2), { dev: 2 * GRID_PITCH, css: GRID_PITCH }, 'also at 2');
assert.deepStrictEqual(
  gridTile(0.5, 1),
  { dev: GRID_PITCH, css: GRID_PITCH },
  'zoomed out, a tile that is too small is doubled',
);
assert.deepStrictEqual(snapTile(60, 1.5), { dev: 90, css: 60 }, 'any other length snaps to device pixels the same way');

// the drawing of a shape, read back from the mask a caller sets
const svgOf = (mask: string | null) => {
  const m = /^url\("data:image\/svg\+xml,(.*)"\)$/.exec(mask ?? '');
  assert.ok(m?.[1], 'a mask is a data URL of an SVG');
  return decodeURIComponent(m[1]);
};
const SHAPES = GRID_SHAPES.filter(s => s !== 'none' && s !== 'dot');
for (const dpr of [1, 1.25, 1.5, 1.75]) {
  const sizes = new Set<number>();
  for (const z of zooms) {
    const { dev, css } = gridTile(z, dpr);
    if (sizes.has(dev)) continue;
    sizes.add(dev);
    for (const shape of SHAPES) {
      const svg = svgOf(gridLook(shape, css, dpr).mask);
      assert.ok(
        svg.includes(`width="${dev}" height="${dev}" viewBox="0 0 ${dev} ${dev}"`),
        `${shape} at ${dpr}: ${dev} px SVG`,
      );
      const d = /<path d="([^"]*)"/.exec(svg)?.[1] ?? '';
      assert.ok(d.length > 0, `${shape} at ${dpr}, tile ${dev}: something is drawn`);
      for (const n of d.match(/-?[\d.]+/g) ?? [])
        assert.ok(whole(Number(n)), `${shape} at ${dpr}, tile ${dev}: ${n} is whole`);
      if (shape === 'cross') {
        const [bar1, bar2] = d
          .split('Z')
          .filter(Boolean)
          .map(r => r.match(/-?\d+/g)?.map(Number) ?? []);
        assert.ok(bar1 && bar2, 'two bars');
        const [ax, ay, aw, ah] = [bar1[0] ?? 0, bar1[1] ?? 0, bar1[2] ?? 0, bar1[3] ?? 0],
          [bx, by, bw, bh] = [bar2[0] ?? 0, bar2[1] ?? 0, bar2[2] ?? 0, bar2[3] ?? 0];
        assert.strictEqual(ah, bw, `cross at ${dpr}, tile ${dev}: both bars as thick`);
        assert.strictEqual(aw, bh, `cross at ${dpr}, tile ${dev}: and as long`);
        assert.ok(ah >= 1, 'a bar is at least one pixel');
        assert.strictEqual(ax + aw / 2, bx + bw / 2, `cross at ${dpr}, tile ${dev}: crossing on one centre across`);
        assert.strictEqual(ay + ah / 2, by + bh / 2, `cross at ${dpr}, tile ${dev}: and down`);
        assert.ok(
          Math.abs(ax + aw / 2 - dev / 2) <= 0.5,
          `cross at ${dpr}, tile ${dev}: in the middle of the tile across`,
        );
        assert.ok(Math.abs(ay + ah / 2 - dev / 2) <= 0.5, `cross at ${dpr}, tile ${dev}: and down`);
      }
      if (shape === 'square' || shape === 'berry') {
        // drawn rows run from the first row to the last, and the centre of what they cover is the tile's
        const rows = [...d.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)/g)].map(m => m.slice(1).map(Number));
        const left = Math.min(...rows.map(r => r[0] ?? 0)),
          right = Math.max(...rows.map(r => (r[0] ?? 0) + (r[2] ?? 0))),
          top = Math.min(...rows.map(r => r[1] ?? 0)),
          bottom = Math.max(...rows.map(r => (r[1] ?? 0) + (r[3] ?? 0)));
        assert.ok(Math.abs((left + right) / 2 - dev / 2) <= 0.5, `${shape} at ${dpr}, tile ${dev}: centred across`);
        assert.ok(Math.abs((top + bottom) / 2 - dev / 2) <= 0.5, `${shape} at ${dpr}, tile ${dev}: and down`);
      }
    }
  }
}

// from 2 up the drawings are the 26-unit ones inset into the pitch, the same at every tile size
for (const dpr of [2, 3]) {
  for (const shape of SHAPES) {
    const first = gridLook(shape, 20, dpr).mask;
    assert.strictEqual(gridLook(shape, 40, dpr).mask, first, `${shape} at ${dpr}: one drawing for every tile`);
    const svg = svgOf(first);
    assert.ok(svg.includes(`viewBox="0 0 ${GRID_PITCH} ${GRID_PITCH}"`), `${shape} at ${dpr}: drawn on the pitch`);
    assert.ok(svg.includes(`translate(${SHAPE_INSET} ${SHAPE_INSET})`), `${shape} at ${dpr}: shifted, not scaled`);
  }
}
assert.notStrictEqual(
  gridLook('cross', GRID_PITCH, 1).mask,
  gridLook('cross', GRID_PITCH, 2).mask,
  'a screen under 2 has its own cross',
);
assert.strictEqual(
  gridLook('cross', GRID_PITCH, 1).mask,
  gridLook('cross', GRID_PITCH, 1).mask,
  'and asking twice gives the same mask',
);

// the cross's bars are 1 device pixel at 1 and 100% zoom, a bar that is whole at every tile size, and the shapes keep
// their 26-unit design size: the cross is 7 pixels long on the 28 pixel tile at 1, odd to cross on the bar's one pixel
const bars = /M(\d+) (\d+)h(\d+)v(\d+)h-\d+ZM(\d+) (\d+)h(\d+)v(\d+)/.exec(
  decodeURIComponent(svgOf(gridLook('cross', GRID_PITCH, 1).mask)),
);
assert.deepStrictEqual(bars?.slice(3, 5).map(Number), [7, 1], 'the cross is 7 long and 1 thick at 100% and 1');
assert.strictEqual(SHAPE_UNITS, 26, 'the shapes are drawn on the 26-unit square they always were');

// the sizes in the stylesheet follow the pitch: the grid before the page first sets it, and what masks default to
const css = fs.readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
const grid = /\n\.grid \{[^}]*background-size: (\d+)px/.exec(css)?.[1];
assert.strictEqual(Number(grid), GRID_PITCH, '.grid starts at the pitch');
assert.strictEqual(
  Number(/\.cur-prev\.shaped::before \{[^}]*var\(--gs, (\d+)px\)/.exec(css)?.[1]),
  GRID_PITCH,
  'and the cursor preview defaults to it',
);
console.log('gridTile: ok');
