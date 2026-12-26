// Simulate's read-back of how the board was read, with no app: on the pilots, expense, clearance and repairs flows, the
// order of the main path, what each person does, and each decision, join and rule is read back in the words a person
// checks, from the flow alone and never the builder's own words, and every one the flow has is there. Each reading's key
// changes with its words and nothing else, so a build that changes one decision, or moves a step to another person, asks
// again for those readings only. Simulate asks while one has no yes, runs once all have, or runs anyway marked
// with how many it ran without, and asks nothing outside Fenmyr. No reading or mark says will, chance or likely.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { mainOrder } from '../src/kit/process/engine/mainPath.ts';
import {
  askedOf,
  checkedLine,
  gateOf,
  introLine,
  type Reading,
  readBackOf,
  readChecked,
  type Said,
  uncheckedLine,
} from '../src/kit/process/views/readBack.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';

const c = checks();

const rawOf = (name: string): Raw => JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));
const flowOf = (name: string): Flow => readFlow(rawOf(name));
const words = (flow: Flow) => readBackOf(flow).map(r => `${r.kind}: ${r.words}`);
const said = (yes: string[] = [], anyway = false, here: string[] = []): Said => ({
  yes: new Set(yes),
  here: new Set(here),
  wrong: new Set(),
  anyway,
  withGuess: false,
});

/** The words of the readings `after` is asked for, with a yes to each reading `before` had. */
const askedAfter = (before: Flow, after: Flow): string[] =>
  askedOf(readBackOf(after), said(readBackOf(before).map(r => r.key))).map(r => r.words);
const ofKind = (flow: Flow, kind: Reading['kind']) => readBackOf(flow).filter(r => r.kind === kind);

const EXPECTED: Record<string, string[]> = {
  pilots: [
    'path: A typical idea goes through “Triage the idea”, then “Assess the pilot”, then “Review its security”, then “Review it for legal”, then “Decide at the board”.',
    'person: Idea owner does “Add the missing detail”.',
    'person: Triage team does “Triage the idea”.',
    'person: Assessment team does “Assess the pilot”.',
    'person: Security does “Review its security”.',
    'person: Legal does “Review it for legal”.',
    'person: Governance board does “Decide at the board”.',
    'decision: After “Triage the idea”, Send back for detail (35% of ideas) goes to “Add the missing detail”, Decline (20%, a guess) to “Idea declined”, and Pass on (45%) to “Assess the pilot”.',
    'decision: After “Assess the pilot”, Decline (15% of ideas, a guess) goes to “Idea declined”, and Pass on (85%) to “Review its security”.',
  ],
  expense: [
    'person: Sam does “Submit expense”.',
    'person: Priya does “Manager approves”.',
    'person: Jo does “Finance checks” and “Pay”.',
    'decision: After “Submit expense”, cases go to “Pay” when Amount is under £100, and to “Manager approves” when Amount is £100 or more.',
    'decision: After “Manager approves”, Reject goes to “Rejected”, and Approve to “Pay” when Amount is £1,001 or less, or to “Finance checks” when Amount is over £1,000.',
    'decision: After “Finance checks”, Approve goes to “Pay”, and Reject to “Rejected”.',
    'rule: If Amount is under £100, then by the end Manager approves has not happened.',
    'rule: If Amount is over £1,000 and the case ended Paid, then by the end Finance checks has happened.',
    'rule: If the case ended Rejected, then by the end Reason for rejecting is filled in.',
  ],
  clearance: [
    'person: Alex does “Sponsor asks for clearance”.',
    'person: Morgan does “Project security grants interim access” and “Project security briefs the candidate”.',
    'person: Ravi does “Candidate fills in the questionnaire”.',
    'person: Dana does “Contractor security officer checks eligibility” and “Security officer checks it is complete”.',
    'person: Casey does “Agency opens the case”.',
    'person: Records checks does “Records checks”.',
    'person: Kim does “Adjudicator decides”.',
    'person: Referee 1 does “Referee 1 replies”.',
    'person: Referee 2 does “Referee 2 replies”.',
    'decision: After “Contractor security officer checks eligibility”, Eligible goes to “Candidate fills in the questionnaire”, and Not eligible to “Not eligible”.',
    'decision: After “Security officer checks it is complete”, Send back goes to “Candidate fills in the questionnaire”, and Complete to “Agency opens the case” and “Project security grants interim access” at once.',
    'decision: After “Adjudicator decides”, Grant goes to “Project security briefs the candidate”, Refuse to “Refused”, and Ask for more to “Candidate fills in the questionnaire”.',
    'join: “Adjudicator decides” waits until “Records checks”, “Referee 1 replies” and “Referee 2 replies” are all done, or can no longer reach it.',
    'rule: At all times, Referee 1 does not know Project and Referee 2 does not know Project.',
    'rule: At all times, Alex does not know Findings and Alex does not know Reason for refusing.',
    'rule: Whenever Access is full, Adjudicator decides has happened.',
  ],
  repairs: [
    'path: A typical repair goes through “Report the repair”, then “Triage the repair”, then “Visit and fix”, then “Sign the repair off”.',
    'person: Tenant does “Report the repair”.',
    'person: Repairs desk does “Triage the repair”.',
    'person: Fixer does “Visit and fix” and “Wait for parts”.',
    'person: Manager does “Sign the repair off”.',
    'decision: After “Visit and fix”, Needs parts (30% of repairs) goes to “Wait for parts”, and Fixed (70%) to “Sign the repair off”.',
  ],
};

for (const [name, expected] of Object.entries(EXPECTED))
  await c.check(`the ${name} flow is read back in plain words`, () => {
    assert.deepStrictEqual(words(flowOf(name)), expected);
  });

await c.check(
  'every person who does a step, decision, join and rule of every flow is read back, once, with a key of its own',
  () => {
    for (const name of ['pilots', 'expense', 'clearance', 'repairs', 'leave', 'onboarding']) {
      const flow = flowOf(name);
      const read = readBackOf(flow);
      const decides = flow.steps.filter(s =>
        flow.moves.some(m => m.from === s.id && (m.choice !== undefined || m.if !== undefined)),
      );
      const count = (kind: Reading['kind']) => read.filter(r => r.kind === kind).length;
      const doing = flow.people.filter(p => flow.steps.some(s => s.by === p.id));
      assert.strictEqual(count('person'), doing.length, `${name}: a reading for each person who does a step`);
      for (const p of doing)
        assert.ok(
          read.some(r => r.kind === 'person' && r.words.startsWith(`${p.name} does `)),
          `${name}: ${p.name}`,
        );
      assert.strictEqual(
        count('path'),
        flow.volume !== undefined && mainOrder(flow).length > 1 ? 1 : 0,
        `${name}: the path, once, when the flow has a volume and the path has two steps or more`,
      );
      assert.strictEqual(count('decision'), decides.length, `${name}: a reading for each step that decides`);
      for (const s of decides)
        assert.ok(
          read.some(r => r.kind === 'decision' && r.words.startsWith(`After “${s.name}”,`)),
          `${name}: ${s.name}`,
        );
      assert.strictEqual(count('join'), flow.steps.filter(s => s.join).length, `${name}: one for each join`);
      assert.strictEqual(count('rule'), flow.rules.length, `${name}: one for each rule`);
      assert.strictEqual(new Set(read.map(r => r.key)).size, read.length, `${name}: no two share a key`);
      for (const r of read) assert.doesNotMatch(r.words, /\b(will|chance|likely)\b/i, `${name}: ${r.words}`);
    }
  },
);

await c.check('a decision names the board cards it was read from, the step’s and its wires’', () => {
  const triage = readBackOf(flowOf('pilots')).find(r => r.kind === 'decision');
  assert.deepStrictEqual(triage?.cards, ['triage-step', 'detail-step', 'declined-end', 'assessment-step']);
});

await c.check('who does each step is read back, one reading for each person who does one, in the flow’s order', () => {
  const read = ofKind(flowOf('pilots'), 'person');
  assert.deepStrictEqual(
    read.map(r => r.words),
    [
      'Idea owner does “Add the missing detail”.',
      'Triage team does “Triage the idea”.',
      'Assessment team does “Assess the pilot”.',
      'Security does “Review its security”.',
      'Legal does “Review it for legal”.',
      'Governance board does “Decide at the board”.',
    ],
  );
  assert.deepStrictEqual(read[4]?.cards, ['legal-team', 'legal-step'], 'the person’s card, then the step’s');
  const repairs = ofKind(flowOf('repairs'), 'person').map(r => r.words);
  assert.ok(
    repairs.includes('Fixer does “Visit and fix” and “Wait for parts”.'),
    'a person with two steps, in the flow’s order',
  );
});

await c.check(
  'the main path is read back in the order a case starts it, steps one move starts together said at once',
  () => {
    assert.deepStrictEqual(
      ofKind(flowOf('pilots'), 'path').map(r => r.words),
      [
        'A typical idea goes through “Triage the idea”, then “Assess the pilot”, then “Review its security”, then “Review it for legal”, then “Decide at the board”.',
      ],
    );
    const volume = { perWeek: 2, weeks: 26, one: 'clearance', many: 'clearances', cards: ['v'] };
    const clearance = readFlow({ ...rawOf('clearance'), volume });
    assert.deepStrictEqual(
      ofKind(clearance, 'path').map(r => r.words),
      [
        'A typical clearance goes through “Sponsor asks for clearance”, then “Contractor security officer checks eligibility”, then “Candidate fills in the questionnaire”, then “Security officer checks it is complete”, then “Agency opens the case” and “Project security grants interim access” at once, then “Records checks”, “Referee 1 replies” and “Referee 2 replies” at once, then “Adjudicator decides”.',
      ],
    );
    assert.deepStrictEqual(
      ofKind(flowOf('expense'), 'path'),
      [],
      'a flow with no volume has no cases to read, so no path',
    );
  },
);

await c.check(
  'a build that moves a step to another person asks again for the readings of the people it moved between, and no other',
  () => {
    const move = (name: string, step: string, to: string): Flow => {
      const raw = rawOf(name);
      assert.ok(Array.isArray(raw.steps));
      return readFlow({ ...raw, steps: raw.steps.map((s: Raw) => (s.id === step ? { ...s, by: to } : s)) });
    };
    assert.deepStrictEqual(askedAfter(flowOf('repairs'), move('repairs', 'parts', 'manager')), [
      'Fixer does “Visit and fix”.',
      'Manager does “Wait for parts” and “Sign the repair off”.',
    ]);
    assert.deepStrictEqual(
      askedAfter(flowOf('pilots'), move('pilots', 'security', 'legal')),
      ['Legal does “Review its security” and “Review it for legal”.'],
      'Security has no step left, so its reading goes and nothing is asked in its place',
    );
    assert.deepStrictEqual(askedAfter(flowOf('pilots'), flowOf('pilots')), [], 'the same flow asks nothing');
  },
);

await c.check('a rule is read from what it holds, never the builder’s words for it', () => {
  const raw = rawOf('expense');
  const before = readBackOf(readFlow(raw));
  const rules = raw.rules;
  assert.ok(Array.isArray(rules));
  const reworded = { ...raw, rules: rules.map((r: Raw) => ({ ...r, text: 'Something else altogether.' })) };
  assert.deepStrictEqual(readBackOf(readFlow(reworded)), before, 'the rule’s text changes no reading and no key');
});

/** The pilots flow with `of` of the ideas declined at the assessment, which is a decision's words. */
const declining = (of: number): Flow => {
  const raw = rawOf('pilots');
  assert.ok(Array.isArray(raw.moves));
  return readFlow({
    ...raw,
    moves: raw.moves.map((m: Raw) => (m.from === 'assessment' && m.choice === 'Decline' ? { ...m, share: { of } } : m)),
  });
};

await c.check('a build that changes one decision changes that one’s key and leaves the others', () => {
  const before = readBackOf(flowOf('pilots'));
  const after = readBackOf(declining(0.2));
  assert.strictEqual(after.length, before.length);
  const assess = (r: Reading) => r.kind === 'decision' && r.words.startsWith('After “Assess the pilot”,');
  assert.notStrictEqual(after.find(assess)?.key, before.find(assess)?.key, 'Assess the pilot reads anew');
  assert.deepStrictEqual(
    after.filter(r => !before.some(b => b.key === r.key)).map(r => r.words),
    [after.find(assess)?.words],
    'no other reading has a new key, so every other yes holds',
  );
  assert.match(after.find(assess)?.words ?? '', /Decline \(20% of ideas, a guess\)/);
  assert.deepStrictEqual(readBackOf(flowOf('pilots')), before, 'the same flow reads the same keys every time');
});

await c.check('a build whose shares end the typical case sooner changes the path’s reading too', () => {
  assert.deepStrictEqual(askedAfter(flowOf('pilots'), declining(0.25)), [
    'A typical idea goes through “Triage the idea”, then “Assess the pilot”.',
    'After “Assess the pilot”, Decline (25% of ideas, a guess) goes to “Idea declined”, and Pass on (75%) to “Review its security”.',
  ]);
});

await c.check('Simulate asks while a reading has no yes, only of those, and runs once all have', () => {
  const read = readBackOf(flowOf('expense'));
  const keys = read.map(r => r.key);
  assert.deepStrictEqual(gateOf(read, said(), true), { kind: 'ask' });
  assert.deepStrictEqual(
    askedOf(read, said()).map(r => r.key),
    keys,
    'all of them, first time',
  );
  const kept = said(keys.slice(1));
  assert.deepStrictEqual(gateOf(read, kept, true), { kind: 'ask' });
  assert.deepStrictEqual(
    askedOf(read, kept).map(r => r.key),
    [keys[0]],
    'only the one with no yes kept from before',
  );
  assert.strictEqual(
    introLine(read, askedOf(read, kept)),
    'Myra read these from the board when she built the process. The other 8 read as they did when you said they were right, so they aren’t asked again. Simulate runs once you’ve said each one is right.',
  );
  assert.strictEqual(
    introLine(read, read),
    'Myra read these from the board when she built the process. Simulate runs once you’ve said each one is right.',
  );
  const here = said(keys.slice(0, 3), false, keys.slice(1, 3));
  assert.deepStrictEqual(
    askedOf(read, here).map(r => r.key),
    keys.slice(1),
    'one said right on this page stays in the list until all are',
  );
  assert.strictEqual(checkedLine(askedOf(read, here), here), '2 of 8 said to be right.');
  assert.deepStrictEqual(gateOf(read, said(keys), true), { kind: 'run', unchecked: 0, of: 9 });
  assert.deepStrictEqual(gateOf([], said(), true), { kind: 'run', unchecked: 0, of: 0 }, 'a flow with none runs');
});

await c.check('Run anyway runs at once and says how many it ran without; outside Fenmyr nothing is asked', () => {
  const read = readBackOf(flowOf('expense'));
  const keys = read.map(r => r.key);
  assert.deepStrictEqual(gateOf(read, said(keys.slice(0, 2), true), true), { kind: 'run', unchecked: 7, of: 9 });
  assert.deepStrictEqual(gateOf(read, said(), false), { kind: 'run', unchecked: 0, of: 9 });
  assert.strictEqual(
    uncheckedLine(4, 6),
    'Unchecked: 4 of 6 readings of the board haven’t been said to be right, so these figures may rest on a misreading.',
  );
  assert.strictEqual(
    uncheckedLine(1, 1),
    'Unchecked: 1 of 1 reading of the board hasn’t been said to be right, so these figures may rest on a misreading.',
  );
  assert.doesNotMatch(uncheckedLine(4, 6), /\b(will|chance|likely)\b/i);
});

await c.check('the keys Fenmyr sends are read where they enter, and anything else is no message of theirs', () => {
  assert.deepStrictEqual(readChecked({ fenmyrReadBack: { yes: ['abc123', 'zz', 5, '../x', 'A', ''] } }), [
    'abc123',
    'zz',
  ]);
  assert.deepStrictEqual(readChecked({ fenmyrReadBack: { yes: [] } }), []);
  for (const not of [null, 'x', {}, { fenmyrReadBack: true }, { fenmyrReadBack: { yes: 'abc' } }, { fenmyrCards: {} }])
    assert.strictEqual(readChecked(not), undefined, JSON.stringify(not));
});

c.done();
console.log('READ BACK WORDS OK');
