// Myra can draft a process as swim lanes (#464): her reply's `charts` takes a chart of `lanes`, each a person with their steps,
// and the app draws a section for each lane named for them, all one width and stacked in her order, with the steps in columns
// that follow the flow across the lanes, and the chart's name as a Big title above them with no section round the lot. What
// she draws reads as a process, and as the process kit reads a board it puts each step in its lane's section. On a process
// board the lanes land the same, and a step that is in a lane moves to the lane she names it in. In Node: the plan works on
// a copy of the board's lists. tests/replyLanesAgain.ts has drawing them again, the lanes of a board, plans and Undo, and
// tests/chartLanes.ts the layout.
import './support/nodePage.ts';
import assert from 'node:assert';
import { type BoardBrief, readBoardBrief } from '../src/kit/process/engine/board.ts';
import type { Card } from '../src/shared/model.ts';
import { looksLikeProcess, sitsIn } from '../src/shared/processSeed.ts';
import { session } from '../src/web/core/state.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { readsAsProcess } from '../src/web/repo/start.ts';
import { apart, byTitle, type Lists, lane, noOverlaps, note, planned, wire } from './support/chartPlan.ts';
import { checks } from './support/checks.ts';
import { EMPTY, inLanes, LEAVE, lanesOf, WHO } from './support/laneChart.ts';

const c = checks();

await c.check(
  'four lanes land, each in her order and one width, each step in its person’s lane and wired in order',
  () => {
    const { b } = planned({ cards: [note('x'), note('dup')], tray: [], wires: [] }, LEAVE);
    const lanes = lanesOf(b);
    assert.deepStrictEqual(
      lanes.map(s => s.name),
      ['Employee', 'Manager', 'HR', 'Director'],
      'a section for each person, in the order she gave them',
    );
    assert.strictEqual(new Set(lanes.map(s => s.w)).size, 1, 'one width');
    assert.strictEqual(new Set(lanes.map(s => s.x)).size, 1, 'one left edge');
    lanes.forEach((s, i) => {
      const next = lanes[i + 1];
      if (next)
        assert.strictEqual(
          next.y,
          s.y + s.h + 30,
          `${next.name} is 30 px under ${s.name}, as the Swim lanes starter has it`,
        );
      assert.strictEqual(s.r, 0, 'a lane is not tilted');
    });
    assert.deepStrictEqual(
      lanes.map(s => s.color),
      ['sky', 'butter', 'mint', 'lilac'],
      'in the starter’s colours',
    );
    assert.deepStrictEqual(
      b.cards.slice(0, 4),
      lanes,
      'first in the stack, in the order they were drawn, so each is behind the steps it holds',
    );
    for (const [title, who] of WHO)
      assert.deepStrictEqual(
        inLanes(b, title).map(s => s.name),
        [who],
        `${title} sits in the ${who} lane and in no other`,
      );
    for (const s of lanes) {
      const held = b.cards.filter(k => k.type === 'note' && sitsIn(s, k)).map(k => (k.type === 'note' ? k.title : ''));
      assert.deepStrictEqual(
        held.toSorted(),
        WHO.filter(([, who]) => who === s.name)
          .map(([t]) => t)
          .toSorted(),
        `the ${s.name} lane holds its own steps and nothing else`,
      );
    }
    const steps = WHO.map(([t]) => byTitle(b, t));
    noOverlaps(steps);
    const there = b.cards.filter(k => k.id === 'x' || k.id === 'dup');
    assert.ok(
      there.every(k => apart(k, lanes[0] ?? k) && lanes.every(s => apart(k, s))),
      'the lanes are clear of the cards that were there',
    );
    assert.strictEqual(b.wires.length, 6, 'every wire she drew is there');
    for (const w of b.wires) {
      const a = b.cards.find(k => k.id === w.a),
        z = b.cards.find(k => k.id === w.b);
      assert.ok(a && z && z.x >= a.x + a.w, 'a wire goes on to the right of the step it leaves');
      assert.strictEqual(w.kind, 'flow');
    }
    assert.deepStrictEqual(
      b.wires.filter(w => w.label).map(w => w.label),
      ['10 days or under', 'over 10 days'],
      'words only where the way splits',
    );
    const ask = byTitle(b, 'Ask for leave'),
      approve = byTitle(b, 'Approve the request');
    assert.ok(
      approve.x > ask.x && inLanes(b, 'Approve the request')[0] !== inLanes(b, 'Ask for leave')[0],
      'a handoff',
    );
    assert.ok(
      byTitle(b, 'Record the leave').x > byTitle(b, 'Approve long leave').x,
      'the Director’s step is before HR’s',
    );
  },
);

await c.check(
  'the chart’s name is a Big title above the lanes, level with them, and no section goes round the lot',
  () => {
    const { b } = planned(EMPTY, LEAVE);
    const lanes = lanesOf(b);
    assert.strictEqual(lanes.length, 4, 'a section for each lane and none for the chart');
    const titles = b.cards.filter((k): k is Card & { type: 'bigTitle' } => k.type === 'bigTitle');
    assert.strictEqual(titles.length, 1);
    const [title] = titles;
    assert.strictEqual(title?.text, 'Leave request');
    assert.strictEqual(title?.x, lanes[0]?.x, 'level with the left edge of the lanes');
    assert.strictEqual(
      (title?.y ?? 0) + 100,
      lanes[0]?.y,
      'the distance above them the Swim lanes starter keeps, a little more',
    );
    assert.ok(title && lanes.every(s => apart(title, s)), 'clear of the lanes');
    const unnamed = planned(EMPTY, { ...LEAVE, charts: [{ ...LEAVE.charts[0], name: undefined }] }).b;
    assert.strictEqual(unnamed.cards.filter(k => k.type === 'bigTitle').length, 0, 'with no name there is no title');
    assert.strictEqual(lanesOf(unnamed).length, 4, 'and still the four lanes');
  },
);

await c.check(
  'what she draws reads as a process, and the process kit’s reading puts each step in its lane’s section',
  () => {
    const { b } = planned(EMPTY, LEAVE);
    assert.ok(looksLikeProcess(b), 'the board reads as a process');
    session.board = { id: 'leave', name: 'Leave', cards: b.cards, wires: b.wires, tray: [] };
    assert.ok(
      readsAsProcess(lanesOf(b)),
      'the lanes alone, with what sits in them, read as one, as Prototype this brings them',
    );
    const { briefs } = buildBriefs({ cards: b.cards, wires: b.wires, proto: {} }, new Set(), false);
    const read = readBoardBrief({ v: 1, cards: briefs.map(k => JSON.parse(k.text)) });
    assert.ok(read, 'the kit reads the board as a build is sent it');
    const holder = (id: string | undefined): BoardBrief['cards'][number] | undefined =>
      read.cards.find(k => k.id === id);
    for (const [title, who] of WHO) {
      const found: BoardBrief['cards'][number] | undefined = read.cards.find(k => k.title === title);
      assert.strictEqual(holder(found?.in)?.type, 'section', `${title} is in a section`);
      assert.strictEqual(holder(found?.in)?.name, who, `${title} is in ${who}'s`);
    }
    assert.deepStrictEqual(
      read.cards.filter(k => k.type === 'section').map(k => k.name),
      ['Employee', 'Manager', 'HR', 'Director'],
      'the four lanes, each a person',
    );
    const wired = read.cards.find(k => k.title === 'Approve the request')?.wires ?? [];
    assert.deepStrictEqual(
      wired.map(w => [w.kind, w.label]),
      [
        ['flow', '10 days or under'],
        ['flow', 'over 10 days'],
      ],
      'with the way splitting as she wired it',
    );
  },
);

await c.check(
  'on a process board the lanes land the same, and a step already in a lane moves to the lane she names',
  () => {
    const same = planned(EMPTY, LEAVE, { process: true }).b;
    assert.deepStrictEqual(
      lanesOf(same).map(s => s.name),
      ['Employee', 'Manager', 'HR', 'Director'],
      'a section for each person',
    );
    for (const [title, who] of WHO)
      assert.deepStrictEqual(
        inLanes(same, title).map(s => s.name),
        [who],
      );
    assert.strictEqual(same.cards.filter(k => k.type === 'bigTitle').length, 1, 'with a Big title');
    const board: Lists = {
      cards: [
        lane('Finance', 1000, 0, 400, 300),
        note('paid', 1050, 100),
        note('audit', 1200, 100),
        note('claim', 100, 500),
      ],
      tray: [],
      wires: [wire('w1', 'claim', 'paid')],
    };
    const { b } = planned(
      board,
      { charts: [{ shape: 'lanes', lanes: [{ name: 'Employee', cards: ['claim', 'paid'] }] }] },
      { process: true },
    );
    const employee = lanesOf(b).find(s => s.name === 'Employee');
    assert.ok(employee, 'a lane for the one she names');
    assert.ok(sitsIn(employee, byTitle(b, 'paid')), 'the step that was in Finance’s lane is now in Employee’s');
    const finance = b.cards.find(k => k.id === 'Finance');
    assert.ok(finance && !sitsIn(finance, byTitle(b, 'paid')), 'and no longer in the one it was in');
    const flowed = planned(board, { charts: [{ shape: 'flow', cards: ['claim', 'paid'] }] }, { process: true }).b;
    assert.deepStrictEqual(
      [byTitle(flowed, 'paid').x, byTitle(flowed, 'paid').y],
      [1050, 100],
      'a flow leaves it in its lane',
    );
  },
);

c.done();
console.log('REPLY LANES OK');
