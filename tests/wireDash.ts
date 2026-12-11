// A dashed wire means one thing: an optional or maybe path. The bar says so in the Dashed button's tooltip. Myra is shown a
// dashed wire as {a, b, dash: true} (with its arrow and words, when it has them) and a solid one as before, a pair or
// without `dash`. Her connect takes `dash`: true draws the wire dashed and keeps `dash` in the saved board, and anything
// that is not a boolean is dropped with the wire kept. Her prompt says what a dash means and how to write one.
import assert from 'node:assert';
import { parseReply } from '../src/shared/myraReply.ts';
import { askStandIn } from './support/askStandIn.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { check, wireKit } from './support/wireKit.ts';
import { rec } from './support/zipKit.ts';
import { readBoards } from './support/zipUi.ts';

await check('her reply’s connect takes dash as a boolean, and drops any other value, keeping the wire', () => {
  const { connect = [] } = parseReply({
    connect: [
      ['a', 'b'],
      { a: 'a', b: 'b', dash: true },
      { a: 'a', b: 'b', dash: false },
      { a: 'a', b: 'b', dash: 'true' },
      { a: 'a', b: 'b', dash: 1 },
      { a: 'a', b: 'b', dash: null },
      { a: 'a', b: 'b' },
      { a: 'a', b: 'b', arrow: 'both', label: 'maybe', dash: true },
    ],
  });
  assert.strictEqual(connect.length, 8, 'no wire is lost to a dash that is not a boolean');
  assert.deepStrictEqual(
    connect.map(c => (Array.isArray(c) ? 'pair' : (c.dash ?? 'none'))),
    ['pair', true, false, 'none', 'none', 'none', 'none', true],
    'a boolean is kept, and any other value is dropped',
  );
  const last = connect.at(-1);
  assert(last && !Array.isArray(last), 'the last is a wire with more than its ends');
  assert.deepStrictEqual([last.arrow, last.label], ['both', 'maybe'], 'and its arrow and words are kept beside it');
});

const note = (id: string, x: number) => ({
  id,
  type: 'note',
  x,
  y: 0,
  w: 200,
  h: 100,
  r: 0,
  text: id,
  color: 'butter',
});
const myra = {
  id: 'myra',
  name: 'Myra',
  cards: ['P', 'Q', 'R', 'S'].map((id, i) => note(id, i * 260)),
  links: [
    { id: 'd1', a: 'P', b: 'Q', dash: true },
    { id: 'd2', a: 'Q', b: 'R', dash: true, arrow: true, label: ' maybe ' },
    { id: 'd3', a: 'R', b: 'S', dash: false },
    { id: 'd4', a: 'S', b: 'P' },
    { id: 'd5', a: 'P', b: 'R', arrow: 'both', dash: true },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
const l = await launch({ boards: [myra], open: 'myra', claude: true });
const { page } = l;
const { sentFor, send, reply } = askStandIn(l);
const { wiresNow, ids, select } = wireKit(page);

await check('the Dashed button says a dash is an optional or maybe path', async () => {
  await select('d4');
  await page.hover('#selbar [data-wb="dash"]');
  await page.waitForFunction(() => document.querySelector('.sb-tipbub')?.classList.contains('on'));
  assert.strictEqual(
    await page.locator('.sb-tipbub').innerText(),
    'Dashed wire: an optional or maybe path',
    'the bubble over the button names what a dash means',
  );
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await still(page);
});

const asked = async (q: string) => {
  await send(q);
  const { prompt } = await sentFor(q);
  const line = prompt.split('\n').find(s => s.startsWith('{"today"'));
  assert(line, 'the prompt holds the board');
  const sent: unknown = JSON.parse(line);
  return { prompt, wires: rec(sent).wires };
};

await check('Myra is shown dash: true for a dashed wire, and nothing for a solid one', async () => {
  await page.click('#mPill');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await still(page);
  const sent = await asked('which wires are optional?');
  assert.deepStrictEqual(
    sent.wires,
    [
      { a: 'P', b: 'Q', dash: true },
      { a: 'P', b: 'R', arrow: 'both', dash: true },
      { a: 'Q', b: 'R', arrow: 'end', label: 'maybe', dash: true },
      ['R', 'S'],
      ['S', 'P'],
    ],
    'a dashed wire is an object with dash, beside its arrow and words; a wire with dash false and a plain one stay pairs; each card’s wires are together, left to right',
  );
  assert.match(
    sent.prompt,
    /"wires" are the lines between cards: a pair \[a, b\] has no arrowhead and no words, .*; a dashed wire, an optional or maybe path, also has "dash": true, and an angled wire/,
    'she is told what a dashed wire is when she reads one',
  );
  assert.match(
    sent.prompt,
    /"dash": "true for an optional or maybe path, drawn dashed; leave it out for a solid wire"/,
    'and how to write one',
  );
});

await check(
  'her connect with dash: true draws a dashed wire, saved with dash, and drops a dash that is not a boolean',
  async () => {
    reply({
      say: 'Joined.',
      connect: [
        { a: 'P', b: 'S', dash: true },
        { a: 'Q', b: 'S', dash: false },
        { a: 'R', b: 'P', dash: 'true' },
        { a: 'S', b: 'Q', dash: 1 },
        ['Q', 'P'],
        { a: 'S', b: 'R', arrow: 'both', label: 'maybe', dash: true },
      ],
    });
    const had = await ids();
    await page.evaluate(() => window.__fenmyr.ask('join them'));
    await still(page);
    const made = (await wiresNow()).filter(x => !had.has(x.id));
    assert.deepStrictEqual(
      made.map(x => [x.a, x.b, x.dash]),
      [
        ['P', 'S', true],
        ['Q', 'S', undefined],
        ['R', 'P', undefined],
        ['S', 'Q', undefined],
        ['Q', 'P', undefined],
        ['S', 'R', true],
      ],
      'only a boolean true makes a wire dashed, and each of the others is still joined, solid',
    );
    assert(
      made.every(x => !('dash' in x) || x.dash === true),
      'and no false or made-up dash is left behind',
    );
    const [dashed, , , , , both] = made;
    assert(dashed && both, 'the dashed wires are there');
    assert.deepStrictEqual(
      [both.arrow, both.label],
      ['both', 'maybe'],
      'a dashed wire keeps the arrow and words she gave it',
    );
    const drawn = await page.evaluate(
      ids =>
        ids.map(id => {
          const hit = document.querySelector(`.wires path.w-hit[data-wire="${id}"]`),
            line = hit?.previousElementSibling?.classList.contains('w-arrow')
              ? hit.previousElementSibling.previousElementSibling
              : hit?.previousElementSibling;
          return line ? [line.classList.contains('dash'), getComputedStyle(line).strokeDasharray !== 'none'] : null;
        }),
      [dashed.id, both.id, ...made.filter(x => !x.dash).map(x => x.id)],
    );
    assert.deepStrictEqual(
      drawn,
      [
        [true, true],
        [true, true],
        [false, false],
        [false, false],
        [false, false],
        [false, false],
      ],
      'the two with dash are drawn dashed, and the other four are drawn solid',
    );
    await page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
    const disk = readBoards(l.data).find(b => b.id === 'myra');
    const saved = Array.isArray(disk?.wires) ? disk.wires.map(rec) : [];
    assert.deepStrictEqual(
      saved.filter(x => made.some(m => m.id === x.id)).map(x => [x.a, x.b, x.dash]),
      made.map(x => [x.a, x.b, x.dash]),
      'the file holds dash on the wires she made dashed, and on no other',
    );
  },
);

assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
console.log('WIRE DASH OK');
