// What swim lanes leave behind, and where they go (#464): sections that framed or grouped a chart's cards before and are none
// of its lanes now (a flow's section, a lane that was renamed or dropped) go in the same plan, so the process kit reads
// exactly the lanes' people and each step in one section, and one Undo brings them back; and new lanes never land over a
// person's own section. In Node: the plan works on a copy of the board's lists.
import './support/nodePage.ts';
import assert from 'node:assert';
import { readBoardBrief } from '../src/kit/process/engine/board.ts';
import { asksFirst, weigh } from '../src/shared/askFirst.ts';
import { summaryLines } from '../src/shared/changeSummary.ts';
import { changeSet, listsOf, recordOf } from '../src/shared/changes.ts';
import { sitsIn } from '../src/shared/processSeed.ts';
import { planDo, planUndo } from '../src/shared/replyUndo.ts';
import { session } from '../src/web/core/state.ts';
import { namedIn } from '../src/web/myra/plan.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { apart, byTitle, type Lists, lane, note, planned, sections, wire } from './support/chartPlan.ts';
import { checks } from './support/checks.ts';
import { EMPTY, inLanes, LEAVE, lanesOf, WHO } from './support/laneChart.ts';

const c = checks();

// who the process kit reads on a board as a build is sent it, and whose section each step is in
const kitReads = (b: Lists) => {
  session.board = { id: 'x', name: 'x', cards: b.cards, wires: b.wires, tray: [] };
  const { briefs } = buildBriefs({ cards: b.cards, wires: b.wires, proto: {} }, new Set(), false);
  const read = readBoardBrief({ v: 1, cards: briefs.map(k => JSON.parse(k.text)) });
  assert.ok(read, 'the kit reads the board');
  const name = (id: string | undefined) => read.cards.find(k => k.id === id)?.name;
  return {
    people: read.cards.filter(k => k.type === 'section').map(k => k.name),
    steps: read.cards.filter(k => k.type === 'note').map(k => [String(k.title), name(k.in)] as const),
  };
};

const PEOPLE = ['Employee', 'Manager', 'HR', 'Director'];
const lanesOfLeave = (b: Lists, names: Record<string, string> = {}, drop: string[] = []) => {
  const id = (t: string) => byTitle(b, t).id;
  const named = (who: string) => names[who] ?? who;
  return {
    charts: [
      {
        shape: 'lanes',
        name: 'Leave request',
        lanes: [
          { name: named('Employee'), cards: [id('Start'), id('Ask for leave')] },
          {
            name: named('Manager'),
            cards: [id('Approve the request'), ...(drop.includes('Director') ? [id('Approve long leave')] : [])],
          },
          { name: named('HR'), cards: [id('Record the leave'), id('End')] },
          ...(drop.includes('Director') ? [] : [{ name: named('Director'), cards: [id('Approve long leave')] }]),
        ],
      },
    ],
  };
};
// every step in one lane and the kit reading exactly these people with each step in its person's section
const readsAs = (b: Lists, people: string[], who: (title: string) => string) => {
  assert.deepStrictEqual(
    lanesOf(b)
      .map(s => s.name)
      .toSorted(),
    people.toSorted(),
    'a section for each person and no other',
  );
  for (const [title] of WHO) {
    assert.deepStrictEqual(
      inLanes(b, title).map(s => s.name),
      [who(title)],
      `${title} is in one section, ${who(title)}'s`,
    );
  }
  const kit = kitReads(b);
  assert.deepStrictEqual(kit.people.toSorted(), people.toSorted(), 'the kit reads exactly these people');
  assert.deepStrictEqual(
    kit.steps.toSorted((p, q) => p[0].localeCompare(q[0])),
    WHO.map(([title]) => [title, who(title)] as const).toSorted((p, q) => p[0].localeCompare(q[0])),
    'and each step in its person’s section',
  );
};
const whoIs =
  (names: Record<string, string> = {}, moved: Record<string, string> = {}) =>
  (title: string) => {
    const who = moved[title] ?? WHO.find(([t]) => t === title)?.[1] ?? '';
    return names[who] ?? who;
  };

await c.check('lanes drawn over a flow take the flow’s section away, and one Undo brings it back', () => {
  const flow = planned(EMPTY, {
    ...LEAVE,
    charts: [{ shape: 'flow', name: 'Leave request', cards: LEAVE.add.map(s => s.key) }],
  }).b;
  assert.deepStrictEqual(
    sections(flow).map(s => s.name),
    ['Leave request'],
    'a flow is framed in a section of its name',
  );
  const { b } = planned(flow, lanesOfLeave(flow));
  readsAs(b, PEOPLE, whoIs());
  const process = planned(flow, lanesOfLeave(flow), { process: true }).b;
  readsAs(process, PEOPLE, whoIs());

  const board = listsOf(flow),
    plan = planned(board, lanesOfLeave(flow)),
    record = recordOf(listsOf(board), plan.b),
    done = planDo(record, board, new Set()),
    back = planUndo(record, done.lists, new Set());
  assert.ok(
    done.lists.cards.every(k => k.id !== sections(flow)[0]?.id),
    'Do it takes the old section off',
  );
  assert.deepStrictEqual(back.lists.cards, board.cards, 'and Undo has the board as it was');
  assert.deepStrictEqual(back.lists.wires, board.wires);
});

await c.check('a lane renamed leaves no section of its old name under the new one', () => {
  const first = planned(EMPTY, LEAVE).b;
  const { b } = planned(first, lanesOfLeave(first, { HR: 'People team' }));
  readsAs(b, ['Employee', 'Manager', 'People team', 'Director'], whoIs({ HR: 'People team' }));
});

await c.check('a lane dropped, its step moved to another, leaves no section of the old lane', () => {
  const first = planned(EMPTY, LEAVE).b;
  const { b } = planned(first, lanesOfLeave(first, {}, ['Director']));
  readsAs(b, ['Employee', 'Manager', 'HR'], whoIs({}, { 'Approve long leave': 'Manager' }));
});

await c.check('a section that holds more than the chart’s cards, or is locked, stays', () => {
  const first = planned(EMPTY, LEAVE).b;
  const hr = lanesOf(first).find(s => s.name === 'HR');
  assert.ok(hr, 'there is an HR lane');
  const withOwn = { ...first, cards: [...first.cards, { ...note('mine', hr.x + 40, hr.y + 40) }] };
  const kept = planned(withOwn, lanesOfLeave(first, { HR: 'People team' })).b;
  assert.ok(
    kept.cards.some(k => k.id === hr.id),
    'the HR lane that holds a note of theirs is theirs',
  );
  const locked = { ...first, cards: first.cards.map(k => (k.id === hr.id ? { ...k, locked: true } : k)) };
  assert.ok(
    planned(locked, lanesOfLeave(first, { HR: 'People team' })).b.cards.some(k => k.id === hr.id),
    'a locked one stays',
  );
});

// the board with a flow drawn on it, the section round the flow, and what to add to it of the person's
const flowed = () => {
  const flow = planned(EMPTY, {
    ...LEAVE,
    charts: [{ shape: 'flow', name: 'Leave request', cards: LEAVE.add.map(s => s.key) }],
  }).b;
  const [frame] = sections(flow);
  assert.ok(frame, 'a flow is framed in a section');
  return { flow, frame };
};

await c.check('a wire the person drew to the old section keeps the section, and the wire', () => {
  const { flow, frame } = flowed();
  const own: Lists = {
    ...flow,
    cards: [...flow.cards, note('policy', frame.x - 400, frame.y)],
    wires: [...flow.wires, wire('mine', 'policy', frame.id)],
  };
  const plan = planned(own, lanesOfLeave(own)),
    record = recordOf(listsOf(own), plan.b),
    set = changeSet(record, { named: namedIn(plan.reply), skipped: [] });
  assert.ok(
    plan.b.cards.some(k => k.id === frame.id),
    'the section a wire of theirs goes to is theirs',
  );
  assert.ok(
    plan.b.wires.some(w => w.id === 'mine'),
    'and their wire is there',
  );
  assert.deepStrictEqual(set.removed, [], 'and the plan removes no card');
  assert.ok(!summaryLines(record, set).some(l => l.includes('removed')), 'so it does not say it removes one');
});

await c.check('a card the person hid in Layers still holds its section', () => {
  const { flow, frame } = flowed();
  const own: Lists = { ...flow, cards: [...flow.cards, { ...note('hid', frame.x + 20, frame.y + 20), hidden: true }] };
  const { b } = planned(own, lanesOfLeave(own));
  const kept = sections(b).find(k => k.id === frame.id);
  assert.ok(kept, 'the section a card of theirs is in, hidden or not, is theirs');
  assert.strictEqual(kept.name, 'Leave request', 'with its name');
  assert.ok(
    b.cards.some(k => k.id === 'hid'),
    'and so is the card',
  );
});

await c.check(
  'a person’s section round some of the steps goes with the flow’s section round it, and the plan names both',
  () => {
    const { flow, frame } = flowed();
    const start = byTitle(flow, 'Start');
    const phase = lane('Phase 1', start.x - 10, start.y - 10, 600, 170);
    const own: Lists = { ...flow, cards: [phase, ...flow.cards] };
    assert.ok(sitsIn(frame, start) && sitsIn(phase, start), 'Start is in both');
    const plan = planned(own, lanesOfLeave(own)),
      record = recordOf(listsOf(own), plan.b),
      set = changeSet(record, { named: namedIn(plan.reply), skipped: [] });
    readsAs(plan.b, PEOPLE, whoIs());
    assert.deepStrictEqual(set.removed.toSorted(), [frame.id, 'Phase 1'].toSorted(), 'both sections go, and no other');
    assert.ok(
      summaryLines(record, set).some(l => /^− 2 sections removed, “.+” and “.+”$/.test(l)),
      'and her summary says which',
    );
    const locked = { ...own, cards: own.cards.map(k => (k.id === 'Phase 1' ? { ...k, locked: true } : k)) };
    const kept = planned(locked, lanesOfLeave(own)).b;
    assert.ok(
      ['Phase 1', frame.id].every(id => kept.cards.some(k => k.id === id)),
      'one they locked stays, and the section that holds it',
    );
  },
);

await c.check(
  'a person’s own section that is left with only the steps the chart moves out goes too, and the plan asks first',
  () => {
    const board: Lists = {
      cards: [lane('Finance', 1000, 0, 400, 300), note('paid', 1050, 100), note('claim', 100, 500)],
      tray: [],
      wires: [wire('w1', 'claim', 'paid')],
    };
    const json = { charts: [{ shape: 'lanes', lanes: [{ name: 'Employee', cards: ['claim', 'paid'] }] }] };
    const plan = planned(board, json, { process: true });
    assert.ok(
      !plan.b.cards.some(k => k.id === 'Finance'),
      'Finance holds nothing now, and is not left as a person with no steps',
    );
    const record = recordOf(listsOf(board), plan.b),
      set = changeSet(record, { named: namedIn(plan.reply), skipped: [] });
    assert.deepStrictEqual(set.removed, ['Finance'], 'the plan says it removes it');
    assert.ok(asksFirst(weigh(record, set)), 'so it waits for Do it');
  },
);

await c.check('new lanes never land over a person’s own section, even one a step is moved out of', () => {
  const board: Lists = {
    cards: [lane('Finance', 300, 0, 600, 400), note('paid', 350, 100), note('audit', 620, 100), note('claim', 0, 0)],
    tray: [],
    wires: [wire('w1', 'claim', 'paid'), wire('w2', 'paid', 'audit')],
  };
  const { b } = planned(
    board,
    {
      charts: [
        {
          shape: 'lanes',
          name: 'Claims',
          lanes: [
            { name: 'Employee', cards: ['claim'] },
            { name: 'Payroll', cards: ['paid'] },
          ],
        },
      ],
    },
    { process: true },
  );
  const finance = b.cards.find(k => k.id === 'Finance');
  assert.ok(finance, 'Finance is still there');
  assert.deepStrictEqual([finance.x, finance.y, finance.w, finance.h], [300, 0, 600, 400], 'where it was');
  for (const s of lanesOf(b).filter(k => k.id !== 'Finance'))
    assert.ok(apart(s, finance), `the ${s.name} lane is clear of Finance`);
  assert.deepStrictEqual(
    inLanes(b, 'paid').map(s => s.name),
    ['Payroll'],
    'and the step is in Payroll’s lane alone',
  );
  assert.deepStrictEqual(
    b.cards.filter(k => k.id === 'audit').map(k => [k.x, k.y]),
    [[620, 100]],
    'the step that stayed in Finance has not moved',
  );
});

c.done();
console.log('REPLY LANES LEFT OK');
