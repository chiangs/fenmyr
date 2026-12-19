// Which strokes each sketch picture is drawn from, with no app: a layout's picture holds its own frame and the strokes of
// every part under it, in the board's order so it layers as the board does, and each part keeps a picture of its own with
// the parts under it. A loose sketch is drawn as before, a container with no stroke of its own gets no picture, a
// picture's name stays its own first stroke's, and the estimate prices the picture that is drawn. It holds for what a
// build is sent and for what Myra's chat is sent.
import assert from 'node:assert';
import { pictureTokens } from '../src/shared/contextFit.ts';
import type { Card } from '../src/shared/model.ts';
import { chatSketches, seenOf, sketchTokens } from '../src/web/myra/sketchSees.ts';
import { pictureEstimate } from '../src/web/proto/pictures.ts';
import { idOf, type SendItem, sendList } from '../src/web/proto/sketchSend.ts';
import { sketchPictureSize } from '../src/web/proto/sketchSvg.ts';
import { checks } from './support/checks.ts';

const stroke = (id: string, x: number, y: number, w = 30, h = 30): Card => ({
  id,
  type: 'drawing',
  x,
  y,
  w,
  h,
  pts: [[0, 0]],
  ow: w,
  oh: h,
});
const section = (id: string, name: string, x: number, y: number, w: number, h: number, look?: 'sketch'): Card => ({
  id,
  type: 'section',
  x,
  y,
  w,
  h,
  name,
  ...(look ? { look } : {}),
});
const sketchy = (id: string, name: string, x: number, y: number, w: number, h: number) =>
  section(id, name, x, y, w, h, 'sketch');
const screen = (id: string, name: string, x: number, y: number, w = 393, h = 852): Card => ({
  id,
  type: 'screen',
  x,
  y,
  w,
  h,
  name,
});

// Dashboard holds a Chart widget (which holds a Legend) and a Sidebar, and a frame of its own. A part's stroke is drawn
// before the frame's, and the Legend's after the Sidebar's, so no part's strokes follow the walk down the tree.
const containers = [
  sketchy('dash', 'Dashboard', 0, 0, 1000, 700),
  sketchy('chart', 'Chart widget', 40, 100, 400, 300),
  sketchy('legend', 'Legend', 300, 300, 120, 80),
  sketchy('side', 'Sidebar', 600, 100, 300, 500),
];
const dashboard: Card[] = [
  ...containers,
  stroke('c1', 60, 150, 200, 100),
  stroke('frame1', 20, 20, 960, 20),
  stroke('s1', 620, 150, 200, 30),
  stroke('frame2', 20, 660, 960, 20),
  stroke('c2', 80, 260, 100, 30),
  stroke('s2', 620, 300, 200, 30),
  stroke('l1', 320, 320, 60, 30),
];
const loose = [stroke('x1', 3000, 0), stroke('x2', 3020, 0)];
const board = [...dashboard, ...loose];

const card = (id: string) => board.filter(k => k.id === id);
const items = (ranked: readonly Card[], all: readonly Card[] = board) => sendList(ranked, all);
const byId = (list: SendItem[], id: string) => list.find(i => idOf(i) === id);
const seen = (item: SendItem | undefined) =>
  item && (item.type === 'sketch' || item.type === 'sketched') ? item.seen.map(c => c.id) : null;
const own = (item: SendItem | undefined) =>
  item && (item.type === 'sketch' || item.type === 'sketched') ? item.strokes.map(c => c.id) : null;
const picked = (selected: string[], cards = board) => chatSketches(cards, new Set(selected), []);
const box = (...ids: string[]) => {
  const parts = ids.flatMap(id => board.filter(c => c.id === id));
  const x = Math.min(...parts.map(c => c.x)),
    y = Math.min(...parts.map(c => c.y));
  return {
    x,
    y,
    w: Math.max(...parts.map(c => c.x + c.w)) - x,
    h: Math.max(...parts.map(c => c.y + c.h)) - y,
  };
};

const c = checks();

await c.check('a build’s picture of a layout draws its frame and every part’s strokes, in the board’s order', () => {
  const list = items(containers);
  assert.deepStrictEqual(
    list.map(i => [i.type, idOf(i)]),
    containers.map(k => ['sketched', k.id]),
    'one entry, so one picture, for each container',
  );
  assert.deepStrictEqual(seen(byId(list, 'dash')), ['c1', 'frame1', 's1', 'frame2', 'c2', 's2', 'l1']);
  assert.deepStrictEqual(own(byId(list, 'dash')), ['frame1', 'frame2'], 'what the entry counts is still its own');
});

await c.check('a part keeps its own picture, with the parts under it', () => {
  const list = items(containers);
  assert.deepStrictEqual(seen(byId(list, 'chart')), ['c1', 'c2', 'l1']);
  assert.deepStrictEqual(seen(byId(list, 'legend')), ['l1']);
  assert.deepStrictEqual(seen(byId(list, 'side')), ['s1', 's2']);
  assert.deepStrictEqual(own(byId(list, 'chart')), ['c1', 'c2']);
});

await c.check('a part asked about alone is pictured with its parts, and the layout around it is not', () => {
  assert.deepStrictEqual(seen(byId(items(card('chart')), 'chart')), ['c1', 'c2', 'l1']);
});

await c.check('a loose sketch is drawn from its own strokes, and so is a section with no parts', () => {
  const list = items([...loose, ...containers]);
  const sketch = list.find(i => i.type === 'sketch');
  assert.deepStrictEqual(seen(sketch), ['x1', 'x2']);
  assert.deepStrictEqual(seen(sketch), own(sketch));
  assert.deepStrictEqual(seen(byId(list, 'side')), own(byId(list, 'side')));
});

await c.check('the strokes of a sketch whose container was left out are pictured whole too', () => {
  const list = items(card('c2'));
  assert.deepStrictEqual(
    list.map(i => [i.type, idOf(i)]),
    [['sketch', 'chart']],
  );
  assert.deepStrictEqual(seen(list[0]), ['c1', 'c2', 'l1'], 'it is the chart’s sketch, and the chart holds the legend');
});

await c.check('a container with no stroke of its own gets no picture, as before', () => {
  const glass = section('glass', 'Overview', -100, -100, 1400, 1000);
  const cards = [glass, ...dashboard];
  const list = items([glass, ...containers], cards);
  assert.deepStrictEqual(
    list.map(i => [i.type, idOf(i)]),
    [['section', 'glass'], ...containers.map(k => ['sketched', k.id])],
    'the same four pictures, and the glass one is a plain card',
  );
  assert.deepStrictEqual(seen(byId(list, 'dash')), ['c1', 'frame1', 's1', 'frame2', 'c2', 's2', 'l1']);
});

await c.check('a screen is drawn from the strokes of the parts inside it too, for when it is out of view', () => {
  const phone = screen('phone', 'Phone', 5000, 0);
  const cards = [phone, sketchy('hd', 'Header', 5020, 20, 353, 100), stroke('p1', 5300, 700), stroke('h1', 5040, 40)];
  const list = items([phone], cards);
  assert.deepStrictEqual(seen(byId(list, 'phone')), ['p1', 'h1']);
  assert.deepStrictEqual(own(byId(list, 'phone')), ['p1']);
});

await c.check('Myra’s picture of a layout draws its frame and every part’s strokes', () => {
  const drawn = picked(['dash']);
  assert.deepStrictEqual(
    drawn.map(s => s.id),
    ['dash'],
    'the parts take no place',
  );
  const [one] = seenOf(drawn, board);
  assert.deepStrictEqual(
    one?.strokes.map(k => k.id),
    ['c1', 'frame1', 's1', 'frame2', 'c2', 's2', 'l1'],
  );
  assert.deepStrictEqual(one?.box, box('c1', 'frame1', 's1', 'frame2', 'c2', 's2', 'l1'));
  assert.strictEqual(one?.name, 'Dashboard');
});

await c.check('and a part’s picture is its own and the parts under it', () => {
  const [chart] = seenOf(picked(['chart']), board);
  assert.deepStrictEqual(
    chart?.strokes.map(k => k.id),
    ['c1', 'c2', 'l1'],
  );
  assert.deepStrictEqual(chart?.box, box('c1', 'c2', 'l1'));
  const [legend] = seenOf(picked(['legend']), board);
  assert.deepStrictEqual(
    legend?.strokes.map(k => k.id),
    ['l1'],
  );
});

await c.check('selecting a layout and its parts gives each its own picture, within the cap of three', () => {
  const drawn = picked(['dash', 'chart', 'legend', 'side']);
  assert.strictEqual(drawn.length, 3, 'three of the four, as the choice has always made it');
  assert.deepStrictEqual(
    seenOf(drawn, board).map(s => s.name),
    drawn.map(s => s.in?.name),
  );
});

await c.check('a loose sketch is pictured as it always was', () => {
  const drawn = picked(['x1']);
  const [one] = seenOf(drawn, board);
  assert.deepStrictEqual(
    one?.strokes.map(k => k.id),
    ['x1', 'x2'],
  );
  assert.deepStrictEqual(one?.box, drawn[0]?.box);
  assert.strictEqual(one?.name, 'x1');
});

await c.check('a picture is named by its container’s name, else by the container’s own first stroke', () => {
  // two sketch sections nobody has named, the outer drawn after the inner one's stroke
  const cards = [
    sketchy('outer', '', 0, 0, 800, 600),
    sketchy('inner', '', 100, 100, 300, 300),
    stroke('i1', 150, 150),
    stroke('o1', 20, 20),
  ];
  const drawn = picked(['i1', 'o1'], cards);
  assert.strictEqual(drawn.length, 2);
  const named = seenOf(drawn, cards);
  assert.deepStrictEqual(named.map(s => s.name).sort(), ['i1', 'o1'], 'distinct, and each from its own strokes');
  assert.deepStrictEqual(
    named.find(s => s.name === 'o1')?.strokes.map(k => k.id),
    ['i1', 'o1'],
  );
});

await c.check('what is priced is what is drawn', () => {
  const size = (b: { w: number; h: number }) => pictureTokens(...sketchPictureSize(b.w, b.h));
  const [dash, chart] = [picked(['dash']), picked(['chart'])];
  assert.strictEqual(sketchTokens(dash, board), size(box('c1', 'frame1', 's1', 'frame2', 'c2', 's2', 'l1')));
  assert.strictEqual(sketchTokens(chart, board), size(box('c1', 'c2', 'l1')));
  assert.strictEqual(sketchTokens(picked(['x1']), board), size(box('x1', 'x2')));
  const list = items(containers);
  const estimate = (id: string) => list.filter(i => idOf(i) === id).map(pictureEstimate);
  assert.deepStrictEqual(estimate('dash'), [size(box('c1', 'frame1', 's1', 'frame2', 'c2', 's2', 'l1'))]);
  assert.deepStrictEqual(estimate('chart'), [size(box('c1', 'c2', 'l1'))]);
  assert.deepStrictEqual(estimate('side'), [size(box('s1', 's2'))]);
});

c.done();
