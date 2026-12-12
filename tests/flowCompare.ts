// Comparing the process as built now with an earlier version of it, with no app: what an earlier version's files read as
// (readBaseline), what differs between two versions in words (changeLines), the paths out of a step coming in another
// order, which a comparison of the parts does not see (reordered), where each case and person stood in the earlier version
// (placeLike), a walk that two versions can take the same steps of (replay) and one layout for the people of both, how a
// case that is in one version only is told, and the names of the versions the bar lists.
import assert from 'node:assert';
import fs from 'node:fs';
import { readBaseline } from '../src/kit/process/engine/baseline.ts';
import { advance, start } from '../src/kit/process/engine/run.ts';
import { changeLines, placeLike, reordered } from '../src/kit/process/views/compareWords.ts';
import { comparedWith, runAll, tryOut } from '../src/kit/process/views/tryRun.ts';
import { caseNotes, scorecard } from '../src/kit/process/views/tryWords.ts';
import { choicesOf, layoutOf, replay } from '../src/kit/process/views/walkSides.ts';
import { BUILD_ID, captureName, HEAD_ID, NOTHING, versionsOf } from '../src/web/proto/compareVersions.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';

const text = fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8');
const expense = read(JSON.parse(text));
const part = <T extends { id: string }>(list: T[], id: string): T => {
  const x = list.find(y => y.id === id);
  if (!x) assert.fail(`no ${id}`);
  return x;
};
// the version a person makes next: the move over £1,000 now over £5,000, and a case at £5,200
const raw = () => JSON.parse(text);
const second = (() => {
  const f = raw();
  f.moves.find((m: { id: string }) => m.id === 'w-big').if.value = 5000;
  f.cases.push({
    id: 'big',
    name: 'Big purchase',
    values: { amount: 5200, purpose: 'Big purchase', receipt: true },
    choices: { approve: 'Approve', finance: 'Approve' },
  });
  return read(f);
})();

const c = checks();

await c.check('an earlier version is read as the running one is: its flow, then its controls over it', () => {
  const tweaks = JSON.stringify({ 'flow.moves.w-small.value': { kind: 'number', label: 'Up to', value: 500 } });
  const got = readBaseline({ fenmyrBaseline: true, label: 'Last commit', flow: text, tweaks });
  assert.equal(got?.kind, 'ok');
  if (got?.kind !== 'ok') return;
  assert.equal(got.label, 'Last commit');
  assert.deepEqual(part(got.flow.moves, 'w-small').if, { kind: 'field', field: 'amount', op: '<=', value: 500 });
  const plain = readBaseline({ fenmyrBaseline: true, label: 'x', flow: text, tweaks: '' });
  assert.deepEqual(plain?.kind === 'ok' && plain.flow, expense, 'with no controls it is the flow as written');
  const broken = readBaseline({ fenmyrBaseline: true, label: 'x', flow: text, tweaks: '{not json' });
  assert.deepEqual(broken?.kind === 'ok' && broken.flow, expense, 'controls that do not read set nothing');
});

await c.check('one that does not read says what is wrong, and a message about nothing is left alone', () => {
  const json = readBaseline({ fenmyrBaseline: true, label: 'Capture', flow: '{nope', tweaks: '' });
  assert.deepEqual(json, { kind: 'bad', label: 'Capture', problem: 'flow.json is not valid JSON' });
  const bad = readBaseline({ fenmyrBaseline: true, label: 'Capture', flow: JSON.stringify({ v: 1 }), tweaks: '' });
  assert.equal(bad?.kind, 'bad');
  assert.match(bad?.kind === 'bad' ? bad.problem : '', /name/, 'it names the first thing wrong');
  // a version from before the first build is the kit's blank flow: there is no process in it to compare with
  const blank = fs.readFileSync('src/kit/process/flow.json', 'utf8');
  assert.deepEqual(
    readBaseline({ fenmyrBaseline: true, label: 'Before the build', flow: blank, tweaks: '' }),
    { kind: 'bad', label: 'Before the build', problem: 'it has no process in it yet' },
    'it is kept with why, so the panel can say so and compare with nothing',
  );
  assert.equal(readBaseline({ fenmyrBaseline: true, label: '', flow: null, tweaks: '' }), null, 'no flow is nothing');
  assert.equal(readBaseline({ fenmyrTweaks: {} }), undefined);
  assert.equal(readBaseline({ fenmyrBaseline: true, flow: 5 }), undefined);
  assert.equal(readBaseline('fenmyrBaseline'), undefined);
  const unnamed = readBaseline({ fenmyrBaseline: true, flow: text });
  assert.equal(unnamed?.label, 'an earlier version');
});

await c.check('what changed is a line for each part added, removed or changed, in words and never ids', () => {
  assert.deepEqual(changeLines(expense, expense), []);
  assert.deepEqual(changeLines(expense, second), [
    'Changed the path Manager approves → Finance checks: taken when Amount is over £5,000 (was taken when Amount is over £1,000).',
    'Added the case Big purchase.',
  ]);
  const f = raw();
  f.steps.find((s: { id: string }) => s.id === 'pay').takes = 72;
  f.people.find((p: { id: string }) => p.id === 'priya').authority = [];
  f.rules = f.rules.filter((r: { id: string }) => r.id !== 'say-why');
  f.moves = f.moves.filter((m: { id: string }) => m.id !== 'w-small');
  f.currency = '€';
  const lines = changeLines(expense, read(f));
  assert.deepEqual(lines, [
    'Money is now written with € (was £).',
    'Changed the person Priya: has no authority (was may Approve expenses).',
    'Changed the step Pay: takes 3 days (was takes 2 days).',
    'Removed the path Manager approves → Pay, after Approve, when Amount is £1,001 or less.',
    'Removed the rule “Every rejection tells Sam why.”.',
  ]);
  assert.doesNotMatch(lines.join(' '), /\b(pay|priya|w-small|say-why)\b/, 'no id is said');
});

await c.check('a part that only names other board cards is not a change a person made', () => {
  const f = raw();
  f.steps[0].cards = ['card-9'];
  assert.deepEqual(changeLines(expense, read(f)), []);
});

await c.check('the paths out of a step in another order are a change of their own, which the parts do not show', () => {
  const f = raw();
  const out = f.moves.filter((m: { from: string }) => m.from === 'approve');
  const rest = f.moves.filter((m: { from: string }) => m.from !== 'approve');
  f.moves = [...rest, ...out.toReversed()];
  const later = read(f);
  assert.deepEqual(reordered(expense, later), ['approve']);
  assert.deepEqual(changeLines(expense, later), ['The paths out of Manager approves are tried in another order.']);
  assert.deepEqual(reordered(expense, expense), []);
  // moves moved between steps, or paths only one version has, are not an order
  assert.deepEqual(reordered(expense, second), []);
  const fewer = raw();
  fewer.moves = fewer.moves.filter((m: { id: string }) => m.id !== 'w-reject');
  assert.deepEqual(reordered(expense, read(fewer)), [], 'a path taken out leaves the others in their order');
});

await c.check('the first step changing is said too, as it decides where every case begins', () => {
  const f = raw();
  f.steps = [f.steps[1], f.steps[0], ...f.steps.slice(2)];
  assert.deepEqual(changeLines(expense, read(f)), ['The process now starts at Manager approves (was Submit expense).']);
});

await c.check('cases and people keep the earlier version’s order, with new ones after and dropped ones marked', () => {
  assert.deepEqual(placeLike(['a', 'b', 'c'], ['c', 'x', 'a', 'y']), [
    { id: 'a', mark: 'kept' },
    { id: 'b', mark: 'gone' },
    { id: 'c', mark: 'kept' },
    { id: 'x', mark: 'new' },
    { id: 'y', mark: 'new' },
  ]);
  assert.deepEqual(placeLike([], ['a']), [{ id: 'a', mark: 'new' }]);
  assert.deepEqual(placeLike(['a'], []), [{ id: 'a', mark: 'gone' }]);
});

await c.check('a case compared with the earlier version says what changed, naming what only that one has', () => {
  // the version now has no Finance step and no rule about it, so its names come from the earlier one
  const f = raw();
  f.steps = f.steps.filter((s: { id: string }) => s.id !== 'finance');
  f.moves = f.moves.filter((m: { id: string }) => !['w-big', 'w-finance-ok', 'w-finance-no'].includes(m.id));
  f.moves.find((m: { id: string }) => m.id === 'w-small').if.value = 5000;
  f.rules = f.rules.filter((r: { id: string }) => r.id !== 'finance-first');
  f.messages = f.messages.filter((m: { on: { enter?: string } }) => m.on.enter !== 'finance');
  delete f.cases.find((k: { id: string }) => k.id === 'conference').choices.finance;
  const now = read(f);
  const trial = comparedWith(tryOut(runAll(now), []), 'Last commit', runAll(expense), changeLines(expense, now));
  assert.equal(trial.before.flow, expense, 'the earlier version is what the cases are compared with');
  assert.equal(trial.after.flow, now);
  assert.equal(trial.compared?.label, 'Last commit');
  const notes = caseNotes(trial);
  assert.equal(notes.get('conference')?.path, '(was via Finance checks)');
  assert.deepEqual(notes.get('taxi')?.check.lines, [
    'No longer breaks “Over £1,000 is paid only after finance approves.”',
  ]);
  assert.deepEqual(notes.get('lunch')?.check.lines, ['Holds, as before']);
  assert.ok(!notes.has('nothing-here'));
  assert.ok(scorecard(trial).some(card => card.label === 'Rule breaks' && card.was === '1' && card.now === '0'));
});

await c.check('a case only the later version has is left out of the comparison, and the others are compared', () => {
  const trial = comparedWith(tryOut(runAll(second), []), 'Capture', runAll(expense), []);
  const notes = caseNotes(trial);
  assert.deepEqual(
    [...notes.keys()],
    expense.cases.map(k => k.id),
    'the new case has no earlier run to compare with',
  );
  assert.equal(notes.get('conference')?.check.lines[0], 'Stops at Manager approves: no way on');
});

await c.check('a walk is steps that any version can take again, and the case ends up as it would have', () => {
  const kase = part(expense.cases, 'conference');
  const ops = [
    { kind: 'to', at: 5 },
    { kind: 'to', at: 20 },
  ] satisfies Parameters<typeof replay>[2];
  const by = replay(expense, kase, ops);
  assert.deepEqual(by, advance(advance(start(expense, kase), 5), 20));
  // the same steps in a version whose Manager step is a different length
  const quick = read({
    ...raw(),
    steps: raw().steps.map((s: { id: string }) => (s.id === 'approve' ? { ...s, takes: 1 } : s)),
  });
  const there = replay(quick, part(quick.cases, 'conference'), ops);
  assert.ok(
    there.active.some(a => a.step === 'finance'),
    'by hour 20 it is at Finance in the quicker one',
  );
  assert.ok(
    by.active.some(a => a.step === 'approve'),
    'and still with the Manager in the one as it is',
  );
  // a choice for a step that is not running in a version changes nothing there
  const asked = replay(expense, kase, [{ kind: 'act', step: 'pay', choice: 'Approve' }]);
  assert.deepEqual(asked, start(expense, kase));
});

await c.check('the people of both versions are laid out as the earlier one had them, with new ones after', () => {
  assert.deepEqual(layoutOf(undefined, expense), [{ heading: 'Company · internal', ids: ['sam', 'priya', 'jo'] }]);
  const f = raw();
  f.people = [
    f.people[2],
    f.people[0],
    f.people[1],
    { id: 'ann', name: 'Ann', role: 'Audit', org: 'company', authority: [], sees: [] },
  ];
  const later = read(f);
  assert.deepEqual(layoutOf(expense, later), [{ heading: 'Company · internal', ids: ['sam', 'priya', 'jo', 'ann'] }]);
  const g = raw();
  g.people = [...g.people, { id: 'eve', name: 'Eve', role: 'Guest', authority: [], sees: [] }];
  assert.deepEqual(layoutOf(expense, read(g)), [
    { heading: 'Company · internal', ids: ['sam', 'priya', 'jo'] },
    { heading: 'No organisation', ids: ['eve'] },
  ]);
  // a person only the earlier version has keeps their place too
  const fewer = { ...expense, people: expense.people.filter(p => p.id !== 'priya') };
  assert.deepEqual(layoutOf(expense, fewer)[0]?.ids, ['sam', 'priya', 'jo']);
});

await c.check(
  'the cases to walk are the earlier version’s in its order, with new ones after and dropped ones marked',
  () => {
    assert.deepEqual(
      choicesOf(expense, undefined).map(x => x.mark),
      expense.cases.map(() => 'kept'),
    );
    const got = choicesOf(second, expense);
    assert.deepEqual(
      got.slice(0, 6).map(x => x.id),
      expense.cases.map(k => k.id),
    );
    assert.deepEqual(got.at(-1), { id: 'big', name: 'Big purchase', mark: 'new' });
    const gone = choicesOf(expense, second);
    assert.deepEqual(gone.at(-1), { id: 'big', name: 'Big purchase', mark: 'gone' });
  },
);

await c.check('the versions the bar lists, and what each is called', () => {
  const at = new Date(2026, 11, 11, 14, 5).getTime();
  const earlier = new Date(2026, 11, 9, 9, 30).getTime();
  assert.equal(captureName(at), 'Capture, 11 Dec 14:05');
  const captures = [
    { card: 'c1', capture: { commit: 'a'.repeat(40), device: 'desktop', width: 1100, at: earlier } },
    { card: 'c2', capture: { commit: 'b'.repeat(40), device: 'desktop', width: 1100, at } },
  ];
  assert.deepEqual(versionsOf({ snapshot: 's'.repeat(40), head: 'h'.repeat(40), captures }), [
    { id: BUILD_ID, label: 'Before the last build', commit: 's'.repeat(40) },
    { id: HEAD_ID, label: 'Last commit', commit: 'h'.repeat(40) },
    { id: 'capture:c2', label: 'Capture, 11 Dec 14:05', commit: 'b'.repeat(40) },
    { id: 'capture:c1', label: 'Capture, 9 Dec 09:30', commit: 'a'.repeat(40) },
  ]);
  assert.deepEqual(
    versionsOf({ snapshot: null, head: null, captures: [] }),
    [],
    'with no build, no commit and no capture there is nothing to compare with',
  );
  assert.equal(NOTHING, '');
});

c.done();
