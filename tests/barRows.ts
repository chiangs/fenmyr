// Where the selection bar breaks into rows and what tucks into ···, worked out from the widths of its sets alone
// (src/web/selbar/rows.ts): one row while the bar fits the room or the most-width, otherwise the fewest rows that do,
// broken at a set's edge where the widest row comes out narrowest, up to the most rows allowed; only past that do groups
// tuck by rank, and what then has room comes back. A plain Node test: no window.
import assert from 'node:assert';
import { barHeight, MAX_ROWS, MOST, type Part, type Rows, rowsFor, SLACK } from '../src/web/selbar/rows.ts';
import { checks } from './support/checks.ts';

const GAP = 6;
const PAD = 14;
const MORE = 38;
const c = checks();

const p = (key: string, width: number, rank: number | null = null): Part => ({ key, width, rank });
// one group in each set, as wide as `widths` says
const plain = (...widths: number[]) => widths.map((w, i) => [p(`s${i}`, w)]);
type Sets = Parameters<typeof rowsFor>[0]['sets'];
const run = (sets: Sets, room: number, maxRows = MAX_ROWS, least?: number): Rows =>
  rowsFor({ sets, gap: GAP, padding: PAD, more: MORE, room, maxRows, least });
// the width a row of these sets takes: one gap between neighbours, and the bar's padding
const wide = (...widths: number[]) => PAD + widths.reduce((a, b) => a + b, 0) + GAP * (widths.length - 1);

await c.check('MOST is a round number of px, and rows are counted in one place', () => {
  assert.strictEqual(MOST % 10, 0, `MOST is a multiple of 10: ${MOST}`);
  assert.ok(MOST >= 700 && MOST <= 900, `MOST is near what the fullest bar's wider row needs: ${MOST}`);
  assert.ok(Number.isInteger(MAX_ROWS) && MAX_ROWS >= 3, `a narrow board may stack three rows or more: ${MAX_ROWS}`);
  assert.strictEqual(barHeight(1), 50, 'one row is 50 px');
  assert.strictEqual(barHeight(2), 94, 'two rows are 6 + 38 + 6 + 38 + 6 px');
  assert.strictEqual(barHeight(3), 138, 'three rows add 44 px each');
});

await c.check('a bar that fits the room and the most-width is one row', () => {
  const sets = plain(100, 120, 90);
  assert.deepStrictEqual(run(sets, 2000), { rows: [[0, 1, 2]], tucked: [], hideName: false });
  const exact = wide(100, 120, 90);
  assert.deepStrictEqual(run(sets, exact).rows, [[0, 1, 2]], 'a room as wide as the bar is enough');
  assert.strictEqual(run(sets, exact - 1).rows.length, 2, 'a pixel short and it takes a second row');
});

await c.check('the most-width limits a wide room: past it the bar breaks, the room alone does not say', () => {
  const sets = plain(300, 200, 250, 150);
  assert.ok(wide(300, 200, 250, 150) > MOST, 'this bar is wider than the most-width');
  assert.strictEqual(run(sets, 5000).rows.length, 2, 'it is two rows in a window with room for one');
  assert.deepStrictEqual(run(plain(300, 200, 100), 5000).rows, [[0, 1, 2]], 'and one row when it fits MOST');
});

await c.check('the break is at the set edge that leaves the wider row narrowest', () => {
  assert.deepStrictEqual(run(plain(300, 200, 250, 150), 2000).rows, [
    [0, 1],
    [2, 3],
  ]);
  // a long first set is a row to itself, the rest follow
  assert.deepStrictEqual(run(plain(600, 100, 100, 100, 100), 2000).rows, [[0], [1, 2, 3, 4]]);
  // the other way about
  assert.deepStrictEqual(run(plain(100, 100, 100, 100, 600), 2000).rows, [[0, 1, 2, 3], [4]]);
});

await c.check('on a tie the earlier break wins', () => {
  assert.deepStrictEqual(run(plain(200, 200, 200, 200, 200), 2000).rows, [
    [0, 1],
    [2, 3, 4],
  ]);
});

await c.check('a break is never inside a set, whatever it holds', () => {
  const sets: Sets = [[p('a', 400), p('b', 400)], [p('c', 100)]];
  assert.deepStrictEqual(run(sets, 2000).rows, [[0], [1]], 'two groups of one set stay together');
  const widths = [90, 320, 140, 260, 60, 410, 180];
  for (let room = 300; room <= 1400; room += 35) {
    for (let n = 1; n <= widths.length; n++) {
      const many: Sets = widths.slice(0, n).map((w, i) => [p(`x${i}`, w / 2), p(`y${i}`, w / 2)]);
      const { rows } = run(many, room, 4);
      assert.deepStrictEqual(
        rows.flat(),
        [...many.keys()],
        `every set is in a row, in order (${n} sets, room ${room})`,
      );
      assert.ok(rows.length <= 4 && rows.every(r => r.length > 0), `no more than 4 rows, none empty (room ${room})`);
    }
  }
});

await c.check('a bar the room fits only in more rows takes them, the fewest that do', () => {
  const six = plain(150, 150, 150, 150, 150, 150);
  assert.deepStrictEqual(run(six, 400).rows, [
    [0, 1],
    [2, 3],
    [4, 5],
  ]);
  assert.strictEqual(run(six, wide(150, 150, 150)).rows.length, 2, 'room for 3 of them in a row is two rows');
  assert.strictEqual(run(six, wide(150, 150)).rows.length, 3, 'room for 2 is three');
  // two rows fit 700 as well as three do, so two
  assert.strictEqual(run(plain(200, 200, 200, 200), 700).rows.length, 2);
});

await c.check('a fuller bar takes another row at the same most-width, and its rows stay as wide', () => {
  const full: Sets = plain(MOST - PAD, MOST - PAD);
  assert.deepStrictEqual(run(full, 5000).rows, [[0], [1]], 'a bar whose two rows are MOST wide is two rows');
  const more = [...full, [p('extra', 120)]];
  assert.deepStrictEqual(run(more, 5000).rows, [[0], [1], [2]], 'one more set is a third row, not a wider one');
  assert.deepStrictEqual(
    run(more, 5000, 2).rows,
    [[0], [1, 2]],
    'with two rows allowed the third set joins the second',
  );
});

await c.check('the most rows allowed is a number passed in: 1 on a phone, 4 where four are allowed', () => {
  const four = plain(MOST - PAD, MOST - PAD, MOST - PAD, MOST - PAD);
  assert.deepStrictEqual(run(four, MOST, 4).rows, [[0], [1], [2], [3]]);
  assert.ok(run(four, MOST, MAX_ROWS).rows.length <= MAX_ROWS, 'and never more than the number allowed');
  const phone = run(plain(300, 300, 300), 1000, 1);
  assert.deepStrictEqual(
    phone.rows,
    [[0, 1, 2]],
    'a phone is one row whatever the most-width says, when the room fits',
  );
  assert.strictEqual(run(plain(100, 100), 200, 1).rows.length, 1, 'and one row when nothing fits');
});

await c.check('nothing tucks while the most rows fit the room', () => {
  const sets: Sets = [[p('name', 60)], [p('a', 300, 3)], [p('b', 300, 2)], [p('c', 300, 1)], [p('end', 100)]];
  const out = run(sets, 420);
  assert.deepStrictEqual(out.tucked, [], 'a bar of five sets fits three rows of 420');
  assert.strictEqual(out.rows.length, 3);
  // one set wider than the room can't be helped by rows
  const wideOne = run([[p('name', 60)], [p('a', 500, 3)], [p('end', 100)]], 400);
  assert.deepStrictEqual(wideOne.tucked, ['a'], 'so it tucks');
});

await c.check('past the most rows, groups tuck by rank, the highest first and the leftmost first among equals', () => {
  const sets: Sets = [[p('name', 60)], [p('A', 400, 2), p('B', 100, 5), p('C', 100, 5)], [p('end', 100)]];
  // one row, 14 + 60 + 400 + 100 + 100 + 100 + 4 gaps, then ··· once any tucks
  const out = run(sets, 224, 1);
  assert.deepStrictEqual(out.tucked, ['B', 'C', 'A'], 'rank 5 goes first, B before C, then rank 2');
  assert.strictEqual(out.hideName, false, 'and the name stays');
});

await c.check('a group with no rank never tucks', () => {
  const out = run([[p('Pieces', 300)], [p('X', 100, 1)]], 200, 1);
  assert.deepStrictEqual(out.tucked, ['X'], 'only the group with a rank goes');
  assert.strictEqual(out.hideName, false, 'with no name on this bar there is none to hide');
});

await c.check('after each tuck the rows are worked out again from the fewest', () => {
  // three rows don't fit 500 with a 900 px group, but with it gone one row does
  const out = run([[p('W', 900, 3)], [p('x', 100)]], 500);
  assert.deepStrictEqual(out, { rows: [[0, 1]], tucked: ['W'], hideName: false });
  // two rows come to 580 at best and three to 540: at 560 the whole bar is three rows, at 520 the big one tucks
  // and two rows of 500 do
  const sets: Sets = [[p('name', 60)], [p('big', 500, 4)], [p('mid', 420, 2)], [p('end', 100)]];
  assert.strictEqual(run(sets, 560).rows.length, 3, 'with room for 540 the whole bar is three rows');
  const rest = run(sets, 520);
  assert.deepStrictEqual(rest.tucked, ['big'], 'one tuck is enough, and then the rest take the fewest rows');
  assert.deepStrictEqual(rest.rows, [[0, 1, 2], [3]], 'two rows, the set that tucked empty among the first');
});

await c.check(
  'what has room comes back, the last to go first, so a wide control does not take a small one with it',
  () => {
    // the small Tilt (rank 5) goes first, the wide B I U S (rank 1) last; with B I U S gone there is room for Tilt
    const sets: Sets = [[p('name', 60)], [p('Tilt', 40, 5), p('BIUS', 300, 1)], [p('end', 100)]];
    const out = run(sets, 400, 1);
    assert.deepStrictEqual(out.tucked, ['BIUS'], 'only the wide one stays in ···');
  },
);

await c.check('of two groups of one rank, the small one comes back though the wide one cannot', () => {
  const sets: Sets = [[p('name', 60)], [p('small', 40, 3), p('wide', 300, 3)], [p('end', 100)]];
  const out = run(sets, 400, 1);
  assert.deepStrictEqual(out.tucked, ['wide']);
  assert.strictEqual(out.hideName, false);
});

await c.check('the bring-back goes by the order they tucked, and stops at what no longer fits', () => {
  // three go; the last to tuck comes back first, then the one before, and the first stays out
  const sets: Sets = [[p('name', 60)], [p('a', 200, 5), p('b', 100, 4), p('c', 60, 3)], [p('end', 100)]];
  const full = run(sets, 100000, 1);
  assert.deepStrictEqual(full.tucked, [], 'with all the room nothing tucks');
  // 14 + 60 + 200 + 100 + 60 + 100 + 4 gaps = 538; room 400 asks for more than one to go
  const out = run(sets, 400, 1);
  assert.deepStrictEqual(out.tucked, ['a'], 'a is the widest and goes, b and c, tucked after it, return');
  const tight = run(sets, 330, 1);
  assert.deepStrictEqual(tight.tucked, ['a', 'b'], 'with less room b stays out as well; c returns');
});

await c.check('the bring-back goes the last to tuck first: of two that would each fit, the later one returns', () => {
  // a and b (100 px each) and c (300 px) tuck in that order. Room is left for one of a and b but not both, and the
  // last to tuck that can return is b, so a stays out with c
  const sets: Sets = [[p('name', 60)], [p('a', 100, 5), p('b', 100, 4), p('c', 300, 3)], [p('end', 100)]];
  assert.deepStrictEqual(run(sets, 400, 1).tucked, ['a', 'c']);
});

await c.check('a bar the most rows fit the room, though not the most-width, uses them without tucking', () => {
  const out = run([[p('big', 900, 1)], [p('x', 100, 1)]], 2000);
  assert.deepStrictEqual(out, { rows: [[0], [1]], tucked: [], hideName: false });
});

await c.check('the gaps inside a set count', () => {
  const sets: Sets = [[p('a', 300, 1), p('b', 300, 1)]];
  assert.deepStrictEqual(run(sets, 620, 1).tucked, [], '14 + 300 + 6 + 300 is 620');
  assert.deepStrictEqual(run(sets, 619, 1).tucked, ['a'], 'a pixel less and the first goes');
  assert.deepStrictEqual(run([[p('a', 300)], [], [p('b', 300)]], 620, 1).rows, [[0, 1, 2]], 'an empty set adds no gap');
});

await c.check('··· takes room only once something tucks into it', () => {
  const sets: Sets = [[p('name', 60)], [p('a', 100, 2)], [p('end', 100)]];
  const exact = wide(60, 100, 100);
  assert.deepStrictEqual(run(sets, exact, 1).tucked, [], 'a bar that fits exactly tucks nothing, ··· not counted');
  // tucked, ··· comes in: a group narrower than ··· makes the bar wider, so the next goes too
  const narrow: Sets = [[p('name', 60)], [p('T', 20, 5), p('U', 100, 4)], [p('end', 100)]];
  const full = wide(60, 20, 100, 100);
  const out = run(narrow, full - 20, 1);
  assert.deepStrictEqual(out.tucked, ['U'], 'T alone would leave ··· in the bar, wider than T was');
});

await c.check('the name hides last, when nothing is left to tuck and the bar still does not fit', () => {
  const sets: Sets = [[p('name', 80)], [p('a', 100, 2)], [p('end', 100)]];
  const shown = run(sets, 300, 1);
  assert.deepStrictEqual([shown.tucked, shown.hideName], [['a'], false], 'with the room for the name it stays');
  const hidden = run(sets, 200, 1);
  assert.deepStrictEqual([hidden.tucked, hidden.hideName], [['a'], true], 'without it the name goes, a stays in ···');
  assert.deepStrictEqual(hidden.rows, [[0, 1, 2]]);
});

await c.check('a set with nothing in it takes no row of its own', () => {
  const first = run([[], ...plain(MOST - 200, 300, 100)], 5000, 2);
  assert.deepStrictEqual(
    first.rows,
    [
      [0, 1],
      [2, 3],
    ],
    'an empty first set goes with the first row',
  );
  // the name is a set of its own, empty once it hides
  const hidden = run([[p('name', 400)], ...plain(150, 150)], 330, 1);
  assert.strictEqual(hidden.hideName, true);
  assert.deepStrictEqual(hidden.rows, [[0, 1, 2]]);
});

await c.check('a control that grows without a redraw leaves SLACK px of the room free', () => {
  const fits = wide(200, 100);
  for (const grows of ['size', 'textSize']) {
    const set = [[p('a', 200), p(grows, 100, 3)]];
    assert.deepStrictEqual(
      run([[p('a', 200), p('other', 100, 3)]], fits).tucked,
      [],
      'any other control fits as it is',
    );
    assert.deepStrictEqual(
      run(set, fits + SLACK - 1).tucked,
      [grows],
      `${grows} tucks when SLACK px more than it takes aren't free`,
    );
    assert.deepStrictEqual(run(set, fits + SLACK).tucked, [], `and stays when they are`);
  }
  assert.ok(SLACK > 0 && SLACK < 30, `SLACK is a few px: ${SLACK}`);
});

await c.check('a growing control tucked into ··· leaves no room free, which only one on the bar needs', () => {
  const set = [[p('a', 200), p('size', 100, 3), p('b', 100, 1)]];
  const without = wide(200, 100) + GAP + MORE;
  assert.deepStrictEqual(run(set, without, 1).tucked, ['size'], 'a bar with size in ··· fits the room it takes');
  assert.deepStrictEqual(run(set, without - 1, 1).tucked, ['size', 'b'], 'and a pixel short tucks the next');
});

await c.check('the least rows asked for are the fewest it takes, though fewer would fit', () => {
  const sets = plain(100, 120, 90, 80);
  assert.deepStrictEqual(run(sets, 2000).rows, [[0, 1, 2, 3]], 'a bar that fits is one row when none is asked');
  assert.deepStrictEqual(run(sets, 2000, MAX_ROWS, 1).rows, [[0, 1, 2, 3]], 'and when one is');
  const two = run(sets, 2000, MAX_ROWS, 2);
  assert.strictEqual(two.rows.length, 2, 'two asked for is two rows in a room for one');
  assert.deepStrictEqual(two.rows.flat(), [0, 1, 2, 3], 'every set is in a row, in order');
  assert.strictEqual(run(sets, 2000, MAX_ROWS, 3).rows.length, 3, 'three asked for is three');
  assert.deepStrictEqual([two.tucked, two.hideName], [[], false], 'and nothing tucks for it');
});

await c.check('the least rows are never more than the most allowed, nor than the sets there are to divide', () => {
  const sets = plain(100, 120, 90);
  assert.strictEqual(run(sets, 2000, 1, 3).rows.length, 1, 'a phone stays one row whatever is asked');
  assert.strictEqual(run(sets, 2000, 2, 3).rows.length, 2, 'two rows allowed is two');
  assert.strictEqual(run(sets, 2000, MAX_ROWS, 9).rows.length, 3, 'a row takes a set, so three sets are three rows');
  assert.strictEqual(run(plain(100), 2000, MAX_ROWS, 2).rows.length, 1, 'and one set is one row');
  assert.strictEqual(run(sets, 2000, MAX_ROWS, 0).rows.length, 1, 'less than one is one');
});

await c.check('the room that needs more rows than the least asked takes them', () => {
  const six = plain(150, 150, 150, 150, 150, 150);
  assert.strictEqual(run(six, 400, MAX_ROWS, 1).rows.length, 3, 'three rows fit it, whatever the least is');
  assert.strictEqual(run(six, 400, MAX_ROWS, 2).rows.length, 3);
  assert.strictEqual(run(six, 400, MAX_ROWS, 3).rows.length, 3);
});

await c.check('tucking works from the least rows too', () => {
  const sets: Sets = [[p('name', 60)], [p('a', 500, 3)], [p('end', 100)]];
  const out = run(sets, 400, MAX_ROWS, 2);
  assert.deepStrictEqual(out.tucked, ['a'], 'a set wider than the room tucks as it does with none asked');
  assert.strictEqual(out.rows.length, 2, 'into the two rows asked for');
});

c.done();
console.log('BAR ROWS OK');
