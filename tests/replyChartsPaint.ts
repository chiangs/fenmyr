// What a chart does to the cards already on the page (#464): the plan moves cards she never named in `move`, so drawing the
// reply must redraw every card it left different, gliding as a move does, or they stay drawn where they were while their
// wires and the cards beside them are drawn at the new places. The Node tests of the plan cannot see this.
import assert from 'node:assert';
import type { Page } from 'playwright';
import type { MyraReply } from '../src/shared/myraReply.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const note = (id: string, x: number, y: number) => ({
  id,
  type: 'note',
  x,
  y,
  w: 220,
  h: 140,
  r: 0,
  title: id,
  color: 'white',
});
const board = {
  id: 'tidy',
  name: 'Tidy',
  color: 'sky',
  tray: [],
  cards: [note('a', 0, 0), note('b', 400, 300), note('c', 900, -100), note('d', 300, 700)],
  wires: [
    { id: 'w1', a: 'a', b: 'b', kind: 'flow', arrow: true },
    { id: 'w2', a: 'b', b: 'c', kind: 'flow', arrow: true },
    { id: 'w3', a: 'b', b: 'd', kind: 'flow', arrow: true },
  ],
  view: { x: 0, y: 0, z: 0.6 },
};

const l = await launch({ boards: [board], open: 'tidy', claude: true });
const { page } = l;
const c = checks();

// each card's data beside where its element is drawn, and every card whose element was given a transition on `left`
const drawn = (p: Page) =>
  p.evaluate(() => {
    const seen = Reflect.get(window, 'glided');
    return window.__fenmyr.curBoard().cards.map(card => {
      const el = document.querySelector<HTMLElement>(`#cards .card[data-id="${card.id}"]`),
        { x, y, width } = el?.getBoundingClientRect() ?? { x: NaN, y: NaN, width: NaN };
      return {
        id: card.id,
        data: [card.x, card.y],
        style: [el?.style.left, el?.style.top],
        screen: [x, y],
        scale: width / card.w,
        glided: seen instanceof Set && seen.has(card.id),
      };
    });
  });

await page.evaluate(() => {
  const seen = new Set<string>();
  Reflect.set(window, 'glided', seen);
  new MutationObserver(list => {
    for (const m of list) {
      const el = m.target;
      if (el instanceof HTMLElement && el.dataset.id && el.style.transition.includes('left')) seen.add(el.dataset.id);
    }
  }).observe(document.getElementById('cards') ?? document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['style'],
  });
});

await c.check('a tidied chart’s cards are drawn where the tidy put them, and glide there', async () => {
  const before = await drawn(page);
  assert.deepStrictEqual(
    before.map(d => d.style),
    [
      ['0px', '0px'],
      ['400px', '300px'],
      ['900px', '-100px'],
      ['300px', '700px'],
    ],
    'the board starts as written',
  );
  const tidy: MyraReply = { say: 'Tidied.', charts: [{ shape: 'flow', cards: ['a', 'b', 'c', 'd'] }] };
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), tidy);
  await quiet(page);
  await still(page);
  const after = await drawn(page);
  assert.ok(
    after.some((d, i) => d.data.join() !== before[i]?.data.join()),
    'the tidy moved cards',
  );
  for (const d of after)
    assert.deepStrictEqual(
      d.style,
      d.data.map(n => `${n}px`),
      `${d.id} is drawn at its data`,
    );
  // on screen too: the distance between two cards is their distance in the data, at the view's scale
  const [a, b] = [after[0], after[1]];
  assert.ok(a && b);
  const apart = (b.screen[0] ?? 0) - (a.screen[0] ?? 0),
    want = ((b.data[0] ?? 0) - (a.data[0] ?? 0)) * a.scale;
  assert.ok(Math.abs(apart - want) < 1, `b is ${apart} px from a on screen, and ${want} px in the data`);
  const moved = after.filter((d, i) => d.data.join() !== before[i]?.data.join()).map(d => d.id);
  assert.deepStrictEqual(
    after.filter(d => d.glided).map(d => d.id),
    moved,
    'the cards that moved glided, and no other',
  );
});

c.done();
await l.close();
console.log('REPLY CHARTS PAINT OK');
