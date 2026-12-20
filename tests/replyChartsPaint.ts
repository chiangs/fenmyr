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

// a chart Myra drew earlier: two steps in the section that frames them
const framed = {
  id: 'framed',
  name: 'Framed',
  color: 'sky',
  tray: [],
  cards: [
    { id: 'sec', type: 'section', x: -36, y: -58, w: 592, h: 234, r: 0, name: 'Leave', color: 'white' },
    note('a', 0, 0),
    note('b', 320, 0),
  ],
  wires: [{ id: 'w1', a: 'a', b: 'b', kind: 'flow', arrow: true }],
  view: { x: 0, y: 0, z: 0.6 },
};

const reframed = (id: string) => ({ ...framed, id, name: id });

const empty = {
  id: 'words',
  name: 'Words',
  color: 'sky',
  tray: [],
  cards: [],
  wires: [],
  view: { x: 0, y: 0, z: 0.6 },
};

// a process prototype's board, which the page reads from the open board when it plans a reply
const prototype = {
  ...empty,
  id: 'proc',
  name: 'Process',
  kind: 'prototype',
  proto: { dir: 'prototypes/leave', stack: 'react', kind: 'process' },
};

const l = await launch({
  boards: [board, framed, reframed('reframe'), reframed('reframeCalm'), reframed('reframeReduced'), empty, prototype],
  open: 'tidy',
  claude: true,
});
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
  // the tests run with motion off, which has a card jump; the glide is what this looks for
  await page.evaluate(() => document.body.classList.remove('calm'));
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), tidy);
  await quiet(page);
  await still(page);
  await page.evaluate(() => document.body.classList.add('calm'));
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

await c.check('a chart drawn again draws its section at the size it was given, and renamed', async () => {
  await page.evaluate(() => window.__fenmyr.openBoard('framed'));
  await quiet(page);
  const grow: MyraReply = {
    say: 'Added.',
    add: [{ type: 'note', title: 'Archive', key: 'arc' }],
    connect: [['b', 'arc']],
    charts: [{ shape: 'flow', name: 'Leave requests', cards: ['a', 'b', 'arc'] }],
  };
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), grow);
  await quiet(page);
  await still(page);
  const shown = await page.evaluate(() =>
    window.__fenmyr.curBoard().cards.map(card => {
      const el = document.querySelector<HTMLElement>(`#cards .card[data-id="${card.id}"]`),
        r = el?.getBoundingClientRect();
      return {
        id: card.id,
        name: card.type === 'section' ? card.name : undefined,
        data: [card.x, card.y, card.w, card.h],
        box: [r?.x, r?.y, r?.width, r?.height],
      };
    }),
  );
  const section = shown.find(d => d.id === 'sec');
  assert.strictEqual(shown.length, 4, 'a section and three notes, the section the one it had');
  assert.strictEqual(section?.name, 'Leave requests');
  const ref = shown.find(d => d.id === 'a');
  assert.ok(ref);
  const scale = (ref.box[2] ?? 0) / (ref.data[2] ?? 1);
  for (const d of shown) {
    const want: number[] = [
      (ref.box[0] ?? 0) + ((d.data[0] ?? 0) - (ref.data[0] ?? 0)) * scale,
      (ref.box[1] ?? 0) + ((d.data[1] ?? 0) - (ref.data[1] ?? 0)) * scale,
      (d.data[2] ?? 0) * scale,
      (d.data[3] ?? 0) * scale,
    ];
    assert.ok(
      want.every((n, i) => Math.abs(n - (d.box[i] ?? NaN)) < 1.5),
      `${d.id} is drawn at ${want.map(Math.round)} and not ${d.box.map(n => Math.round(n ?? NaN))}`,
    );
  }
});

// a chart that stacks two more steps under the framed two: its section grows across and down
const grow: MyraReply = {
  say: 'Added.',
  add: [
    { type: 'note', title: 'One', key: 'one' },
    { type: 'note', title: 'Two', key: 'two' },
  ],
  connect: [
    ['b', 'one'],
    ['b', 'two'],
  ],
  charts: [{ shape: 'flow', cards: ['a', 'b', 'one', 'two'] }],
};

// what the section's element was given to move with, and where it ended up beside its data
const reframe = async (id: string, calm: boolean) => {
  await page.evaluate(i => window.__fenmyr.openBoard(i), id);
  await quiet(page);
  await page.evaluate(off => {
    document.body.classList.toggle('calm', off);
    const given: string[] = [];
    Reflect.set(window, 'given', given);
    new MutationObserver(() => {
      const t = document.querySelector<HTMLElement>('#cards .card[data-id="sec"]')?.style.transition;
      if (t) given.push(t);
    }).observe(document.getElementById('cards') ?? document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['style'],
    });
  }, calm);
  const before = await page.evaluate(() => {
    const e = document.querySelector<HTMLElement>('#cards .card[data-id="sec"]');
    return [e?.style.width, e?.style.height];
  });
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), grow);
  await quiet(page);
  await still(page);
  const end = await page.evaluate(() => {
    const e = document.querySelector<HTMLElement>('#cards .card[data-id="sec"]'),
      d = window.__fenmyr.curBoard().cards.find(x => x.id === 'sec'),
      given = Reflect.get(window, 'given');
    return {
      given: Array.isArray(given) ? given.map(String) : [],
      style: [e?.style.width, e?.style.height],
      data: [d?.w, d?.h],
    };
  });
  await page.evaluate(() => document.body.classList.add('calm'));
  return { before, ...end };
};

await c.check(
  'a section a chart reframes glides to its size as well as its place, and jumps when motion is off',
  async () => {
    const moved = await reframe('reframe', false);
    assert.notDeepStrictEqual(moved.style, moved.before, 'the section changed size');
    assert.deepStrictEqual(
      moved.style,
      moved.data.map(n => `${n}px`),
      'and ends at the size it was given',
    );
    const names = (list: string[]) => list.flatMap(t => t.split(/, (?![^(]*\))/).map(p => p.split(' ')[0]));
    assert.ok(
      ['left', 'top', 'width', 'height'].every(p => names(moved.given).includes(p)),
      `it moves with ${moved.given.join(' | ')}`,
    );
    const calm = await reframe('reframeCalm', true);
    assert.deepStrictEqual(calm.given, [], 'with motion off it was given nothing to move with');
    assert.deepStrictEqual(
      calm.style,
      calm.data.map(n => `${n}px`),
      'and has its size at once',
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await reframe('reframeReduced', false);
    await page.emulateMedia({ reducedMotion: null });
    assert.deepStrictEqual(reduced.given, [], 'and so with reduced motion');
  },
);

await c.check('the words on a wire of a chart are drawn whole, measured in the page’s own font', async () => {
  await page.evaluate(() => window.__fenmyr.openBoard('words'));
  await quiet(page);
  const words = ['cover is fine', 'no cover, so ask someone to step in', 'back to the start'];
  const flow: MyraReply = {
    say: 'Drawn.',
    add: ['Check', 'Approved', 'Declined', 'Calendar'].map(title => ({ type: 'note', title, key: title })),
    connect: [
      { a: 'Check', b: 'Approved', kind: 'flow', label: words[0] },
      { a: 'Check', b: 'Declined', kind: 'flow', angled: true, label: words[1] },
      { a: 'Approved', b: 'Calendar', kind: 'flow', label: words[2] },
    ],
    charts: [{ shape: 'flow', cards: ['Check', 'Approved', 'Declined', 'Calendar'] }],
  };
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), flow);
  await quiet(page);
  await still(page);
  const drawn = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#wireLabels .wire-label')].map(e => ({
      text: e.textContent,
      cut: e.scrollWidth > e.clientWidth,
    })),
  );
  assert.deepStrictEqual(drawn.map(d => d.text).toSorted(), words.toSorted(), 'a box for each wire');
  assert.deepStrictEqual(
    drawn.filter(d => d.cut).map(d => d.text),
    [],
    'none is cut short with an ellipsis',
  );
});

await c.check('on a process board the page names a chart in a Big title and makes no section', async () => {
  await page.evaluate(() => window.__fenmyr.openBoard('proc'));
  await quiet(page);
  const steps: MyraReply = {
    say: 'Drawn.',
    add: ['Claim', 'Approve'].map(title => ({ type: 'note', title, key: title })),
    connect: [{ a: 'Claim', b: 'Approve', kind: 'flow' }],
    charts: [{ shape: 'flow', name: 'Expense claim', cards: ['Claim', 'Approve'] }],
  };
  await page.evaluate(r => window.__fenmyr.applyMyra(r, 'q'), steps);
  await quiet(page);
  const made = await page.evaluate(() =>
    window.__fenmyr.curBoard().cards.map(card => [card.type, card.type === 'bigTitle' ? card.text : '']),
  );
  assert.deepStrictEqual(
    made.filter(m => m[0] === 'section'),
    [],
    'a section there is a person',
  );
  assert.deepStrictEqual(
    made.filter(m => m[0] === 'bigTitle'),
    [['bigTitle', 'Expense claim']],
  );
});

c.done();
await l.close();
console.log('REPLY CHARTS PAINT OK');
