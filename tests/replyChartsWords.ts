// The words on the wires of a chart Myra draws (#464), measured in the app where they are drawn: two wires that leave one card
// keep their words apart, and a tree's words show whole up to the room a level is given. The layout that makes room for them is in tests/replyCharts.ts.
import assert from 'node:assert';
import type { Page } from 'playwright';
import type { MyraReply } from '../src/shared/myraReply.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const blank = (id: string) => ({
  id,
  name: id,
  color: 'sky',
  tray: [],
  cards: [],
  wires: [],
  view: { x: 0, y: 0, z: 0.6 },
});
const seed = {
  ...blank('seed'),
  cards: [{ id: 'seed', type: 'note', x: 0, y: 0, w: 220, h: 140, r: 0, title: 'seed', color: 'white' }],
};
const scenes = ['angled-angled', 'angled-curved', 'curved-curved', 'tree', 'tree-long', 'meter-few', 'meter-many'];
// a straight angled wire to a card two steps on, and a bent one to a card a little above in between, both leaving one card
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
const along = {
  ...blank('along'),
  cards: [note('X', 0, 200), note('Y', 800, 100), note('W', 1600, 200)],
  wires: [
    {
      id: 'w1',
      a: 'X',
      b: 'W',
      kind: 'flow',
      arrow: true,
      angled: true,
      label: 'approved by the manager, then sent on to payroll',
    },
    { id: 'w2', a: 'X', b: 'Y', kind: 'flow', arrow: true, angled: true, label: 'no cover, so ask someone to step in' },
  ],
};

const l = await launch({ boards: [seed, along, ...scenes.map(blank)], open: 'seed', claude: true });
const { page } = l;
const c = checks();

// the words each wire of the open board shows, with where and whether cut short
const drawn = (p: Page) =>
  p.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#wireLabels .wire-label')].map(e => {
      const { left, top, right, bottom } = e.getBoundingClientRect();
      return { text: e.textContent ?? '', box: { left, top, right, bottom }, cut: e.scrollWidth > e.clientWidth };
    }),
  );
type Shown = Awaited<ReturnType<typeof drawn>>;

const draw = async (board: string, reply: MyraReply) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), board);
  await quiet(page);
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), reply);
  await quiet(page);
  await still(page);
  return drawn(page);
};

const overlapping = (shown: Shown) =>
  shown.flatMap((p, i) =>
    shown
      .slice(i + 1)
      .filter(
        q =>
          p.box.left < q.box.right && q.box.left < p.box.right && p.box.top < q.box.bottom && q.box.top < p.box.bottom,
      )
      .map(q => `${p.text} on ${q.text}`),
  );

const LONG = 'no cover, so ask someone to step in';
const LONGER = 'approved by the manager, then sent on to payroll';
const DOTTED = 'a dotted line to the regional lead, for now';
// a card with two wires leaving it to two cards that stack beside it, one wire of each look, both with long words
const forked = (first: boolean, second: boolean): MyraReply => ({
  say: 'Drawn.',
  add: ['Check', 'Approved', 'Declined'].map(title => ({ type: 'note', title, key: title })),
  connect: [
    { a: 'Check', b: 'Approved', kind: 'flow', ...(first ? { angled: true } : {}), label: LONG },
    { a: 'Check', b: 'Declined', kind: 'flow', ...(second ? { angled: true } : {}), label: LONGER },
  ],
  charts: [{ shape: 'flow', cards: ['Check', 'Approved', 'Declined'] }],
});

await c.check(
  'the words of two wires that leave one card do not sit on each other, whichever way they are drawn',
  async () => {
    for (const [board, first, second] of [
      ['angled-angled', true, true],
      ['angled-curved', true, false],
      ['curved-curved', false, false],
    ] as const) {
      const shown = await draw(board, forked(first, second));
      assert.deepStrictEqual(shown.map(s => s.text).toSorted(), [LONG, LONGER].toSorted(), `${board}: a box for each`);
      assert.deepStrictEqual(overlapping(shown), [], `${board}: the words are apart`);
      assert.deepStrictEqual(
        shown.filter(s => s.cut).map(s => s.text),
        [],
        `${board}: and neither is cut short`,
      );
    }
  },
);

await c.check(
  'the words of an angled wire keep off those of a straight one it runs along from the same card',
  async () => {
    await page.evaluate(() => window.__fenmyr.openBoard('along'));
    await quiet(page);
    await still(page);
    const shown = await drawn(page);
    assert.deepStrictEqual(shown.map(s => s.text).toSorted(), [
      'approved by the manager, then sent on to payroll',
      'no cover, so ask someone to step in',
    ]);
    assert.deepStrictEqual(overlapping(shown), [], 'the words are apart');
    assert.deepStrictEqual(
      shown.filter(s => s.cut),
      [],
      'and not cut short',
    );
  },
);

// an org chart: two reports with words on their wires, and a dotted line from one manager to the other's report
const orgWith = (words: [string, string, string]): MyraReply => ({
  say: 'Drawn.',
  add: ['Director', 'Head of Sales', 'Head of Ops', 'Analyst'].map(title => ({ type: 'note', title, key: title })),
  connect: [
    { a: 'Director', b: 'Head of Sales', kind: 'hierarchy', label: words[0] },
    { a: 'Director', b: 'Head of Ops', kind: 'hierarchy', label: words[1] },
    { a: 'Head of Ops', b: 'Analyst', kind: 'hierarchy' },
    { a: 'Head of Sales', b: 'Analyst', kind: 'hierarchy', dash: true, label: words[2] },
  ],
  charts: [{ shape: 'tree', name: 'Org', cards: ['Director', 'Head of Sales', 'Head of Ops', 'Analyst'] }],
});
const SHORT: [string, string, string] = ['covers sales', 'covers ops', 'dotted line'];

await c.check('the words on the wires of a tree show whole and apart, up to the room a level is given', async () => {
  const shown = await draw('tree', orgWith(SHORT));
  assert.deepStrictEqual(shown.map(s => s.text).toSorted(), SHORT.toSorted(), 'a box each');
  assert.deepStrictEqual(
    shown.filter(s => s.cut).map(s => s.text),
    [],
    'none is cut short with an ellipsis',
  );
  assert.deepStrictEqual(overlapping(shown), [], 'and none sits on another');
});

await c.check(
  'and longer words are cut where the room stops, still apart, rather than opening the level wider',
  async () => {
    const shown = await draw('tree-long', orgWith([LONG, LONGER, DOTTED]));
    assert.deepStrictEqual(shown.map(s => s.text).toSorted(), [DOTTED, LONG, LONGER].toSorted(), 'a box each');
    assert.ok(
      shown.some(s => s.cut && s.text === LONGER),
      'the longest is cut with an ellipsis',
    );
    assert.deepStrictEqual(overlapping(shown), [], 'and none sits on another');
  },
);

// a chain of cards with words on every wire, drawn as one chart, and how many times the page made a box of its own to read the
// words' font from: the box that measures has the wires' class and no wire, and the boxes it draws for each wire have one
const probes = async (board: string, wires: number) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), board);
  await quiet(page);
  await page.evaluate(() => {
    const was = Reflect.get(window, 'watching');
    if (was instanceof MutationObserver) was.disconnect();
    Reflect.set(window, 'probes', 0);
    const watching = new MutationObserver(list => {
      for (const m of list)
        for (const added of m.addedNodes)
          if (
            added instanceof HTMLElement &&
            added.classList.contains('wire-label') &&
            added.dataset.wire === undefined
          )
            Reflect.set(window, 'probes', Number(Reflect.get(window, 'probes')) + 1);
    });
    watching.observe(document.getElementById('wireLabels') ?? document.body, { childList: true });
    Reflect.set(window, 'watching', watching);
  });
  const keys = Array.from({ length: wires + 1 }, (_, i) => `Step ${i + 1}`);
  await draw(board, {
    say: 'Drawn.',
    add: keys.map(title => ({ type: 'note', title, key: title })),
    connect: keys.slice(1).map((b, i) => ({ a: keys[i] ?? '', b, kind: 'flow', label: `after ${i + 1}` })),
    charts: [{ shape: 'flow', cards: keys }],
  });
  return page.evaluate(() => Number(Reflect.get(window, 'probes')));
};

await c.check('a plan reads the words’ font once, however many wires have words', async () => {
  const few = await probes('meter-few', 2),
    many = await probes('meter-many', 6);
  assert.ok(few >= 1, 'the font is read');
  assert.strictEqual(many, few, `six wires read it ${many} times, and two ${few}`);
});

c.done();
await l.close();
console.log('REPLY CHARTS WORDS OK');
