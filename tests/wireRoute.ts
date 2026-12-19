// The route of an angled wire, on boxes with no page: where it leaves and enters, one shared bar for children in a row,
// the turn, a pinned end, and an L where two pins face different ways. Also where an arrowhead comes from and where the
// words sit, for a turn that puts a corner on an end.
import assert from 'node:assert';
import { readWires } from '../src/shared/readWires.ts';
import {
  angledRoute,
  awayFrom,
  freeLeg,
  type Leg,
  legsOf,
  longestLeg,
  newTaken,
  takeLeg,
  turnFor,
} from '../src/web/canvas/wireRoute.ts';
import { checks } from './support/checks.ts';

const box = (x: number, y: number, w = 200, h = 100) => ({ x, y, w, h });
const parent = box(300, 0);
const left = box(0, 300),
  below = box(300, 300),
  right = box(600, 300);
const kids = [left, below, right];
// no segment of a route runs on a slant
const square = (pts: { x: number; y: number }[]) =>
  pts.every((p, i) => {
    const q = pts[i + 1];
    return !q || p.x === q.x || p.y === q.y;
  });

// a point of a route, which has to be there
const at = (pts: { x: number; y: number }[], i: number) => {
  const p = pts[i];
  assert(p, `the route has a point ${i}`);
  return p;
};

const c = checks();

await c.check('a child below leaves the bottom middle and enters the top middle, at 6 px off', () => {
  const { pts, axis } = angledRoute(parent, below, undefined, undefined, 0.5);
  assert.strictEqual(axis, 'v');
  assert.strictEqual(pts.length, 4);
  assert.deepStrictEqual(at(pts, 0), { x: 400, y: 106 }, 'out of the bottom middle');
  assert.deepStrictEqual(at(pts, 3), { x: 400, y: 294 }, 'into the top middle');
  assert(square(pts), 'every segment is horizontal or vertical');
});

await c.check('a child above enters from the other side', () => {
  const { pts } = angledRoute(below, parent, undefined, undefined, 0.5);
  assert.deepStrictEqual(at(pts, 0), { x: 400, y: 294 }, 'out of the top of the lower card');
  assert.deepStrictEqual(at(pts, 3), { x: 400, y: 106 }, 'into the bottom of the upper one');
});

await c.check('children in a row under one parent share a start and a bar', () => {
  const routes = kids.map(k => angledRoute(parent, k, undefined, undefined, 0.5));
  assert.strictEqual(new Set(routes.map(r => JSON.stringify(at(r.pts, 0)))).size, 1, 'one start');
  assert.strictEqual(new Set(routes.map(r => at(r.pts, 1).y)).size, 1, 'one bar');
  assert.strictEqual(at(routes[0]?.pts ?? [], 1).y, 200, 'halfway down the gap');
  assert(
    routes.every(r => square(r.pts)),
    'all square',
  );
});

await c.check('a child beside its parent uses the right and left middles', () => {
  const { pts, axis } = angledRoute(box(0, 0), box(500, 40), undefined, undefined, 0.5);
  assert.strictEqual(axis, 'h');
  assert.deepStrictEqual(at(pts, 0), { x: 206, y: 50 }, 'out of the right middle');
  assert.deepStrictEqual(at(pts, 3), { x: 494, y: 90 }, 'into the left middle');
  assert(square(pts));
  const back = angledRoute(box(500, 40), box(0, 0), undefined, undefined, 0.5);
  assert.deepStrictEqual(at(back.pts, 0), { x: 494, y: 90 }, 'and the other way round');
});

await c.check('a wide chart: every child leaves the parent’s bottom, the outer ones too', () => {
  const top = box(400, 0, 220, 100);
  const routes = [0, 250, 500, 750, 1000].map(x => angledRoute(top, box(x, 200, 220, 100), undefined, undefined, 0.5));
  assert(
    routes.every(r => r.axis === 'v'),
    'all run top to bottom',
  );
  assert.strictEqual(new Set(routes.map(r => JSON.stringify(at(r.pts, 0)))).size, 1, 'one start');
  assert.deepStrictEqual(at(routes[0]?.pts ?? [], 0), { x: 510, y: 106 }, 'the bottom middle');
  assert.strictEqual(new Set(routes.map(r => at(r.pts, 1).y)).size, 1, 'one bar');
  assert.strictEqual(at(routes[4]?.pts ?? [], 1).y, 150, 'halfway down the gap');
  assert.deepStrictEqual(at(routes[4]?.pts ?? [], 3), { x: 1110, y: 194 }, 'into the top of the furthest child');
});

await c.check('cards side by side that overlap vertically use the right and left middles', () => {
  const { pts, axis } = angledRoute(box(0, 0), box(500, 0), undefined, undefined, 0.5);
  assert.strictEqual(axis, 'h');
  assert.deepStrictEqual(at(pts, 0), { x: 206, y: 50 }, 'out of the right middle');
  assert.deepStrictEqual(at(pts, 3), { x: 494, y: 50 }, 'into the left middle');
  assert(square(pts));
});

await c.check('a near miss stays sideways until one card is more than the outsets above the other', () => {
  const lower = angledRoute(box(0, 0), box(500, 8), undefined, undefined, 0.5);
  assert.strictEqual(lower.axis, 'h', '8 px lower, still overlapping');
  const gap = (g: number) => angledRoute(box(0, 0), box(500, 100 + g), undefined, undefined, 0.5).axis;
  assert.strictEqual(gap(8), 'h', 'an 8 px gap');
  assert.strictEqual(gap(12), 'h', 'a 12 px gap, the two outsets');
  assert.strictEqual(gap(13), 'v', 'a 13 px gap');
  const close = (dx: number, dy: number) =>
    angledRoute(box(0, 0), box(200 + dx, 100 + dy), undefined, undefined, 0.5).axis;
  assert.strictEqual(close(3, 5), 'v', 'within the outsets both ways: the bigger gap, up and down');
  assert.strictEqual(close(5, 3), 'h', 'and sideways');
});

await c.check('turn moves the bar along the run between the ends', () => {
  const barAt = (turn: number) => at(angledRoute(parent, below, undefined, undefined, turn).pts, 1).y;
  assert.strictEqual(barAt(0.25), 106 + 0.25 * (294 - 106), 'a quarter of the way');
  assert.strictEqual(barAt(0), 106, 'at end a');
  assert.strictEqual(barAt(1), 294, 'at end b');
  const level = angledRoute(box(0, 0), box(500, 40), undefined, undefined, 0.25).pts;
  assert.strictEqual(at(level, 1).x, 206 + 0.25 * (494 - 206), 'along x for ends that run sideways');
});

await c.check('ends lined up keep four points, with the handle on the line', () => {
  const r = angledRoute(parent, box(300, 300), undefined, undefined, 0.5);
  assert.strictEqual(r.pts.length, 4);
  assert(r.pts.every(p => p.x === 400));
  assert.deepStrictEqual(r.handle, { x: 400, y: 200 });
  assert.deepStrictEqual(r.n, { x: 0, y: 1 }, 'a bar across the line, so its normal runs along it');
});

await c.check('the handle is the middle of the middle segment, and its normal is across it', () => {
  const r = angledRoute(parent, left, undefined, undefined, 0.5);
  assert.deepStrictEqual(r.handle, { x: 250, y: 200 });
  assert.deepStrictEqual(r.n, { x: 0, y: 1 });
  const side = angledRoute(box(0, 0), box(500, 40), undefined, undefined, 0.5);
  assert.deepStrictEqual(side.handle, { x: 350, y: 70 });
  assert.deepStrictEqual(side.n, { x: 1, y: 0 });
});

await c.check('a pin on a card’s right edge leaves horizontally, and the other end faces it', () => {
  const { pts, axis } = angledRoute(box(0, 0), box(500, 300), { u: 1, v: 0.25 }, undefined, 0.5);
  assert.strictEqual(axis, 'h', 'the unpinned end takes the pinned end’s axis');
  assert.deepStrictEqual(at(pts, 0), { x: 206, y: 25 }, 'out of the pin, 6 px off');
  assert.deepStrictEqual(at(pts, 1), { x: 350, y: 25 }, 'along to the bar');
  assert.deepStrictEqual(at(pts, 3), { x: 494, y: 350 }, 'into the left middle');
  assert(square(pts));
  const both = angledRoute(box(0, 0), box(500, 300), { u: 1, v: 0.25 }, { u: 0, v: 0.5 }, 0.5);
  assert.deepStrictEqual(at(both.pts, 3), { x: 494, y: 350 });
});

await c.check('pins that face different ways make an L of three points', () => {
  const r = angledRoute(box(0, 0), box(500, 300), { u: 1, v: 0.5 }, { u: 0.5, v: 0 }, 0.9);
  assert.strictEqual(r.axis, null);
  assert.strictEqual(r.pts.length, 3);
  assert.deepStrictEqual(r.pts, [
    { x: 206, y: 50 },
    { x: 600, y: 50 },
    { x: 600, y: 294 },
  ]);
  assert.deepStrictEqual(r.handle, { x: 600, y: 50 }, 'at the corner');
  assert.deepStrictEqual(r.n, { x: 0, y: 1 }, 'across the longer leg, which runs sideways');
  assert.deepStrictEqual(angledRoute(box(0, 0), box(500, 300), { u: 1, v: 0.5 }, { u: 0.5, v: 0 }, 0.1).pts, r.pts);
  const down = angledRoute(box(0, 0), box(500, 300), { u: 0.5, v: 1 }, { u: 0, v: 0.5 }, 0.5);
  assert.deepStrictEqual(at(down.pts, 1), { x: 100, y: 350 }, 'the corner is where a’s line out meets b’s');
});

await c.check('the turn that puts the bar on a line is a fraction of the run, kept in 0 to 1 and rounded', () => {
  const down = angledRoute(parent, below, undefined, undefined, 0.5);
  assert.strictEqual(turnFor('v', down.p0, down.p2, 150), 0.234, 'y 150 of 106 to 294, to three places');
  assert.strictEqual(turnFor('v', down.p0, down.p2, 50), 0, 'above the run is its start');
  assert.strictEqual(turnFor('v', down.p0, down.p2, 900), 1, 'below it is its end');
  const up = angledRoute(below, parent, undefined, undefined, 0.5);
  assert.strictEqual(turnFor('v', up.p0, up.p2, 200), 0.5, 'a run that goes up');
  const side = angledRoute(box(0, 0), box(500, 40), undefined, undefined, 0.5);
  assert.strictEqual(turnFor('h', side.p0, side.p2, 350), 0.5, 'along x for ends that run sideways');
  const touching = angledRoute(box(0, 0), box(0, 111.5), undefined, undefined, 0.5);
  assert.strictEqual(touching.axis, 'v');
  assert.strictEqual(
    turnFor('v', touching.p0, touching.p2, 50),
    undefined,
    'ends 0.5 px apart (the outsets nearly meet) have no room to turn',
  );
  const bar = (t: number | undefined) => down.p0.y + (t ?? 0) * (down.p2.y - down.p0.y);
  assert(Math.abs(bar(turnFor('v', down.p0, down.p2, 150)) - 150) < 0.2, 'and the bar lands on the line');
});

await c.check('an arrowhead comes from the nearest point that is not its tip', () => {
  const end = angledRoute(parent, left, undefined, undefined, 1).pts;
  assert.deepStrictEqual(
    awayFrom(at(end, 3), end.toReversed()),
    { x: 400, y: 294 },
    'along the bar, past a corner on the tip',
  );
  const start = angledRoute(parent, left, undefined, undefined, 0).pts;
  assert.deepStrictEqual(
    awayFrom(at(start, 0), start),
    { x: 100, y: 106 },
    'along the bar, past a corner on the start',
  );
  const lined = angledRoute(parent, below, undefined, undefined, 0).pts;
  assert.deepStrictEqual(
    awayFrom(at(lined, 0), lined),
    { x: 400, y: 294 },
    'and down a line with its corners all on the start',
  );
});

await c.check('the longest segment is where the words sit', () => {
  const wide = angledRoute(parent, left, undefined, undefined, 0.5);
  assert.deepStrictEqual(longestLeg(wide.pts), { x: 250, y: 200, len: 300 }, 'the bar, when it is the longest');
  const low = angledRoute(parent, box(380, 300), undefined, undefined, 0.75);
  assert.deepStrictEqual(longestLeg(low.pts), { x: 400, y: 176.5, len: 141 }, 'a leg, when the bar is shorter');
  const lined = angledRoute(parent, box(300, 300), undefined, undefined, 0.5);
  assert.deepStrictEqual(longestLeg(lined.pts), { x: 400, y: 153, len: 94 }, 'the first of equals');
});

// the segments words are on, as the page keeps them
const WORDS = { w: 400, h: 20 };
const taking = (...legs: Leg[]) => {
  const taken = newTaken();
  for (const leg of legs) takeLeg(taken, leg, WORDS);
  return taken;
};

await c.check('words keep off the segment that other words sit on, and take the longest of the rest', () => {
  // two children well below their parent, at one level: their wires leave one point and share the bar, so the first segment
  const a = angledRoute(parent, box(350, 700), undefined, undefined, 0.5).pts,
    b = angledRoute(parent, box(450, 700), undefined, undefined, 0.5).pts;
  const first = freeLeg(a, WORDS);
  assert.ok(first);
  assert.deepStrictEqual(
    { x: first.x, y: first.y, len: first.len },
    longestLeg(a),
    'with nothing taken it is the longest segment',
  );
  assert.deepStrictEqual(freeLeg(b, WORDS), first, 'and the other wire has the same one');
  const next = freeLeg(b, WORDS, taking(first));
  assert.ok(next && next.len < first.len + 1, 'with it taken, the other wire’s words go elsewhere');
  assert.strictEqual(next.len, 294, 'on the longest of the rest, here the last segment, as long as the first');
  assert.notDeepStrictEqual([next.x, next.y], [first.x, first.y], 'so they do not sit on each other');
  assert.deepStrictEqual(
    freeLeg(b, WORDS, taking(...legsOf(b))),
    first,
    'and when every segment is taken, the longest',
  );
  // a segment that lies along only some of a taken one's line is taken too: a straight wire and a bent one leaving a card
  // at one point have first segments of different lengths on one line
  const straight = angledRoute(parent, box(1100, 0), undefined, undefined, 0.5).pts,
    bent = angledRoute(parent, box(900, -100), undefined, undefined, 0.5).pts;
  const along = freeLeg(straight, WORDS);
  assert.ok(along);
  assert.deepStrictEqual(
    [freeLeg(bent, WORDS)?.from, freeLeg(bent, WORDS)?.len],
    [{ x: 506, y: 50 }, 194],
    'the bent wire’s longest segment is its first',
  );
  assert.notStrictEqual(along.len, 194, 'which is shorter than the straight wire’s, along the same line');
  const apart = freeLeg(bent, WORDS, taking(along));
  assert.deepStrictEqual([apart?.from.y, apart?.len], [-50, 194], 'so its words go on its last, on a line of its own');
});

await c.check('words keep off each other where their boxes would touch, not wherever segments share a line', () => {
  const at = (x: number, y: number) => ({ x, y });
  // 400 wide and 20 tall, on a segment 1000 long on y = 0, so with their middle at x = 500 and 200 each way
  const level = taking(...legsOf([at(0, 0), at(1000, 0)]));
  // a segment of this route is chosen for its words when it is the longest that is not crowded: the one along y, then the
  // 300 long one that drops from its end
  const goesOn = (from: number, to: number, y = 0) =>
    freeLeg([at(from, y), at(to, y), at(to, y + 300)], WORDS, level)?.len;
  assert.strictEqual(
    goesOn(300, 1100),
    300,
    'a segment 200 off, its box on the first, is crowded and its words go elsewhere',
  );
  assert.strictEqual(
    goesOn(600, 1500),
    900,
    'one 550 off shares 400 of the line, but its words are well clear of them',
  );
  assert.strictEqual(goesOn(500, 1300), 800, 'boxes that only touch are clear');
  assert.strictEqual(goesOn(499, 1299), 300, 'and 1 px closer they are not');
  assert.strictEqual(goesOn(300, 1100, 1), 300, 'a segment a pixel off is on the line');
  assert.strictEqual(goesOn(300, 1100, 2), 800, 'and one 2 px off is on a line of its own');
  // along an upright line the boxes are as tall as the words, 20, so words 20 off are clear and 15 off are not
  const upright = taking(...legsOf([at(0, 0), at(0, 1000)]));
  const goesDown = (from: number, to: number) => freeLeg([at(0, from), at(0, to), at(100, to)], WORDS, upright)?.len;
  assert.strictEqual(goesDown(300, 700), 100, 'words at the same height go on the 100 long segment instead');
  assert.strictEqual(goesDown(315, 715), 100, 'and 15 off');
  assert.strictEqual(
    goesDown(325, 725),
    400,
    'but 25 off they are clear, though the segments share 400 of their length',
  );
});

await c.check('a file’s wire keeps angled only when it is true, and turn only from 0 to 1', () => {
  const read = (extra: Record<string, unknown>) => readWires([{ id: 'w', a: 'A', b: 'B', ...extra }]);
  assert.deepStrictEqual(read({ angled: true, turn: 0.3, bend: 40 }), [
    { id: 'w', a: 'A', b: 'B', bend: 40, angled: true, turn: 0.3 },
  ]);
  assert.deepStrictEqual(read({ turn: 0 }), [{ id: 'w', a: 'A', b: 'B', turn: 0 }], '0 is a turn');
  assert.deepStrictEqual(read({ turn: 1 }), [{ id: 'w', a: 'A', b: 'B', turn: 1 }], 'and so is 1');
  for (const angled of [false, 1, 'true', null]) assert.deepStrictEqual(read({ angled }), read({}), `angled ${angled}`);
  for (const turn of [-0.1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '0.5', null])
    assert.deepStrictEqual(read({ turn }), read({}), `turn ${String(turn)}`);
});

c.done();
console.log('WIRE ROUTE OK');
