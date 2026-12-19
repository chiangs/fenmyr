// The Swim lanes starter is an expense claim drawn as a process: three lanes, each a section named for who does the work,
// the steps in the lane of whoever does them and wired in order. So every step sits in exactly one lane and each lane holds
// one, the lanes are one width and stacked clear of each other, the board reads as a process (whole, and as Prototype this
// brings it, from the lanes alone) and a build is sent the steps with the lane each is in and none of the side notes, which
// are tagged #ignore and sit in no lane. Every step is reached from Start along Flow wires, a wire crosses from lane to lane
// as a handoff, the way splits once and its two wires alone carry words, and one wire is dashed to a step that can be
// skipped. Each side note teaches one idea, and the controls they name are on the wire bar or the selection bar. In Node:
// the board is built by the page's own `TEMPLATES`, on a page from tests/support/nodePage.ts, and the picker's rows come
// from `templateEntries`. tests/starterNotes.ts shows every note whole in the app, and tests/wireStarters.ts holds the
// picker's other two rows.
import './support/nodePage.ts';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { isIgnored } from '../src/shared/ignoreTag.ts';
import type { Card, CardOf } from '../src/shared/model.ts';
import { looksLikeProcess, sitsIn } from '../src/shared/processSeed.ts';
import { arrowOf } from '../src/shared/wireArrow.ts';
import { kindOf } from '../src/shared/wireKind.ts';
import { wireGeom } from '../src/web/canvas/wires.ts';
import { wordsAt } from '../src/web/canvas/wireWords.ts';
import { session } from '../src/web/core/state.ts';
import { iconOf, templateEntries } from '../src/web/features/templateList.ts';
import { TEMPLATES } from '../src/web/model/boards.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { readsAsProcess, withSections } from '../src/web/repo/start.ts';
import { checks } from './support/checks.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const c = checks();

const make = () => {
  const starter = TEMPLATES['Swim lanes'];
  assert.ok(starter, 'Swim lanes is a starter');
  const { cards, wires = [] } = starter();
  return { cards, wires };
};
const BOARD = make();
const { cards, wires } = BOARD;

const isSection = (k: Card): k is CardOf<'section'> => k.type === 'section';
const lanes = cards.filter(isSection);
const notes = cards.filter(k => k.type === 'note');
const tips = notes.filter(isIgnored);
const steps = notes.filter(k => !isIgnored(k));
const title = (k: Card) => ('title' in k && typeof k.title === 'string' ? k.title : '');
const body = (k: Card) => ('body' in k && typeof k.body === 'string' ? k.body : '');
const text = (k: Card) => `${title(k)}\n${body(k)}`;
const step = (name: string) => {
  const found = steps.find(k => title(k) === name);
  assert.ok(found, `there is a step called ${name}`);
  return found;
};
const laneOf = (k: Card) => lanes.filter(s => sitsIn(s, k));
const nameOfLane = (k: Card) => laneOf(k)[0]?.name;
const wireBetween = (from: string, to: string) => {
  const a = step(from).id,
    b = step(to).id,
    found = wires.find(l => l.a === a && l.b === b);
  assert.ok(found, `there is a wire from ${from} to ${to}`);
  return found;
};
// the steps a step's wires lead to
const reach = (from: string) => {
  const seen = new Set<string>(),
    queue = [from];
  for (let id = queue.shift(); id !== undefined; id = queue.shift())
    if (!seen.has(id)) {
      seen.add(id);
      queue.push(...wires.filter(l => l.a === id).map(l => l.b));
    }
  return seen;
};

await c.check(
  'the picker lists Swim lanes last under Map, a starter that opens a new board, with an icon that exists',
  () => {
    const map = templateEntries().filter(e => e.group === 'Map');
    assert.deepStrictEqual(
      map.map(e => [e.name, e.kind, e.opens]).slice(-1),
      [['Swim lanes', 'starter', 'new']],
      'Swim lanes is the last of Map',
    );
    assert.strictEqual(map.at(-2)?.name, 'Flow chart', 'right after the Flow chart');
    const known: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/host/icon-names.json'), 'utf8'));
    assert.ok(Array.isArray(known), 'icon-names.json lists the icons');
    const row = map.at(-1);
    assert.ok(row && known.includes(iconOf(row)), `its icon is in the set: ${row ? iconOf(row) : ''}`);
    assert.ok(row && /\bwho\b/i.test(row.line) && /\blane\b/.test(row.line), `its line says what it is: ${row?.line}`);
  },
);

await c.check('the lanes are Employee, Manager and Finance, one width, stacked with none touching another', () => {
  assert.deepStrictEqual(
    lanes.map(s => s.name),
    ['Employee', 'Manager', 'Finance'],
    'three lanes named for who does the work, top to bottom',
  );
  assert.strictEqual(new Set(lanes.map(s => s.w)).size, 1, 'every lane has the same width');
  assert.strictEqual(new Set(lanes.map(s => s.x)).size, 1, 'and the same left edge');
  lanes.forEach((s, i) => {
    const next = lanes[i + 1];
    if (next) assert.ok(next.y >= s.y + s.h, `${next.name} starts under ${s.name}, not across it`);
  });
  for (const s of lanes) assert.strictEqual(s.r, 0, `${s.name} is not tilted`);
});

await c.check('every step sits in exactly one lane, and each lane holds at least one', () => {
  assert.ok(steps.length >= 6 && steps.length <= 8, `${steps.length} steps, about six or seven`);
  for (const k of steps) assert.strictEqual(laneOf(k).length, 1, `${title(k)} sits in exactly one lane`);
  for (const s of lanes)
    assert.ok(
      steps.some(k => laneOf(k)[0]?.id === s.id),
      `${s.name} holds a step`,
    );
  assert.deepStrictEqual(
    steps.map(k => [title(k), nameOfLane(k)]),
    [
      ['Start', 'Employee'],
      ['Submit the claim', 'Employee'],
      ['Approve the claim', 'Manager'],
      ['Check the receipts', 'Finance'],
      ['Pay the claim', 'Finance'],
      ['Send a payment note', 'Finance'],
      ['End', 'Employee'],
    ],
    'each step is in the lane of whoever does it',
  );
  // the steps are in columns by their order, so no wire runs back to the left, and the one that goes straight up is
  // the payment note's, which shares End's column
  for (const l of wires) {
    const a = cards.find(k => k.id === l.a),
      b = cards.find(k => k.id === l.b);
    assert.ok(a && b && b.x >= a.x, `${a ? title(a) : ''} to ${b ? title(b) : ''} does not run back`);
  }
  assert.deepStrictEqual(
    wires.filter(l => cards.find(k => k.id === l.a)?.x === cards.find(k => k.id === l.b)?.x).map(l => l.id),
    [wireBetween('Send a payment note', 'End').id],
    'only the payment note’s wire to End does not move on to the right',
  );
});

await c.check('the side notes are tagged #ignore and sit in no lane, and no step is tagged', () => {
  assert.strictEqual(tips.length, 5, 'five side notes');
  for (const k of tips) assert.strictEqual(laneOf(k).length, 0, `${title(k)} sits in no lane`);
  for (const k of steps) assert.ok(!isIgnored(k), `${title(k)} is not tagged`);
  const outside = cards.filter(k => !isSection(k) && laneOf(k).length === 0).map(k => k.id),
    heading = cards.filter(k => k.type === 'bigTitle').map(k => k.id);
  assert.deepStrictEqual(
    outside.sort(),
    [...heading, ...tips.map(k => k.id)].sort(),
    'only the big title and the side notes are outside the lanes',
  );
});

await c.check(
  'a step is filled in as a build reads it: the lane says who, its Title what happens, its Body how long',
  () => {
    for (const k of steps) {
      assert.ok(!('label' in k && k.label), `${title(k)} has no Label, since its lane says who does it`);
      assert.ok(title(k).length > 0 && body(k).length > 0, `${title(k)} has a Title and a Body`);
    }
    const timed = steps.filter(k => /\btakes \d+ (?:minutes?|hours?|days?)\b/.test(body(k))).map(title);
    assert.deepStrictEqual(
      timed,
      ['Submit the claim', 'Approve the claim', 'Check the receipts', 'Pay the claim', 'Send a payment note'],
      'every step with work in it says how long it takes, and Start and End say nothing of time',
    );
    assert.deepStrictEqual(
      steps.filter(k => title(k) === 'Start' || title(k) === 'End').map(title),
      ['Start', 'End'],
      'there is a Start and an End',
    );
  },
);

await c.check(
  'every wire is Flow with an arrowhead at its end, and every step is reached from Start and reaches End',
  () => {
    assert.strictEqual(wires.length, 8, 'eight wires');
    for (const l of wires) {
      assert.strictEqual(kindOf(l), 'flow', 'a Flow wire');
      assert.strictEqual(arrowOf(l), 'end', 'with an arrowhead at b and none at a');
    }
    const fromStart = reach(step('Start').id);
    for (const k of steps) {
      assert.ok(fromStart.has(k.id), `${title(k)} is reached from Start`);
      assert.ok(reach(k.id).has(step('End').id), `${title(k)} reaches End`);
    }
    assert.ok(!wires.some(l => l.a === step('End').id), 'nothing leaves End');
    assert.ok(!wires.some(l => l.b === step('Start').id), 'nothing leads into Start');
  },
);

await c.check(
  'a handoff is a wire that crosses from one lane to another, and Submit the claim hands over to Manager',
  () => {
    const handoffs = wires.filter(l => {
      const a = cards.find(k => k.id === l.a),
        b = cards.find(k => k.id === l.b);
      return a && b && nameOfLane(a) !== nameOfLane(b);
    });
    assert.ok(handoffs.length >= 1, 'at least one wire crosses lanes');
    assert.ok(handoffs.includes(wireBetween('Submit the claim', 'Approve the claim')), 'the claim goes to the manager');
    assert.ok(
      wires.some(l => !handoffs.includes(l)),
      'and some wires stay inside a lane',
    );
  },
);

await c.check('the way splits once, and its two wires alone carry words', () => {
  const approve = step('Approve the claim'),
    out = wires.filter(l => l.a === approve.id);
  assert.strictEqual(out.length, 2, 'Approve the claim has two ways on');
  assert.deepStrictEqual(
    wires.filter(l => l.label).map(l => [l.id, l.label]),
    [
      [wireBetween('Approve the claim', 'Check the receipts').id, 'over £1,000'],
      [wireBetween('Approve the claim', 'Pay the claim').id, 'up to £1,000'],
    ],
    'over £1,000 goes to the receipts and up to £1,000 straight to payment, and no other wire has words',
  );
  assert.deepStrictEqual(
    steps.filter(k => wires.filter(l => l.a === k.id).length > 1).map(title),
    ['Approve the claim', 'Pay the claim'],
    'the only steps with two wires out are the split and the step before the optional one',
  );
});

await c.check('one wire is dashed, to a step that can be skipped and that has a way on to End', () => {
  const dashed = wires.filter(l => l.dash);
  assert.deepStrictEqual(
    dashed.map(l => l.id),
    [wireBetween('Pay the claim', 'Send a payment note').id],
    'only the wire to the payment note is dashed',
  );
  const optional = step('Send a payment note');
  assert.ok(
    wires.some(l => l.a === optional.id && !l.dash),
    'the payment note has a wire on',
  );
  assert.ok(reach(optional.id).has(step('End').id), 'which reaches End');
  const pay = step('Pay the claim'),
    skip = wires.find(l => l.a === pay.id && l.b === step('End').id);
  assert.ok(skip && !skip.dash, 'and skipping it goes from Pay the claim to End by a wire that is not dashed');
});

await c.check('it reads as a process, as a whole and from the lanes picked as Prototype this brings it', () => {
  assert.ok(looksLikeProcess(BOARD), 'the board reads as a process');
  session.board = { id: 'lanes', name: 'Swim lanes', cards, wires, tray: [] };
  assert.ok(readsAsProcess(lanes), 'the three lanes alone, with what sits in them, read as a process');
  assert.deepStrictEqual(
    withSections(lanes)
      .map(k => k.id)
      .sort(),
    [...lanes, ...steps].map(k => k.id).sort(),
    'and Prototype this brings the lanes and their steps and none of the side notes',
  );
});

await c.check(
  'a build is sent the title, the lanes and the steps, each step in its lane, and none of the side notes',
  () => {
    const { briefs, skipped } = buildBriefs({ ...BOARD, proto: {} }, new Set(), false),
      sent = briefs.map(b => b.id).sort(),
      expected = [...steps, ...lanes, ...cards.filter(k => k.type === 'bigTitle')].map(k => k.id).sort();
    assert.deepStrictEqual(sent, expected, 'the seven steps, the three lanes and the title');
    assert.strictEqual(skipped, tips.length, 'and it says it skipped the five side notes');
    const read = (id: string): Record<string, unknown> => {
      const parsed: unknown = JSON.parse(briefs.find(b => b.id === id)?.text ?? 'null');
      assert.ok(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed), 'a brief is an object');
      return { ...parsed };
    };
    for (const k of steps) {
      const lane = laneOf(k)[0];
      assert.strictEqual(read(k.id).in, lane?.id, `${title(k)} is sent as in ${lane?.name}`);
    }
    for (const s of lanes) assert.strictEqual(read(s.id).name, s.name, `${s.name} is sent with its name`);
    const all = briefs.map(b => b.text).join('\n');
    assert.ok(all.includes('"label":"over £1,000"') && all.includes('"label":"up to £1,000"'), 'the split’s words');
    assert.ok(all.includes('"optional":true'), 'and the optional wire');
    for (const k of tips) assert.ok(!all.includes(body(k)), `${title(k)} is not sent`);
  },
);

await c.check('no card overlaps another, and no wire runs under a card it does not join', () => {
  const held = cards.filter(k => !isSection(k));
  held.forEach((a, i) => {
    for (const b of held.slice(i + 1))
      assert.ok(
        a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h,
        `${title(a) || a.type} and ${title(b) || b.type} overlap`,
      );
  });
  for (const k of held.filter(k => k.type === 'bigTitle' || isIgnored(k)))
    for (const s of lanes)
      assert.ok(k.y + k.h <= s.y || k.y >= s.y + s.h, `${title(k) || k.type} sits clear of ${s.name}`);
  session.board = { id: 'lanes', name: 'Swim lanes', cards, wires, tray: [] };
  const inside = (k: Card, p: { x: number; y: number }, pad = 0) =>
    p.x > k.x - pad && p.x < k.x + k.w + pad && p.y > k.y - pad && p.y < k.y + k.h + pad;
  for (const l of wires) {
    const a = cards.find(k => k.id === l.a),
      b = cards.find(k => k.id === l.b);
    assert.ok(a && b);
    const { p0, c1, p2 } = wireGeom(l, a, b),
      along = Array.from({ length: 81 }, (_, i) => i / 80).map(t => ({
        x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c1.x + t ** 2 * p2.x,
        y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c1.y + t ** 2 * p2.y,
      }));
    for (const k of held.filter(x => x.id !== l.a && x.id !== l.b))
      assert.ok(!along.some(p => inside(k, p)), `${title(a)} to ${title(b)} runs under ${title(k) || k.type}`);
    const at = l.label ? wordsAt(l) : null;
    if (at) {
      // the words are a pill about 100 px wide and 24 tall round their middle
      const words = { x: at.x - 50, y: at.y - 12, w: 100, h: 24 };
      for (const k of held)
        assert.ok(
          words.x >= k.x + k.w || k.x >= words.x + words.w || words.y >= k.y + k.h || k.y >= words.y + words.h,
          `the words ${l.label} sit on ${title(k) || k.type}`,
        );
    }
  }
});

// The controls the bars have, as their sources spell them: the wire bar's buttons, and the selection bar's text buttons,
// which is where Prototype this is.
const BAR = fs.readFileSync(path.join(ROOT, 'src/web/selbar/wireBar.ts'), 'utf8');
const SELBAR = fs.readFileSync(path.join(ROOT, 'src/web/selbar/end.ts'), 'utf8');
const onTheBar = new Set([
  ...[...BAR.matchAll(/\btb\(\s*'[a-z]+',\s*'([^']+)'/g)].map(m => m[1] ?? ''),
  ...[...SELBAR.matchAll(/>([A-Z][^<>]*)<\/button>/g)].map(m => m[1] ?? ''),
]);
const pressed = (k: Card) => [...text(k).matchAll(/\b[Pp]ress ([A-Z][a-z]+(?: this)?)/g)].map(m => m[1] ?? '');

await c.check('each side note teaches one idea, and a control it tells you to press is on a bar', () => {
  assert.deepStrictEqual(
    tips.map(title),
    [
      'A lane is who does the work',
      'A handoff crosses lanes',
      'Words where the way splits',
      'Dashed means optional',
      'Make it run',
    ],
    'a lane, a handoff, words where the way splits, dashed, and running it',
  );
  for (const control of ['Label', 'Dashed', 'Prototype this'])
    assert.ok(onTheBar.has(control), `a bar has a control called ${control}: ${[...onTheBar].join(', ')}`);
  for (const k of tips) for (const control of pressed(k)) assert.ok(onTheBar.has(control), `${title(k)}: ${control}`);
  // each control is named by the one note that teaches it
  for (const [control, note] of [
    ['Label', 'Words where the way splits'],
    ['Dashed', 'Dashed means optional'],
    ['Prototype this', 'Make it run'],
  ] as const)
    assert.deepStrictEqual(
      tips.filter(k => pressed(k).includes(control)).map(title),
      [note],
      `only ${note} says to press ${control}`,
    );
  for (const k of steps) assert.ok(!/\bpress\b|Dashed|Prototype this/i.test(text(k)), `${title(k)} teaches no control`);
});

await c.check(
  'the words are plain: no side note speaks as Myra, and it names the steps and lanes that are there',
  () => {
    for (const k of cards.filter(k => k.type === 'note'))
      assert.ok(!/\bI\b|I’ll|I’m|✦/.test(text(k)), `${title(k)} does not speak as Myra`);
    assert.ok(!cards.some(k => k.type === 'note' && k.myra), 'there is no how-to from Myra');
    const all = tips.map(text).join('\n'),
      onTheBoard = [...steps.map(title), ...lanes.map(s => s.name)];
    for (const name of ['Submit the claim', 'Approve the claim', 'Employee', 'Manager']) {
      assert.ok(all.includes(name), `a side note names ${name}`);
      assert.ok(onTheBoard.includes(name), `and ${name} is a step or a lane on the board`);
    }
  },
);

await c.check('every card and wire has an id of its own, and a second board made from it has others', () => {
  const here = new Set(cards.map(k => k.id));
  assert.strictEqual(here.size, cards.length, 'every card has an id of its own');
  assert.strictEqual(new Set(wires.map(l => l.id)).size, wires.length, 'every wire has an id of its own');
  for (const l of wires) assert.ok(here.has(l.a) && here.has(l.b) && l.a !== l.b, 'a wire joins two cards');
  const again = make();
  assert.ok(!again.cards.some(k => here.has(k.id)), 'a second board has ids of its own');
  assert.ok(!again.wires.some(l => wires.some(w => w.id === l.id)), 'and so do its wires');
});

c.done();
console.log('LANE STARTER OK');
