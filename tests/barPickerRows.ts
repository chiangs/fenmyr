// The selection bar beside a tall piece on a screen with the Pieces picker docked beside the screen. The picker narrows
// the bar's room on the rows beside it, so the bar is read for the rows it takes and takes them: a bar of one row above the
// piece reaches the picker and needs two; two rows don't fit above, so they are read below, where the room is wide and needs
// one, and the bar must still take two there, not one that goes back above, into the picker's room, or flips as the pointer
// comes onto it. The piece is opened at, and nudged through, the 44 px between a bar of one row fitting above it and a bar
// of two, at three heights on its screen and two window sizes.
import assert from 'node:assert';
import { barHeight } from '../src/web/selbar/rows.ts';
import { barRowsPage, boxesOf, meets, shape } from './support/barRowsKit.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, rect } from './support/settled.ts';

const c = checks();
const screens = [80, 100, 140].map((y, i) => ({
  frame: { id: `s${i}`, type: 'frame', x: i * 500, y: 0, w: 390, h: 844, r: 0, color: 'white', name: 'Screen' },
  piece: { id: `hero${i}`, type: 'box', x: i * 500 + 20, y, w: 350, h: 600, r: 0, color: 'white', onFrame: `s${i}` },
}));
const tall = await launch({
  // a grid of 20 px, so an arrow key moves a piece by 16 px at this zoom
  settings: { gridSize: 20 },
  boards: [
    {
      id: 'tall',
      name: 'Tall',
      cards: screens.flatMap(s => [s.frame, s.piece]),
      links: [],
      tray: [],
    },
  ],
  open: 'tall',
});
try {
  const kit = barRowsPage(tall),
    pg = kit.page;
  // the piece's top at this many px down the window, with the screen's top above it as the piece stands on its screen
  const open = async (W: number, n: number, top: number) => {
    const s = screens[n];
    assert.ok(s, 'the board has this screen');
    await pg.evaluate(() => {
      document.querySelector<HTMLElement>('#piecePick:not([hidden]) [data-pk-close]')?.click();
    });
    await kit.select([]);
    await pg.evaluate(
      ([x, y]) => {
        Object.assign(window.__fenmyr.view, { x, y, z: 0.8 });
        window.__fenmyr.applyView();
      },
      [W * 0.47 - 0.8 * s.frame.x, top - 0.8 * s.piece.y],
    );
    await pg.waitForFunction(() => !document.getElementById('stage')?.classList.contains('moving'));
    await kit.select([s.piece.id]);
    await pg.click('#selbar [data-pieces]');
    await pg.waitForFunction(() => document.getElementById('piecePick')?.dataset.dock);
    // a bar the pointer is on holds its place, so the pointer leaves it for the bar to go where the room puts it
    await pg.mouse.move(5, 600);
    await quiet(pg, { motion: false });
    return s.piece.id;
  };
  // where the bar stands, whatever it did to get there: clear of the picker and the piece, as tall as its rows, still
  const stands = async (id: string, what: string) => {
    const got = await kit.layoutOf(what);
    const at = await boxesOf(pg, id);
    assert.ok(at?.picker, `the picker is open beside the screen, ${what}`);
    const shown = `${what}: ${JSON.stringify([got.rows.length, got.side, got.tucked, at.bar])}`;
    assert.ok(!meets(at.bar, at.picker), `the bar is clear of the picker, ${shown}`);
    assert.ok(!meets(at.bar, at.piece), `and of the piece, ${shown}`);
    assert.strictEqual(got.bar.h, barHeight(got.rows.length), `and as tall as its rows, ${shown}`);
    await kit.settles(what);
  };
  const configs: [number, number, number][] = [
    [1280, 1000, 0],
    [1280, 1000, 1],
    [1280, 1000, 2],
    [1440, 900, 0],
  ];
  for (const [W, H, n] of configs) {
    await kit.resize(W, H);
    await c.check(
      `the bar beside a tall piece clears the picker at ${W} x ${H} with the piece ${screens[n]?.piece.y} px down its screen`,
      async () => {
        // the 44 px between a bar of one row fitting above the piece and a bar of two
        for (let top = 170; top <= 236; top += 6) await stands(await open(W, n, top), `the piece at ${top} px`);
      },
    );
  }
  await c.check(
    'the rows are the ones the frame was read for: two, below the piece, where one above reaches the picker',
    async () => {
      await kit.resize(1280, 1000);
      const id = await open(1280, 0, 200);
      const got = await kit.layoutOf('the piece at 200 px');
      assert.deepStrictEqual(
        [got.rows.length, got.side, got.tucked.length],
        [2, 'below', 0],
        `two rows below the piece, nothing tucked: ${JSON.stringify([got.rows.length, got.side, got.tucked, got.bar])}`,
      );
      const at = await boxesOf(pg, id);
      assert.ok(at?.picker && at.bar.t >= at.piece.b, 'the bar is under the piece');
    },
  );
  await c.check('and the pointer crossing the bar to Delete leaves its rows and its place as they are', async () => {
    const id = await open(1280, 0, 200);
    const start = await boxesOf(pg, id);
    assert.ok(start, 'the bar is up');
    const del = await rect(pg, '#selbar [data-sb="del"]');
    const y = (start.bar.t + start.bar.b) / 2,
      same = new Set<string>();
    await pg.mouse.move(start.bar.l - 30, y);
    for (let i = 0; i <= 14; i++) {
      await pg.mouse.move(start.bar.l - 30 + ((del.x + del.width / 2 - start.bar.l + 30) * i) / 14, y);
      await kit.frames(2);
      const got = await kit.layoutOf('the bar under the pointer');
      same.add(JSON.stringify([shape(got), got.bar]));
    }
    assert.strictEqual(
      same.size,
      1,
      `the bar is one layout, in one place, the pointer on it or not: ${[...same].join('  ')}`,
    );
    await pg.mouse.move(5, 600);
  });
  // The piece moves without the bar being drawn again, so the room it was laid out for can be the same one at another height
  await c.check(
    'a piece nudged down past the rows and back leaves the bar in the rows its place was read for',
    async () => {
      await kit.resize(1280, 1000);
      const id = await open(1280, 0, 170);
      const rows: number[] = [];
      for (const key of [
        'ArrowDown',
        'ArrowDown',
        'ArrowDown',
        'ArrowDown',
        'ArrowUp',
        'ArrowUp',
        'ArrowUp',
        'ArrowUp',
      ]) {
        await pg.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
        await pg.keyboard.press(key);
        await quiet(pg, { motion: false });
        await stands(id, `the piece after ${key}`);
        rows.push((await kit.layoutOf('the bar')).rows.length);
      }
      assert.ok(new Set(rows).size > 1, `the nudges cross where the rows change: ${rows}`);
    },
  );
  assert.deepStrictEqual(tall.errors, [], 'no errors on the page');
} finally {
  await tall.close();
}

c.done();
console.log('BAR PICKER ROWS OK');
