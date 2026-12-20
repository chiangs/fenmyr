// The Org chart and Flow chart starters are worked examples of the wire kinds, and each note teaches a move on a wire's
// bar. So the wires are what the notes say they are (every Org chart wire Hierarchy and angled and running down from the
// card above; every Flow chart wire Flow with its arrowhead, its Yes and No, its dashed step and its loop back), none
// runs under a card it does not join, and every control a note names is one the bar has, so renaming a button fails here
// and does not leave a note teaching one that is gone. In Node: the starters are built by the page's own `TEMPLATES`, on
// a page from tests/support/nodePage.ts, the picker's rows come from `templateEntries`, and the bar's names are read
// from the source of src/web/selbar/wireBar.ts, which draws them from no table a test could import. The Flow chart is also
// a process as a build reads one: each step has its Label, who does it, and End has none, only the side notes and Myra's
// how-to name the bar's controls and each of them is tagged #ignore, so a build is sent the steps and the title and none
// of the tips, and every optional path leads on to the end.
import './support/nodePage.ts';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { isIgnored } from '../src/shared/ignoreTag.ts';
import type { Card } from '../src/shared/model.ts';
import { looksLikeProcess } from '../src/shared/processSeed.ts';
import { arrowOf } from '../src/shared/wireArrow.ts';
import { kindOf } from '../src/shared/wireKind.ts';
import { wireGeom } from '../src/web/canvas/wires.ts';
import { placeWords, wordsAt } from '../src/web/canvas/wireWords.ts';
import { session } from '../src/web/core/state.ts';
import { iconOf, templateEntries } from '../src/web/features/templateList.ts';
import { TEMPLATES } from '../src/web/model/boards.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { checks } from './support/checks.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const c = checks();

type Name = 'Org chart' | 'Flow chart';
const NAMES: Name[] = ['Org chart', 'Flow chart'];
const make = (name: Name) => {
  const starter = TEMPLATES[name];
  assert.ok(starter, `${name} is a starter`);
  const { cards, wires = [] } = starter();
  return { cards, wires };
};
const BOARDS = { 'Org chart': make('Org chart'), 'Flow chart': make('Flow chart') };

const titleOf = (card: Card) => ('title' in card && typeof card.title === 'string' ? card.title : '');
// a note's words: its title and its body
const textOf = (card: Card) =>
  [titleOf(card), 'body' in card && typeof card.body === 'string' ? card.body : ''].join('\n');
const isMyra = (card: Card) => card.type === 'note' && card.myra === true;
const heightOf = (card: Card) => (card.type === 'bigTitle' ? 50 : card.h);
// the notes that are not Myra's how-to: the steps, and on the Flow chart the side notes
const notes = (name: Name) => BOARDS[name].cards.filter(k => k.type === 'note' && !isMyra(k));
// the notes that are examples: not the big title, not Myra's how-to and not a side note tagged #ignore
const examples = (name: Name) => notes(name).filter(k => !isIgnored(k));
const cardTitled = (name: Name, title: string) => {
  const found = BOARDS[name].cards.find(k => titleOf(k) === title);
  assert.ok(found, `${name} has a card called ${title}`);
  return found;
};
const wireBetween = (name: Name, from: string, to: string) => {
  const a = cardTitled(name, from).id,
    b = cardTitled(name, to).id,
    found = BOARDS[name].wires.find(l => l.a === a && l.b === b);
  assert.ok(found, `${name} has a wire from ${from} to ${to}`);
  return found;
};

await c.check('the picker lists all three under Map, between Plan and Look back, with icons that exist', () => {
  const entries = templateEntries(),
    groups = [...new Set(entries.map(e => e.group))];
  assert.deepStrictEqual(
    groups.slice(groups.indexOf('Plan'), groups.indexOf('Look back') + 1),
    ['Plan', 'Map', 'Look back'],
    'Map sits between Plan and Look back',
  );
  const map = entries.filter(e => e.group === 'Map');
  assert.deepStrictEqual(
    map.map(e => [e.name, e.kind, e.opens]),
    [
      ['Org chart', 'starter', 'new'],
      ['Flow chart', 'starter', 'new'],
      ['Swim lanes', 'starter', 'new'],
    ],
    'all are starters that open a new board',
  );
  const known: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/host/icon-names.json'), 'utf8'));
  assert.ok(Array.isArray(known), 'icon-names.json lists the icons');
  for (const e of map) assert.ok(known.includes(iconOf(e)), `${e.name} has an icon that is in the set: ${iconOf(e)}`);
});

await c.check('each board is a handful of cards with one how-to from Myra, and no two cards overlap', () => {
  for (const name of NAMES) {
    const { cards } = BOARDS[name];
    assert.ok(cards.length >= 8 && cards.length <= 14, `${name} has ${cards.length} cards, about 8 to 14`);
    assert.strictEqual(cards.filter(isMyra).length, 1, `${name} has one how-to from Myra`);
    cards.forEach((a, i) => {
      for (const b of cards.slice(i + 1))
        assert.ok(
          a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + heightOf(b) || b.y >= a.y + heightOf(a),
          `${name}: ${titleOf(a) || a.type} and ${titleOf(b) || b.type} overlap`,
        );
    });
  }
});

await c.check('every wire joins two different cards on its board, and no id is shared', () => {
  for (const name of NAMES) {
    const { cards, wires } = BOARDS[name],
      here = new Set(cards.map(k => k.id));
    assert.strictEqual(here.size, cards.length, `${name}: every card has an id of its own`);
    assert.strictEqual(new Set(wires.map(l => l.id)).size, wires.length, `${name}: every wire has an id of its own`);
    for (const l of wires) assert.ok(here.has(l.a) && here.has(l.b) && l.a !== l.b, `${name}: a wire joins two cards`);
    const pairs = wires.map(l => [l.a, l.b].sort().join());
    assert.strictEqual(new Set(pairs).size, pairs.length, `${name}: no two cards are joined twice`);
    const again = make(name);
    assert.ok(!again.cards.some(k => here.has(k.id)), `${name}: a second board made from it has ids of its own`);
  }
});

await c.check('every Org chart wire is Hierarchy and angled, and runs down from the card higher up', () => {
  const { cards, wires } = BOARDS['Org chart'];
  assert.strictEqual(wires.length, 7, 'seven wires');
  for (const l of wires) {
    const a = cards.find(k => k.id === l.a),
      b = cards.find(k => k.id === l.b);
    assert.ok(a && b);
    const what = `${titleOf(a)} to ${titleOf(b)}`;
    assert.strictEqual(kindOf(l), 'hierarchy', `${what} is Hierarchy`);
    assert.strictEqual(l.angled, true, `${what} is angled`);
    // far enough above that an angled wire leaves the parent's bottom edge and enters the child's top
    assert.ok(b.y - (a.y + heightOf(a)) > 12, `${what} runs from the card above`);
  }
});

await c.check('the Org chart has its dashed open role, and Backend engineer waits for Engineering’s wire', () => {
  const dashed = BOARDS['Org chart'].wires.filter(l => l.dash);
  assert.deepStrictEqual(
    dashed.map(l => l.id),
    [wireBetween('Org chart', 'Design', 'Hiring: a second designer').id],
    'only the wire to the open role is dashed',
  );
  const unwired = examples('Org chart').filter(k => !BOARDS['Org chart'].wires.some(l => l.a === k.id || l.b === k.id));
  assert.deepStrictEqual(
    unwired.map(titleOf),
    ['Backend engineer'],
    'the one note with no wire is the one Engineering sends people to draw one to',
  );
  assert.ok(textOf(cardTitled('Org chart', 'Engineering')).includes('Backend engineer'), 'and Engineering names it');
});

await c.check('every Flow chart wire is Flow with an arrowhead at its end', () => {
  const { wires } = BOARDS['Flow chart'];
  assert.strictEqual(wires.length, 8, 'eight wires');
  for (const l of wires) {
    assert.strictEqual(kindOf(l), 'flow', 'a Flow wire');
    assert.strictEqual(arrowOf(l), 'end', 'with an arrowhead at b and none at a');
  }
});

await c.check('the Flow chart has its Yes and No, its dashed optional step and its loop back', () => {
  const { wires } = BOARDS['Flow chart'],
    yes = wireBetween('Flow chart', 'Signal?', 'End'),
    no = wireBetween('Flow chart', 'Signal?', 'Wait a moment'),
    loop = wireBetween('Flow chart', 'Wait a moment', 'Tap Save spot');
  assert.deepStrictEqual(
    wires.filter(l => l.label).map(l => [l.id, l.label]),
    [
      [yes.id, 'Yes'],
      [no.id, 'No'],
      [loop.id, 'Try again'],
    ],
    'Yes and No leave Signal?, and the loop back says Try again',
  );
  assert.deepStrictEqual(
    wires.filter(l => l.dash).map(l => l.id),
    [wireBetween('Flow chart', 'Tap Save spot', 'Add a photo').id],
    'only the wire to the optional step is dashed',
  );
  // the loop goes back: from its end, the other wires lead on to where it starts, so it closes a cycle
  const next = (id: string) => wires.filter(l => l !== loop && l.a === id).map(l => l.b);
  const seen = new Set<string>(),
    queue = [loop.b];
  for (let id = queue.shift(); id !== undefined; id = queue.shift())
    if (!seen.has(id)) {
      seen.add(id);
      queue.push(...next(id));
    }
  assert.ok(seen.has(loop.a), 'Try again leads back to a step that comes before it');
  const signal = cardTitled('Flow chart', 'Signal?');
  assert.strictEqual(wires.filter(l => l.a === signal.id).length, 2, 'Signal? has two ways out');
  const colours = examples('Flow chart').filter(
    k => k.type === 'note' && k.color === (signal.type === 'note' && signal.color),
  );
  assert.deepStrictEqual(colours.map(titleOf), ['Signal?'], 'the decision is the only note in its colour');
  assert.deepStrictEqual(
    examples('Flow chart')
      .filter(k => !wires.some(l => l.a === k.id || l.b === k.id))
      .map(titleOf),
    [],
    'every step has a wire',
  );
});

await c.check('no wire runs under a card it does not join, and no wire’s words sit on a card', () => {
  for (const name of NAMES) {
    const { cards, wires } = BOARDS[name];
    session.board = { id: name, name, cards, wires, tray: [] };
    placeWords();
    const inside = (k: Card, p: { x: number; y: number }) =>
      p.x > k.x && p.x < k.x + k.w && p.y > k.y && p.y < k.y + heightOf(k);
    for (const l of wires) {
      const a = cards.find(k => k.id === l.a),
        b = cards.find(k => k.id === l.b);
      assert.ok(a && b);
      const { p0, c1, p2, pts } = wireGeom(l, a, b);
      // a polyline for an angled wire, else a curve from p0 to p2 through c1, which is a straight line when c1 is between
      const path =
        pts ??
        Array.from({ length: 41 }, (_, i) => i / 40).map(t => ({
          x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c1.x + t ** 2 * p2.x,
          y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c1.y + t ** 2 * p2.y,
        }));
      const along = path.slice(1).flatMap((q, i) => {
        const p = path[i];
        return p
          ? Array.from({ length: 21 }, (_, s) => ({ x: p.x + ((q.x - p.x) * s) / 20, y: p.y + ((q.y - p.y) * s) / 20 }))
          : [];
      });
      for (const k of cards.filter(x => x.id !== l.a && x.id !== l.b))
        assert.ok(
          !along.some(p => inside(k, p)),
          `${name}: ${titleOf(a)} to ${titleOf(b)} runs under ${titleOf(k) || k.type}`,
        );
      const at = l.label ? wordsAt(l) : null;
      if (at)
        for (const k of cards)
          assert.ok(!inside(k, at), `${name}: the words ${l.label} sit on ${titleOf(k) || k.type}`);
    }
  }
});

// The controls on a wire's bar, as src/web/selbar/wireBar.ts spells them: its buttons, the options of its segmented controls, the
// kinds in the Kind menu and the Kind menu's own name, whose first word is what a note calls it.
const BAR = fs.readFileSync(path.join(ROOT, 'src/web/selbar/wireBar.ts'), 'utf8');
const onTheBar = new Set([
  ...[...BAR.matchAll(/\btb\(\s*'[a-z]+',\s*'([^']+)'/g)].map(m => m[1] ?? ''),
  ...[...BAR.matchAll(/\[\s*'(?:flow|hierarchy|plain)',\s*'([^']+)',/g)].map(m => m[1] ?? ''),
  ...[...BAR.matchAll(/\{\s*value: '[a-z]+',\s*text: '([^']+)'/g)].map(m => m[1] ?? ''),
  ...[...BAR.matchAll(/'(Kind) of wire'/g)].map(m => m[1] ?? ''),
]);
// the controls each board's notes teach, which its notes must name
const TEACHES: Record<Name, string[]> = {
  'Org chart': ['Kind', 'Hierarchy', 'Curved', 'Straight', 'Angled', 'Dashed'],
  'Flow chart': ['Kind', 'Flow', 'Dashed', 'Label', 'Flip'],
};
const word = (name: string) => new RegExp(`\\b${name}\\b`);

await c.check('the bar has the controls the notes teach, and the notes name them', () => {
  for (const name of ['Kind', 'Hierarchy', 'Flow', 'Curved', 'Straight', 'Angled', 'Dashed', 'Flip', 'Label'])
    assert.ok(onTheBar.has(name), `wireBar.ts has a control called ${name}: ${[...onTheBar].join(', ')}`);
  for (const name of NAMES) {
    const text = notes(name).map(textOf).join('\n');
    for (const control of TEACHES[name]) assert.ok(word(control).test(text), `${name}: a note names ${control}`);
  }
});

await c.check('no note says to press, pick, choose or try a control the bar does not have', () => {
  const asks = /\b(?:[Pp]ress|[Pp]ick|[Cc]hoose|[Tt]hen|[Tt]ry) ([A-Z][a-z]+)/g;
  for (const name of NAMES)
    for (const k of BOARDS[name].cards.filter(isMyra).concat(notes(name)))
      for (const [, control = ''] of textOf(k).matchAll(asks))
        assert.ok(onTheBar.has(control), `${name}: ${titleOf(k)} says ${control}, which is not on the bar`);
});

const FLOW = BOARDS['Flow chart'];
const stepsOfFlow = examples('Flow chart');
const labelOf = (card: Card) => ('label' in card && typeof card.label === 'string' ? card.label : '');
const bodyOf = (card: Card) => ('body' in card && typeof card.body === 'string' ? card.body : '');
const namesControl = (card: Card) => [...onTheBar].some(control => word(control).test(textOf(card)));

await c.check('every Flow chart step but End has a Label saying who does it, and End has none', () => {
  assert.strictEqual(stepsOfFlow.length, 7, 'seven steps');
  for (const k of stepsOfFlow)
    if (titleOf(k) === 'End') assert.strictEqual(labelOf(k), '', 'End has no Label');
    else
      assert.ok(
        ['You', 'Bog Notes'].includes(labelOf(k)),
        `${titleOf(k)} has a Label of You or Bog Notes: ${labelOf(k)}`,
      );
  assert.strictEqual(labelOf(cardTitled('Flow chart', 'Signal?')), 'Bog Notes', 'the app makes the decision');
  assert.ok(
    stepsOfFlow.some(k => titleOf(k) === 'Start') && stepsOfFlow.some(k => titleOf(k) === 'End'),
    'Start and End',
  );
});

await c.check('one step’s Body says how long it takes, and no step’s Body says how to use a wire', () => {
  const longs = stepsOfFlow.filter(k => /\btakes \d+ (?:minutes?|hours?|days?)\b/.test(bodyOf(k)));
  assert.deepStrictEqual(longs.map(titleOf), ['Wait a moment'], 'only Wait a moment says how long it takes');
  for (const k of stepsOfFlow) assert.ok(!namesControl(k), `${titleOf(k)} names a control of the wire bar`);
});

await c.check('only the side notes and Myra’s how-to name a control, and each is tagged #ignore', () => {
  const tips = notes('Flow chart').filter(isIgnored);
  assert.deepStrictEqual(
    notes('Flow chart').filter(namesControl).map(titleOf).sort(),
    tips.map(titleOf).sort(),
    'the notes that name a control are exactly the tagged ones',
  );
  assert.strictEqual(tips.length, 4, 'the four tips are side notes');
  for (const control of TEACHES['Flow chart'])
    assert.ok(
      tips.some(k => word(control).test(textOf(k))),
      `a tagged note names ${control}`,
    );
  const myra = FLOW.cards.find(isMyra);
  assert.ok(myra && isIgnored(myra), 'Myra’s how-to is tagged #ignore');
  const how = myra ? textOf(myra) : '';
  assert.ok(/Label is who does it, Title what happens, Body the details/.test(how), 'it says how a step is filled in');
  assert.ok(how.includes('#ignore'), 'and that she skips notes tagged #ignore');
});

await c.check('each optional path leads on: the step a dashed wire goes to has a way on and reaches End', () => {
  const dashed = FLOW.wires.filter(l => l.dash);
  assert.ok(dashed.length > 0, 'there is an optional path');
  const end = cardTitled('Flow chart', 'End').id;
  for (const l of dashed) {
    const target = FLOW.cards.find(k => k.id === l.b);
    assert.ok(target && FLOW.wires.some(w => w.a === l.b && !w.dash), 'the step it goes to has a wire on');
    const seen = new Set<string>(),
      queue = [l.b];
    for (let id = queue.shift(); id !== undefined; id = queue.shift())
      if (!seen.has(id)) {
        seen.add(id);
        queue.push(...FLOW.wires.filter(w => w.a === id).map(w => w.b));
      }
    assert.ok(seen.has(end), 'and following the wires on from it reaches End');
  }
  const photo = wireBetween('Flow chart', 'Add a photo', 'Signal?');
  assert.strictEqual(kindOf(photo), 'flow', 'Add a photo goes on to Signal? by a Flow wire');
});

await c.check('a build of the Flow chart as a process is sent the steps and the title, and none of the tips', () => {
  assert.ok(looksLikeProcess(FLOW), 'the board reads as a process');
  const { briefs } = buildBriefs({ ...FLOW, proto: {} }, new Set(), false),
    sent = briefs.map(b => b.id).sort(),
    expected = [...stepsOfFlow, ...FLOW.cards.filter(k => k.type === 'bigTitle')].map(k => k.id).sort();
  assert.deepStrictEqual(sent, expected, 'the seven steps and the title');
  const text = briefs.map(b => b.text).join('\n');
  for (const k of FLOW.cards.filter(isIgnored)) assert.ok(!text.includes(bodyOf(k)), `${titleOf(k)} is not sent`);
  for (const control of ['Kind', 'Dashed', 'Flip', 'Label or', 'double-click'])
    assert.ok(!text.includes(control), `no word of a tip, ${control}, is sent`);
});

c.done();
console.log('WIRE STARTERS OK');
