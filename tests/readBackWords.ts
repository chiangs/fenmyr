// Simulate's read-back of how the board was read, with no app: on the pilots, expense, clearance and repairs flows, each
// decision, join and rule is read back in the words a person checks, from the flow alone and never the builder's own words,
// and every one the flow has is there. Each reading's key changes with its words and nothing else, so a build that changes
// one decision asks again for that one only. Simulate asks while one has no yes, runs once all have, or runs anyway marked
// with how many it ran without, and asks nothing outside Fenmyr. No reading or mark says will, chance or likely.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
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

const EXPECTED: Record<string, string[]> = {
  pilots: [
    'decision: After “Triage the idea”, Send back for detail (35% of ideas) goes to “Add the missing detail”, Decline (20%, a guess) to “Idea declined”, and Pass on (45%) to “Assess the pilot”.',
    'decision: After “Assess the pilot”, Decline (15% of ideas, a guess) goes to “Idea declined”, and Pass on (85%) to “Review its security”.',
  ],
  expense: [
    'decision: After “Submit expense”, cases go to “Pay” when Amount is under £100, and to “Manager approves” when Amount is £100 or more.',
    'decision: After “Manager approves”, Reject goes to “Rejected”, and Approve to “Pay” when Amount is £1,001 or less, or to “Finance checks” when Amount is over £1,000.',
    'decision: After “Finance checks”, Approve goes to “Pay”, and Reject to “Rejected”.',
    'rule: If Amount is under £100, then by the end Manager approves has not happened.',
    'rule: If Amount is over £1,000 and the case ended Paid, then by the end Finance checks has happened.',
    'rule: If the case ended Rejected, then by the end Reason for rejecting is filled in.',
  ],
  clearance: [
    'decision: After “Contractor security officer checks eligibility”, Eligible goes to “Candidate fills in the questionnaire”, and Not eligible to “Not eligible”.',
    'decision: After “Security officer checks it is complete”, Send back goes to “Candidate fills in the questionnaire”, and Complete to “Agency opens the case” and “Project security grants interim access” at once.',
    'decision: After “Adjudicator decides”, Grant goes to “Project security briefs the candidate”, Refuse to “Refused”, and Ask for more to “Candidate fills in the questionnaire”.',
    'join: “Adjudicator decides” waits until “Records checks”, “Referee 1 replies” and “Referee 2 replies” are all done, or can no longer reach it.',
    'rule: At all times, Referee 1 does not know Project and Referee 2 does not know Project.',
    'rule: At all times, Alex does not know Findings and Alex does not know Reason for refusing.',
    'rule: Whenever Access is full, Adjudicator decides has happened.',
  ],
  repairs: [
    'decision: After “Visit and fix”, Needs parts (30% of repairs) goes to “Wait for parts”, and Fixed (70%) to “Sign the repair off”.',
  ],
};

for (const [name, expected] of Object.entries(EXPECTED))
  await c.check(`the ${name} flow is read back in plain words`, () => {
    assert.deepStrictEqual(words(flowOf(name)), expected);
  });

await c.check('every decision, join and rule of every flow is read back, once, with a key of its own', () => {
  for (const name of ['pilots', 'expense', 'clearance', 'repairs', 'leave', 'onboarding']) {
    const flow = flowOf(name);
    const read = readBackOf(flow);
    const decides = flow.steps.filter(s =>
      flow.moves.some(m => m.from === s.id && (m.choice !== undefined || m.if !== undefined)),
    );
    const count = (kind: Reading['kind']) => read.filter(r => r.kind === kind).length;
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
});

await c.check('a decision names the board cards it was read from, the step’s and its wires’', () => {
  const [triage] = readBackOf(flowOf('pilots'));
  assert.deepStrictEqual(triage?.cards, ['triage-step', 'detail-step', 'declined-end', 'assessment-step']);
});

await c.check('a rule is read from what it holds, never the builder’s words for it', () => {
  const raw = rawOf('expense');
  const before = readBackOf(readFlow(raw));
  const rules = raw.rules;
  assert.ok(Array.isArray(rules));
  const reworded = { ...raw, rules: rules.map((r: Raw) => ({ ...r, text: 'Something else altogether.' })) };
  assert.deepStrictEqual(readBackOf(readFlow(reworded)), before, 'the rule’s text changes no reading and no key');
});

await c.check('a build that changes one decision changes that one’s key and leaves the others', () => {
  const raw = rawOf('pilots');
  const before = readBackOf(readFlow(raw));
  const moves = raw.moves;
  assert.ok(Array.isArray(moves));
  const changed = {
    ...raw,
    moves: moves.map((m: Raw) =>
      m.from === 'assessment' && m.choice === 'Decline' ? { ...m, share: { of: 0.25 } } : m,
    ),
  };
  const after = readBackOf(readFlow(changed));
  assert.strictEqual(after.length, before.length);
  assert.strictEqual(after[0]?.key, before[0]?.key, 'Triage the idea reads as it did, so its yes holds');
  assert.notStrictEqual(after[1]?.key, before[1]?.key, 'Assess the pilot reads anew, so it is asked again');
  assert.match(after[1]?.words ?? '', /Decline \(25% of ideas, a guess\)/);
  assert.deepStrictEqual(readBackOf(readFlow(rawOf('pilots'))), before, 'the same flow reads the same keys every time');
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
    'Myra read these from the board when she built the process. The other 5 read as they did when you said they were right, so they aren’t asked again. Simulate runs once you’ve said each one is right.',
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
  assert.strictEqual(checkedLine(askedOf(read, here), here), '2 of 5 said to be right.');
  assert.deepStrictEqual(gateOf(read, said(keys), true), { kind: 'run', unchecked: 0, of: 6 });
  assert.deepStrictEqual(gateOf([], said(), true), { kind: 'run', unchecked: 0, of: 0 }, 'a flow with none runs');
});

await c.check('Run anyway runs at once and says how many it ran without; outside Fenmyr nothing is asked', () => {
  const read = readBackOf(flowOf('expense'));
  const keys = read.map(r => r.key);
  assert.deepStrictEqual(gateOf(read, said(keys.slice(0, 2), true), true), { kind: 'run', unchecked: 4, of: 6 });
  assert.deepStrictEqual(gateOf(read, said(), false), { kind: 'run', unchecked: 0, of: 6 });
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
