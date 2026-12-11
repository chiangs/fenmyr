// Myra and a wire's kind. Her snapshot shows "kind": "flow" or "hierarchy" on a wire, none on a plain one, and lists a
// hierarchy wire from its parent, the card higher up, with "arrow": "start" when it was drawn from the child up to an
// arrowhead at the parent; a parent's children read left to right. Her connect takes `kind` and gives the wire the look the
// bar gives it, so hierarchy is drawn angled and flow gets an arrowhead at b unless she gave one, and any other kind is
// dropped with the wire kept plain. Her prompt says what each kind and "start" mean and how to write a kind.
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

await c.check(
  'her reply’s connect keeps flow, hierarchy and plain as a kind, and drops any other value, keeping the wire',
  () => {
    const kinds = ['flow', 'hierarchy', 'plain', 'sequence', 'Flow', '', 1, null, true];
    const { connect = [] } = parseReply({
      connect: [
        ['a', 'b'],
        { a: 'a', b: 'b' },
        ...kinds.map(kind => ({ a: 'a', b: 'b', kind })),
        { a: 'a', b: 'b', arrow: 'start', kind: 'hierarchy', label: 'part of', dash: true, angled: true },
      ],
    });
    assert.strictEqual(connect.length, kinds.length + 3, 'no wire is lost to a kind that is not one');
    assert.deepStrictEqual(
      connect.map(x => (Array.isArray(x) ? 'pair' : (x.kind ?? 'none'))),
      ['pair', 'none', 'flow', 'hierarchy', 'plain', ...kinds.slice(3).map(() => 'none'), 'hierarchy'],
      'only the three kinds are kept',
    );
    const last = connect.at(-1);
    assert(last && !Array.isArray(last), 'the last is a wire with more than its ends');
    assert.deepStrictEqual(
      [last.arrow, last.label, last.dash, last.angled],
      [undefined, 'part of', true, true],
      'start is not something she writes, so its arrow is dropped, and its words, dash and angle are kept beside the kind',
    );
  },
);

// a boss over three reports, drawn in mixed directions and held in an order that is neither, a step to the next, and wires
// that are plain, one of them of a kind this build does not know
const myra = {
  id: 'myra',
  name: 'Myra',
  cards: [
    note('boss', 260, 0),
    note('K1', 0, 300),
    note('K2', 260, 300),
    note('K3', 520, 300),
    note('F1', 0, 700),
    note('F2', 260, 700),
    note('F3', 520, 700),
  ],
  links: [
    { id: 'h3', a: 'K3', b: 'boss', kind: 'hierarchy', angled: true, arrow: true },
    { id: 'h1', a: 'boss', b: 'K1', kind: 'hierarchy', angled: true },
    { id: 'h2', a: 'K2', b: 'boss', kind: 'hierarchy', angled: true, arrow: 'both' },
    { id: 'f1', a: 'F1', b: 'F2', kind: 'flow', arrow: true },
    { id: 'p1', a: 'F1', b: 'F3', kind: 'sequence' },
    { id: 'p2', a: 'F2', b: 'F3' },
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
  return { prompt, wires: rec(sent).wires };
};
const sent = await asked('which wires are steps and which are parts?');
const listed = Array.isArray(sent.wires) ? sent.wires : [];

await c.check('Myra is shown kind on a flow and a hierarchy wire, and none on a plain one', () => {
  const kindOf = (a: string, b: string) => {
    const w = listed.find(x => !Array.isArray(x) && rec(x).a === a && rec(x).b === b);
    return w === undefined ? 'a bare pair' : String(rec(w).kind);
  };
  assert.strictEqual(kindOf('F1', 'F2'), 'flow');
  assert.strictEqual(kindOf('boss', 'K1'), 'hierarchy');
  assert.deepStrictEqual(
    listed.find(x => Array.isArray(x) && x[0] === 'F2'),
    ['F2', 'F3'],
    'a plain wire with nothing else stays a bare pair',
  );
  assert.deepStrictEqual(
    listed.find(x => Array.isArray(x) && x[0] === 'F1'),
    ['F1', 'F3'],
    'and so does one of a kind this build does not know, which reads as plain',
  );
});

await c.check(
  'a hierarchy wire drawn from the child up is listed from its parent, with start for its arrowhead',
  () => {
    assert.deepStrictEqual(
      listed.find(x => !Array.isArray(x) && rec(x).b === 'K3'),
      { a: 'boss', b: 'K3', arrow: 'start', angled: true, kind: 'hierarchy' },
      'K3 to boss with an arrowhead at boss reads boss to K3, pointing back at boss',
    );
    assert.deepStrictEqual(
      listed.find(x => !Array.isArray(x) && rec(x).b === 'K2'),
      { a: 'boss', b: 'K2', arrow: 'both', angled: true, kind: 'hierarchy' },
      'and one that points both ways still does',
    );
  },
);

await c.check(
  'the snapshot lists a boss’s three hierarchy wires left to right, however they were drawn and held',
  () => {
    assert.deepStrictEqual(
      listed,
      [
        { a: 'boss', b: 'K1', angled: true, kind: 'hierarchy' },
        { a: 'boss', b: 'K2', arrow: 'both', angled: true, kind: 'hierarchy' },
        { a: 'boss', b: 'K3', arrow: 'start', angled: true, kind: 'hierarchy' },
        { a: 'F1', b: 'F2', arrow: 'end', kind: 'flow' },
        ['F1', 'F3'],
        ['F2', 'F3'],
      ],
      'the board holds them K3 to boss, boss to K1 and K2 to boss, and she reads them under boss as the cards sit',
    );
  },
);

await c.check('her prompt says what flow, hierarchy and start mean, and how she writes a kind', () => {
  assert.match(
    sent.prompt,
    /A wire may also have "kind", either "flow" \(goes next: a step to the next\) or "hierarchy" \(is part of: the second card is part of, or reports to, the first\)/,
    'she is told what each kind means when she reads one',
  );
  assert.match(
    sent.prompt,
    /A hierarchy wire is listed parent first, .* so its "arrow" can also be "start": an arrowhead at a only, pointing up at the parent\./,
    'and that a hierarchy wire is listed from its parent, so its arrow can be start',
  );
  assert.match(
    sent.prompt,
    /"kind": "flow for a step to the next, hierarchy for part of; a hierarchy wire is drawn angled and a flow wire gets an arrowhead unless you give one; leave it out for a plain wire"/,
    'and how to write one',
  );
  assert(
    !/"arrow": "end \(an arrowhead at b\) or both[^"]*start/.test(sent.prompt),
    'but she is never told to write start',
  );
});

await c.check(
  'her connect with a kind gives the wire the look the bar gives it, and drops any other kind',
  async () => {
    reply({
      say: 'Joined.',
      connect: [
        { a: 'F3', b: 'K1', kind: 'hierarchy' },
        { a: 'K2', b: 'F1', kind: 'flow' },
        { a: 'K3', b: 'F2', kind: 'flow', arrow: 'both' },
        { a: 'F2', b: 'K2', kind: 'sequence', label: 'then' },
        { a: 'F3', b: 'K3', kind: 'plain', arrow: 'end' },
        { a: 'K1', b: 'F3', kind: 'hierarchy', arrow: 'start' },
      ],
    });
    const had = await ids();
    await page.evaluate(() => window.__fenmyr.ask('join them'));
    await still(page);
    const made = (await wiresNow()).filter(x => !had.has(x.id));
    assert.deepStrictEqual(
      made.map(x => [x.a, x.b, x.kind, x.angled, x.arrow]),
      [
        ['F3', 'K1', 'hierarchy', true, undefined],
        ['K2', 'F1', 'flow', undefined, true],
        ['K3', 'F2', 'flow', undefined, 'both'],
        ['F2', 'K2', undefined, undefined, undefined],
        ['F3', 'K3', undefined, undefined, true],
        ['K1', 'F3', 'hierarchy', true, undefined],
      ],
      'hierarchy is angled, flow gets an arrowhead at b and keeps both, an unknown kind leaves a plain wire, and plain and start change nothing',
    );
    assert.strictEqual(made[3]?.label, 'then', 'the wire of the kind she got wrong keeps its words');
    const [hier] = made;
    assert(hier, 'the hierarchy wire is there');
    assert(
      square((await drawnAngled(page, String(hier.id))).pts),
      'and the hierarchy wire is drawn with square corners',
    );
    await page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
    const disk = readBoards(l.data).find(b => b.id === 'myra');
    const saved = Array.isArray(disk?.wires) ? disk.wires.map(rec) : [];
    assert.deepStrictEqual(
      saved.filter(x => made.some(m => m.id === x.id)).map(x => [x.a, x.b, x.kind, x.angled]),
      made.map(x => [x.a, x.b, x.kind, x.angled]),
      'the file holds the kind she gave, and none where she gave none',
    );
  },
);

assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
c.done();
console.log('WIRE KIND MYRA OK');
