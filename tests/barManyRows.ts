// The selection bar divides into as many rows as its room needs, up to MAX_ROWS, and tucks into ··· only when the most
// rows still don't fit. It walks every selection at 1,920 × 1,000, 1,440 × 900 (none tucks), 1,280 × 800, 1,100 × 800
// (a bar with no room for two rows takes three) and 900 × 800 (some tuck), and on a phone, and at each says the page has
// the rows, the tucks and the name that src/web/selbar/rows.ts gives for the widths the page measured and the room it
// had. Then a three-row bar: its height, the name on the row nearest its card, a dropdown from the middle row clear of
// the card, every control at --sb-h. MOST is measured from the fullest bar. tests/barRowsRefit.ts has the bar laid out
// again as the page changes under it.
import assert from 'node:assert';
import { barHeight, MAX_ROWS, MOST } from '../src/web/selbar/rows.ts';
import { barRowsPage, keysOf, type Layout, ORDER_AT, SELECTIONS, shape } from './support/barRowsKit.ts';
import { board } from './support/barSelections.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

const c = checks();
const l = await launch({ boards: [board], open: 'every' });
const { page, frames, resize, select, view, layoutOf, isTheRule, measured } = barRowsPage(l);

try {
  // Each bar at 1,920 × 1,000 is what the rule gives for the widths the page measured: one row when it fits MOST,
  // otherwise the rows with the narrowest widest, broken at the edge of a set, and nothing tucked
  await resize(1920, 1000);
  await view(0, 0);
  for (const [what, ids] of SELECTIONS)
    await c.check(`1,920 x 1,000: ${what}`, async () => {
      await select(ids);
      const got = await layoutOf(what);
      assert.deepStrictEqual(got.tucked, [], 'nothing tucks');
      assert.ok(got.rows.length <= MAX_ROWS, `at most ${MAX_ROWS} rows, not ${got.rows.length}`);
      assert.ok(got.bar.w <= MOST + 0.5, `the bar is ${got.bar.w} px wide, MOST is ${MOST}`);
      const keys = keysOf(got).map(k => ORDER_AT.get(k) ?? -1);
      assert.ok(!keys.includes(-1), `every group is in the table: ${keysOf(got)}`);
      assert.deepStrictEqual(
        keys,
        [...keys].sort((a, b) => a - b),
        `the page's order is the table's: ${keysOf(got)}`,
      );
      await isTheRule(what, got, got.room, MAX_ROWS);
      if (got.rows.length > 1) {
        const m = await measured(),
          widths = m.sets.map(set => set.reduce((a, p) => a + p.width, 0) + got.gap * (set.length - 1)),
          one = got.padding + widths.reduce((a, b) => a + b, 0) + got.gap * (widths.length - 1);
        assert.ok(one > MOST, `a bar of ${got.rows.length} rows is wider than MOST in one row: ${one}`);
      }
    });

  await c.check('the fullest bar sets MOST: its wider row is at most MOST and over MOST less 10', async () => {
    const wider: number[] = [];
    for (const [, ids] of SELECTIONS) {
      await select(ids);
      const got = await layoutOf('a bar');
      if (got.rows.length === 2) wider.push(got.bar.w);
    }
    const fullest = Math.max(...wider);
    assert.ok(fullest <= MOST && fullest > MOST - 10, `the widest two-row bar is ${fullest} px, MOST is ${MOST}`);
  });

  await c.check('the name has the row nearest the card: low above it, high below it', async () => {
    let above = 0,
      below = 0;
    for (const id of ['note', 'title', 'shape', 'vnote']) {
      for (const y of [-600, 900]) {
        await view(0, y);
        await select([id]);
        const got = await layoutOf(id);
        const [first, second] = got.rows;
        if (!first || !second || got.stuck) continue;
        const name = got.rows.find(r => r.sets.includes('name')),
          rest = got.rows.find(r => r !== name);
        assert.ok(name && rest, 'the name is in a row of its own kind');
        if (got.side === 'above') {
          above++;
          assert.ok(name.top > rest.top, `above its card the name's row is the lower one: ${name.top}, ${rest.top}`);
        } else {
          below++;
          assert.ok(name.top < rest.top, `below its card the name's row is the upper one: ${name.top}, ${rest.top}`);
        }
      }
    }
    assert.ok(above > 0 && below > 0, `saw the bar above ${above} and below ${below} times`);
    await view(0, 0);
  });

  // 1,440 x 900: no bar tucks, however many rows it takes
  await resize(1440, 900);
  await view(0, 0);
  await c.check('1,440 x 900: no bar tucks anything into ···', async () => {
    const tucking: string[] = [];
    for (const [what, ids] of SELECTIONS) {
      await select(ids);
      const got = await layoutOf(what);
      if (got.tucked.length) tucking.push(`${what}: ${got.tucked}`);
    }
    assert.deepStrictEqual(tucking, []);
  });

  // 1,280 x 800 and 1,100 x 800: a bar with no room for two rows takes a third instead of tucking
  const tried = new Map<string, Layout>(),
    tucking = new Map<number, string[]>();
  for (const [width, height] of [
    [1280, 800],
    [1100, 800],
    [900, 800],
  ] as const) {
    await resize(width, height);
    await view(0, 0);
    await c.check(
      `${width} x ${height}: the rows the room gives, and tucking only when the most rows don't fit`,
      async () => {
        const wide: string[] = [];
        for (const [what, ids] of SELECTIONS) {
          await select(ids);
          const got = await layoutOf(what);
          tried.set(`${width} ${what}`, got);
          const picker = await page.evaluate(() => !document.getElementById('piecePick')?.hidden);
          if (!picker) await isTheRule(what, got, got.room, MAX_ROWS);
          assert.ok(got.rows.length <= MAX_ROWS, `${what} takes ${got.rows.length} rows`);
          if (got.tucked.length) wide.push(`${what} (${got.rows.length} rows)`);
          // every row is wholly in the window, and a bar of rows is as tall as its rows
          assert.ok(got.bar.w <= got.room + 0.5, `${what} is ${got.bar.w} px wide in ${got.room} px of room`);
          assert.ok(
            Math.abs(got.bar.h - barHeight(got.rows.length)) < 1,
            `${what} is ${got.bar.h} px tall for ${got.rows.length} rows`,
          );
        }
        tucking.set(width, wide);
      },
    );
  }
  await c.check('three notes take a third row at 1,280 x 800 where two rows are wider than the room', () => {
    const three = tried.get('1280 three notes');
    assert.ok(three, 'measured');
    assert.deepStrictEqual(
      [three.rows.length, three.tucked],
      [3, []],
      `three rows, nothing tucked: ${JSON.stringify(shape(three))}`,
    );
  });
  await c.check('less room never gives a better bar: more tucks, or more rows', () => {
    for (const [wide, narrow] of [
      [1280, 1100],
      [1100, 900],
    ] as const)
      for (const [what] of SELECTIONS) {
        const a = tried.get(`${wide} ${what}`),
          b = tried.get(`${narrow} ${what}`);
        if (!a || !b) continue;
        assert.ok(
          b.rows.length >= a.rows.length || b.tucked.length >= a.tucked.length,
          `${what}: ${narrow} px is no tighter than ${wide}`,
        );
        for (const k of a.tucked)
          assert.ok(b.tucked.includes(k), `${what}: ${k} tucked at ${wide} but not at ${narrow}`);
      }
  });
  await c.check('at 900 x 800 some bars tuck, and none does at 1,100 x 800 where a third row is room enough', () => {
    assert.deepStrictEqual(tucking.get(1100), [], 'at 1,100 x 800 nothing tucks');
    assert.ok((tucking.get(900) ?? []).length > 0, 'at 900 x 800 something tucks, or this checks nothing of it');
  });

  // A bar of three rows, in a window where two don't fit
  await resize(1100, 800);
  await c.check(
    'a three-row bar is 138 px tall, every control --sb-h, with the name on the row beside its card',
    async () => {
      for (const [y, side] of [
        [500, 'above'],
        [100, 'below'],
      ] as const) {
        await view(0, y);
        await select(['note']);
        const got = await layoutOf('note');
        assert.strictEqual(got.rows.length, 3, `the note's bar takes three rows: ${JSON.stringify(shape(got))}`);
        assert.deepStrictEqual(got.tucked, [], 'and tucks nothing');
        assert.strictEqual(got.bar.h, barHeight(3), 'it is 138 px tall');
        assert.strictEqual(got.side, side, `it is ${side} the note`);
        assert.ok(
          got.controls.length > 8 && got.controls.every(h => Math.abs(h - got.want) < 0.5),
          `every control is ${got.want} px`,
        );
        const name = got.rows.find(r => r.sets.includes('name')),
          tops = got.rows.map(r => r.top).sort((a, b) => a - b);
        assert.ok(name, 'the name is on a row');
        assert.strictEqual(
          name.top,
          side === 'above' ? tops[2] : tops[0],
          `the name is on the row nearest the note, ${side} it`,
        );
        assert.deepStrictEqual(
          [...got.rows.map(r => r.top)].sort((a, b) => a - b).map((t, i, all) => (i ? t - (all[i - 1] ?? 0) : 0)),
          [0, 44, 44],
          'and the rows are 44 px apart',
        );
      }
    },
  );
  await c.check('a dropdown from the middle row opens away from the note, clear of it', async () => {
    await view(0, 500);
    await select(['note']);
    const got = await layoutOf('note');
    assert.strictEqual(got.side, 'above', 'the bar is above the note');
    const middle = [...got.rows].sort((a, b) => a.top - b.top)[1];
    assert.ok(middle?.keys.length, 'there is a middle row');
    const trigger = await page.evaluate(keys => {
      const open = [...document.querySelectorAll<HTMLElement>('#selbar > .sb-row > .sb-set > .sb-g')].find(
        g => keys.includes(g.dataset.bar ?? '') && g.querySelector(':scope > .sb-popw > [data-pop]'),
      );
      return open?.querySelector<HTMLElement>(':scope > .sb-popw > [data-pop]')?.dataset.pop ?? '';
    }, middle?.keys ?? []);
    assert.ok(trigger, `the middle row has a dropdown: ${middle?.keys}`);
    await page.click(`#selbar [data-pop="${trigger}"]`);
    await frames();
    const r = await page.evaluate(id => {
      const pop = document.querySelector(`#selbar [data-popw="${id}"].open > .sb-pop`)?.getBoundingClientRect(),
        card = document.querySelector('#cards .card.sel')?.getBoundingClientRect();
      return { bottom: pop?.bottom ?? NaN, top: pop?.top ?? NaN, cardTop: card?.top ?? NaN };
    }, trigger);
    assert.ok(
      r.top >= 0 && r.bottom <= r.cardTop,
      `${trigger} stays above the note and on screen: ${JSON.stringify(r)}`,
    );
    await page.keyboard.press('Escape');
  });

  // On a phone the bar is one row in the strip, and brings back what the strip has room for
  await resize(390, 844);
  await c.check('on a phone every bar is one row, and nothing tucked would fit the room left', async () => {
    for (const [what, ids] of SELECTIONS) {
      await select(ids);
      const got = await layoutOf(what);
      assert.strictEqual(got.rows.length, 1, `${what} is one row`);
      // the room is the strip beside Myra's pill: from the stage's edge to the pill, 16 px in from both
      const room = await page.evaluate(() => {
        const s = document.getElementById('stage')?.getBoundingClientRect(),
          m = document.getElementById('mPill')?.getBoundingClientRect();
        return s ? Math.max(260, (m && m.left > s.left ? m.left - 16 : s.right - 16) - (s.left + 16)) : 0;
      });
      await isTheRule(`${what} on a phone`, got, room, 1);
    }
  });

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
} finally {
  await l.close();
}

c.done();
console.log('BAR MANY ROWS OK');
