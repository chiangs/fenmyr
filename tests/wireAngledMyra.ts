// Myra and an angled wire. Her snapshot shows one as {a, b, angled: true} (with its arrow and words, when it has them) and
// a curved one without `angled`, never says where it turns, and lists each card's wires in the order of where their cards
// sit, left to right for children in a row. Her connect takes `angled`: true draws an angled wire that a save keeps, and
// anything that is not a boolean is dropped with the wire kept curved. Her prompt says what angled means and how to write it.
import assert from 'node:assert';
import { parseReply } from '../src/shared/myraReply.ts';
import { drawnAngled, note, square } from './support/angledKit.ts';
import { askStandIn } from './support/askStandIn.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';
import { wireKit } from './support/wireKit.ts';
import { rec } from './support/zipKit.ts';
import { readBoards } from './support/zipUi.ts';

const c = checks();

await c.check('her reply’s connect takes angled as a boolean, and drops any other value, keeping the wire', () => {
  const { connect = [] } = parseReply({
    connect: [
      ['a', 'b'],
      { a: 'a', b: 'b', angled: true },
      { a: 'a', b: 'b', angled: false },
      { a: 'a', b: 'b', angled: 'true' },
      { a: 'a', b: 'b', angled: 1 },
      { a: 'a', b: 'b', angled: null },
      { a: 'a', b: 'b' },
      { a: 'a', b: 'b', arrow: 'both', label: 'reports to', dash: true, angled: true },
    ],
  });
  assert.strictEqual(connect.length, 8, 'no wire is lost to an angled that is not a boolean');
  assert.deepStrictEqual(
    connect.map(x => (Array.isArray(x) ? 'pair' : (x.angled ?? 'none'))),
    ['pair', true, false, 'none', 'none', 'none', 'none', true],
    'a boolean is kept, and any other value is dropped',
  );
  const last = connect.at(-1);
  assert(last && !Array.isArray(last), 'the last is a wire with more than its ends');
  assert.deepStrictEqual(
    [last.arrow, last.label, last.dash],
    ['both', 'reports to', true],
    'and its arrow, words and dash are kept beside it',
  );
});

// a boss over three reports in a row, the wires held in another order than they sit
const myra = {
  id: 'myra',
  name: 'Myra',
  cards: [note('boss', 260, 0), note('K1', 0, 300), note('K2', 260, 300), note('K3', 520, 300)],
  links: [
    { id: 'w3', a: 'boss', b: 'K3', angled: true, arrow: true, turn: 0.3, label: ' reports ' },
    { id: 'w1', a: 'boss', b: 'K1', angled: true },
    { id: 'w2', a: 'boss', b: 'K2', arrow: true, bend: 30 },
    { id: 'w4', a: 'K1', b: 'K2' },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
const l = await launch({ boards: [myra], open: 'myra', claude: true });
const { page } = l;
const { sentFor, send, reply } = askStandIn(l);
const { wiresNow, ids } = wireKit(page);

await page.click('#mPill');
await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
await still(page);

const asked = async (q: string) => {
  await send(q);
  const { prompt } = await sentFor(q);
  const line = prompt.split('\n').find(s => s.startsWith('{"today"'));
  assert(line, 'the prompt holds the board');
  const sent: unknown = JSON.parse(line);
  return { prompt, line, wires: rec(sent).wires };
};
const sent = await asked('which wires have square corners?');

await c.check('Myra is shown angled: true for an angled wire, and nothing for a curved one', () => {
  assert.deepStrictEqual(
    sent.wires,
    [
      { a: 'boss', b: 'K1', angled: true },
      { a: 'boss', b: 'K2', arrow: 'end' },
      { a: 'boss', b: 'K3', arrow: 'end', label: 'reports', angled: true },
      ['K1', 'K2'],
    ],
    'an angled wire is never a bare pair, a curved one has no angled, and a plain curved one stays a pair',
  );
});

await c.check('she is not told where an angled wire turns', () => {
  assert(!sent.line.includes('"turn"'), 'the board she is sent has no turn in it');
});

await c.check(
  'the snapshot lists a boss’s three wires left to right, when the board holds them in another order',
  () => {
    assert.deepStrictEqual(
      (Array.isArray(sent.wires) ? sent.wires : []).slice(0, 3).map(w => (Array.isArray(w) ? w[1] : rec(w).b)),
      ['K1', 'K2', 'K3'],
      'the board holds them K3, K1, K2, and she reads them as the cards sit',
    );
  },
);

await c.check('her prompt says what an angled wire is, where she reads one and where she writes one', () => {
  assert.match(
    sent.prompt,
    /"wires" are the lines between cards: a pair \[a, b\] has no arrowhead and no words, .*, and an angled wire, one with square corners as in an org chart, a site map or a tree, also has "angled": true\./,
    'she is told what an angled wire is when she reads one',
  );
  assert.match(
    sent.prompt,
    /A card's wires are listed in the order of where their other cards sit, top to bottom then left to right, which is the order of its branches\./,
    'and what order a card’s wires come in',
  );
  assert.match(
    sent.prompt,
    /"angled": "true for square corners, as in an org chart, site map or tree; leave it out for a curve"/,
    'and how to write one',
  );
});

await c.check(
  'her connect with angled: true draws an angled wire, saved with angled, and drops any other value',
  async () => {
    reply({
      say: 'Joined.',
      connect: [
        { a: 'K1', b: 'K3', angled: true },
        { a: 'K2', b: 'K3', angled: 'yes' },
        { a: 'K3', b: 'K1', angled: false },
        { a: 'K3', b: 'K2', angled: 1 },
        ['K2', 'K1'],
        { a: 'K3', b: 'boss', arrow: 'both', label: 'leads', angled: true },
      ],
    });
    const had = await ids();
    await page.evaluate(() => window.__fenmyr.ask('join them'));
    await still(page);
    const made = (await wiresNow()).filter(x => !had.has(x.id));
    assert.deepStrictEqual(
      made.map(x => [x.a, x.b, x.angled]),
      [
        ['K1', 'K3', true],
        ['K2', 'K3', undefined],
        ['K3', 'K1', undefined],
        ['K3', 'K2', undefined],
        ['K2', 'K1', undefined],
        ['K3', 'boss', true],
      ],
      'only a boolean true makes a wire angled, and each of the others is still joined, curved',
    );
    assert(
      made.every(x => !('angled' in x) || x.angled === true),
      'and no false or made-up angled is left behind',
    );
    const [angled, , , , , both] = made;
    assert(angled && both, 'the angled wires are there');
    assert.deepStrictEqual(
      [both.arrow, both.label],
      ['both', 'leads'],
      'an angled wire keeps the arrow and words she gave it',
    );
    const squares = await Promise.all(made.map(async x => square((await drawnAngled(page, String(x.id))).pts)));
    assert.deepStrictEqual(
      squares,
      [true, false, false, false, false, true],
      'the two with angled are drawn with square corners, and the other four are drawn as curves',
    );
    await page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
    const disk = readBoards(l.data).find(b => b.id === 'myra');
    const saved = Array.isArray(disk?.wires) ? disk.wires.map(rec) : [];
    assert.deepStrictEqual(
      saved.filter(x => made.some(m => m.id === x.id)).map(x => [x.a, x.b, x.angled]),
      made.map(x => [x.a, x.b, x.angled]),
      'the file holds angled on the wires she made angled, and on no other',
    );
  },
);

assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
c.done();
console.log('WIRE ANGLED MYRA OK');
