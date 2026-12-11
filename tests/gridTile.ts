// The board's grid tile is a whole number of device pixels at every zoom, screen density and grid size, between 5/7 and
// 10/7 of the size (20 to 40 CSS pixels at the default 28), so the browser never resamples the shapes drawn on it; the
// origin is on a whole device pixel too. On a screen under 2 device pixels per CSS pixel each shape is drawn in whole pixels
// for the tile it is in (every number in its drawing is a whole number, and the cross's bars are as thick on both axes and
// cross on one centre); from 2 up, the drawings are the 26-unit ones as they always were, in the middle of the spacing.
// At the default size everything is exactly what it was before the size could be chosen, so no board changes look. A saved
// size is read back as the nearest preset. Plain Node: nothing here needs a window.
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { GRID_SHAPES, gridGlyph, gridLook } from '../src/web/canvas/gridLook.ts';
import {
  DEFAULT_GRID,
  GRID_SIZES,
  gridTile,
  nearestGridSize,
  onDevicePixel,
  SHAPE_UNITS,
  shapeInset,
  snapTile,
} from '../src/web/canvas/gridTile.ts';

const DENSITIES = [1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const SIZES = GRID_SIZES.map(s => s.px);
const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-9;
const zooms: number[] = [];
for (let z = 0.05; z <= 4; z *= 1.037) zooms.push(z);

let unrounded = 0;
for (const size of SIZES) {
  const min = (size * 5) / 7,
    max = (size * 10) / 7;
  for (const dpr of DENSITIES) {
    for (const z of zooms) {
      const t = gridTile(z, dpr, size);
      assert.ok(whole(t.dev), `${size} px, zoom ${z} at ${dpr}: ${t.dev} device pixels is a whole number`);
      assert.ok(whole(t.css * dpr), `${size} px, zoom ${z} at ${dpr}: ${t.css} CSS pixels is whole in device pixels`);
      assert.ok(
        t.css >= min - 1e-9 && t.css <= max + 1e-9,
        `${size} px, zoom ${z} at ${dpr}: ${t.css} stays between ${min} and ${max}`,
      );
      if (!whole(size * z * dpr)) unrounded += 1;
    }
  }
}
for (const dpr of DENSITIES)
  for (const x of [0, 0.4, 100.5, 300.26, -123.7, -0.5, 1234.567]) {
    assert.ok(whole(onDevicePixel(x, dpr) * dpr), `${x} at ${dpr}: the origin is on a whole device pixel`);
    assert.ok(
      Math.abs(onDevicePixel(x, dpr) - x) <= 0.5 / dpr + 1e-9,
      `${x} at ${dpr}: and moves by half a pixel at most`,
    );
  }
assert.ok(unrounded > 500, 'the zooms swept would leave the tile between device pixels without the rounding');
for (const size of SIZES) {
  assert.deepStrictEqual(gridTile(1, 1, size), { dev: size, css: size }, `${size}: a whole tile keeps its size`);
  assert.deepStrictEqual(gridTile(1, 2, size), { dev: 2 * size, css: size }, `${size}: also at 2`);
  assert.deepStrictEqual(
    gridTile(0.5, 1, size),
    { dev: size, css: size },
    `${size}: zoomed out, a small tile is doubled`,
  );
  assert.deepStrictEqual(gridTile(2, 1, size), { dev: size, css: size }, `${size}: zoomed in, a big tile is halved`);
}
assert.deepStrictEqual(snapTile(60, 1.5), { dev: 90, css: 60 }, 'any other length snaps to device pixels the same way');

// the drawing of a shape, read back from the mask a caller sets
const svgOf = (mask: string | null) => {
  const m = /^url\("data:image\/svg\+xml,(.*)"\)$/.exec(mask ?? '');
  assert.ok(m?.[1], 'a mask is a data URL of an SVG');
  return decodeURIComponent(m[1]);
};
const SHAPES = GRID_SHAPES.filter(s => s !== 'none' && s !== 'dot');
for (const size of SIZES)
  for (const dpr of [1, 1.25, 1.5, 1.75]) {
    const seen = new Set<number>();
    for (const z of zooms) {
      const { dev, css } = gridTile(z, dpr, size);
      if (seen.has(dev)) continue;
      seen.add(dev);
      const at = `${size} px at ${dpr}, tile ${dev}`;
      for (const shape of SHAPES) {
        const svg = svgOf(gridLook(shape, css, dpr, size).mask);
        assert.ok(svg.includes(`width="${dev}" height="${dev}" viewBox="0 0 ${dev} ${dev}"`), `${shape} ${at}: SVG`);
        const d = /<path d="([^"]*)"/.exec(svg)?.[1] ?? '';
        assert.ok(d.length > 0, `${shape} ${at}: something is drawn`);
        for (const n of d.match(/-?[\d.]+/g) ?? []) assert.ok(whole(Number(n)), `${shape} ${at}: ${n} is whole`);
        // nothing runs into the tile's edge, where a shape bigger than a small spacing would be cut
        for (const [, x, y, w, h] of d.matchAll(/M(-?\d+) (-?\d+)h(\d+)v(\d+)/g))
          assert.ok(
            Number(x) >= 1 && Number(y) >= 1 && Number(x) + Number(w) <= dev - 1 && Number(y) + Number(h) <= dev - 1,
            `${shape} ${at}: clear of the tile's edge`,
          );
        if (shape === 'cross') {
          const [bar1, bar2] = d
            .split('Z')
            .filter(Boolean)
            .map(r => r.match(/-?\d+/g)?.map(Number) ?? []);
          assert.ok(bar1 && bar2, 'two bars');
          const [ax, ay, aw, ah] = [bar1[0] ?? 0, bar1[1] ?? 0, bar1[2] ?? 0, bar1[3] ?? 0],
            [bx, by, bw, bh] = [bar2[0] ?? 0, bar2[1] ?? 0, bar2[2] ?? 0, bar2[3] ?? 0];
          assert.strictEqual(ah, bw, `cross ${at}: both bars as thick`);
          assert.strictEqual(aw, bh, `cross ${at}: and as long`);
          assert.ok(ah >= 1, 'a bar is at least one pixel');
          assert.strictEqual(ax + aw / 2, bx + bw / 2, `cross ${at}: crossing on one centre across`);
          assert.strictEqual(ay + ah / 2, by + bh / 2, `cross ${at}: and down`);
          assert.ok(Math.abs(ax + aw / 2 - dev / 2) <= 0.5, `cross ${at}: in the middle of the tile across`);
          assert.ok(Math.abs(ay + ah / 2 - dev / 2) <= 0.5, `cross ${at}: and down`);
        }
        if (shape === 'square' || shape === 'berry' || shape === 'cloudberry') {
          // drawn rows run from the first row to the last, and the centre of what they cover is the tile's
          const rows = [...d.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)/g)].map(m => m.slice(1).map(Number));
          const left = Math.min(...rows.map(r => r[0] ?? 0)),
            right = Math.max(...rows.map(r => (r[0] ?? 0) + (r[2] ?? 0)));
          assert.ok(Math.abs((left + right) / 2 - dev / 2) <= 0.5, `${shape} ${at}: centred across`);
          if (shape !== 'cloudberry') {
            const top = Math.min(...rows.map(r => r[1] ?? 0)),
              bottom = Math.max(...rows.map(r => (r[1] ?? 0) + (r[3] ?? 0)));
            assert.ok(Math.abs((top + bottom) / 2 - dev / 2) <= 0.5, `${shape} ${at}: and down`);
          }
        }
      }
    }
  }

// the shapes keep their drawn size whatever the spacing: at 100% on a 1x screen the cross is 7 by 1 at every size, odd
// so its bars cross on the bar's one pixel
for (const size of SIZES) {
  const bars = /M(\d+) (\d+)h(\d+)v(\d+)h-\d+ZM(\d+) (\d+)h(\d+)v(\d+)/.exec(
    svgOf(gridLook('cross', size, 1, size).mask),
  );
  assert.deepStrictEqual(
    bars?.slice(3, 5).map(Number),
    [7, 1],
    `${size}: the cross is 7 long and 1 thick at 100% and 1`,
  );
}

// from 2 up the drawings are the 26-unit ones inset into the spacing, the same at every tile size
for (const size of SIZES)
  for (const dpr of [2, 3]) {
    const min = (size * 5) / 7,
      max = (size * 10) / 7;
    for (const shape of SHAPES) {
      const first = gridLook(shape, min, dpr, size).mask;
      assert.strictEqual(
        gridLook(shape, max, dpr, size).mask,
        first,
        `${shape} ${size} at ${dpr}: one drawing per size`,
      );
      const svg = svgOf(first);
      assert.ok(svg.includes(`viewBox="0 0 ${size} ${size}"`), `${shape} ${size} at ${dpr}: drawn on the spacing`);
      const inset = shapeInset(size);
      assert.ok(svg.includes(`translate(${inset} ${inset})`), `${shape} ${size} at ${dpr}: shifted, not scaled`);
    }
  }
assert.notStrictEqual(
  gridLook('cross', 20, 2, 20).mask,
  gridLook('cross', 20, 2, 28).mask,
  'each spacing has its own drawing',
);
assert.notStrictEqual(
  gridLook('cross', DEFAULT_GRID, 1, DEFAULT_GRID).mask,
  gridLook('cross', DEFAULT_GRID, 2, DEFAULT_GRID).mask,
  'a screen under 2 has its own cross',
);
assert.strictEqual(
  gridLook('cross', DEFAULT_GRID, 1, DEFAULT_GRID).mask,
  gridLook('cross', DEFAULT_GRID, 1, DEFAULT_GRID).mask,
  'and asking twice gives the same mask',
);
assert.strictEqual(SHAPE_UNITS, 26, 'the shapes are drawn on the 26-unit square they always were');

// At the default size every tile, mask and picker glyph is the one drawn before the size could be chosen: the digest of the
// sweep below, taken from main at cd9bfc5 (#877) with gridTile(z, dpr) and gridLook(shape, css, dpr) as they were then,
// except the 1x cross, whose bar went back to 1 device pixel at 100% (#892). Left out of the sweep, the cross was the only
// difference: the other shapes give 9a31e79a… on both.
const before = '920bac6bb88459db290a5bcc28d4d86531c8e4b7bccf80df7d31c8fbafc66cf4';
const sweep: string[] = [];
for (const dpr of DENSITIES) {
  for (const z of zooms) {
    const t = gridTile(z, dpr, DEFAULT_GRID);
    sweep.push(`${t.dev} ${t.css}`);
    for (const shape of GRID_SHAPES) sweep.push(String(gridLook(shape, t.css, dpr, DEFAULT_GRID).mask));
  }
  for (const shape of GRID_SHAPES) sweep.push(gridGlyph(shape, dpr));
}
assert.strictEqual(createHash('sha256').update(sweep.join('\n')).digest('hex'), before, 'the default draws as before');
assert.strictEqual(DEFAULT_GRID, 28, 'and is 28 px');
const tiles = zooms.map(z => gridTile(z, 1, DEFAULT_GRID).css);
assert.deepStrictEqual([Math.min(...tiles), Math.max(...tiles)], [20, 40], 'its tile still runs from 20 to 40');

// a saved size reads back as the nearest preset, and anything that is not a number as the default
assert.deepStrictEqual(SIZES, [20, 24, 28, 34, 40], 'the presets');
for (const px of SIZES) assert.strictEqual(nearestGridSize(px), px, `${px} is a preset`);
for (const [v, px] of [
  [21, 20],
  [23, 24],
  [22, 20],
  [30, 28],
  [31.5, 34],
  [38, 40],
  [0, 20],
  [-5, 20],
  [1000, 40],
] as const)
  assert.strictEqual(nearestGridSize(v), px, `${v} reads as ${px}`);
for (const junk of [undefined, null, '28', 'wide', Number.NaN, Number.POSITIVE_INFINITY, {}, [28], true])
  assert.strictEqual(nearestGridSize(junk), DEFAULT_GRID, `${String(junk)} reads as the default`);

// the sizes in the stylesheet follow the default: the grid before the page first sets it, and what the preview defaults to
const css = fs.readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
const grid = /\n\.grid \{[^}]*background-size: (\d+)px/.exec(css)?.[1];
assert.strictEqual(Number(grid), DEFAULT_GRID, '.grid starts at the default');
assert.strictEqual(
  Number(/\.cur-prev\.shaped::before \{[^}]*var\(--gs, (\d+)px\)/.exec(css)?.[1]),
  DEFAULT_GRID,
  'and the cursor preview defaults to it',
);
assert.strictEqual(
  Number(/\n\.cur-prev \{[^}]*background-size: var\(--gs, (\d+)px\)/.exec(css)?.[1]),
  DEFAULT_GRID,
  'its plain dots too',
);
console.log('gridTile: ok');
