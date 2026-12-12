// What a person says of the whole process's time, the flow's `target` (how long a case should take at most) and `actual` (how
// long people say it takes today): parseFlow reads both and refuses what the builder wrote wrongly, a flow with neither reads
// as it always did, `join` is "all" or left out, the controls flow.target.hours, flow.actual.from and flow.actual.to set
// them, the comparison and the spec each say them, and the engine runs a case the same with them or
// without. What the builder does with them is in processHowLong.ts. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import { diffFlows } from '../src/kit/process/engine/diff.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { rangeText } from '../src/kit/process/engine/howLong.ts';
import { type Parsed, parseFlow } from '../src/kit/process/engine/parse.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { specOf } from '../src/kit/process/engine/spec.ts';
import { controlValues, withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { changeLines } from '../src/kit/process/views/compareWords.ts';
import { checks } from './support/checks.ts';
import { actual, type Raw, raw, target } from './support/howLong.ts';
import { readFlow as read } from './support/readFlow.ts';

const c = checks();

const errorsOf = (p: Parsed) => {
  assert.equal(p.kind, 'bad', 'it is refused');
  return p.kind === 'bad' ? p.errors : [];
};
const refuses = (more: Raw, error: string) => {
  const errors = errorsOf(parseFlow(raw(more)));
  assert.ok(errors.includes(error), `"${error}" is among:\n  ${errors.join('\n  ')}`);
};
const plain = read(raw());
const timed = read(raw({ target, actual }));

await c.check('a target and an actual read, with the cards that said them', () => {
  assert.deepEqual(timed.target, target);
  assert.deepEqual(timed.actual, actual);
  assert.deepEqual(read(raw({ target: { hours: 120 } })).target, { hours: 120, cards: [] }, 'cards are left out');
});

await c.check('an actual with one number has it at both ends', () => {
  assert.deepEqual(read(raw({ actual: { from: 336 } })).actual, { from: 336, to: 336, cards: [] });
  assert.deepEqual(read(raw({ actual: { to: 504, cards: ['today'] } })).actual, {
    from: 504,
    to: 504,
    cards: ['today'],
  });
  assert.deepEqual(read(raw({ actual: { from: 336, to: 336 } })).actual, { from: 336, to: 336, cards: [] });
});

await c.check('a flow with neither reads as it did, with neither key', () => {
  assert.deepEqual(Object.keys(plain), [
    ...['v', 'name', 'currency', 'orgs', 'people', 'fields', 'steps', 'moves'],
    ...['ends', 'reminders', 'messages', 'rules', 'cases'],
  ]);
  for (const name of ['expense', 'clearance', 'leave', 'onboarding']) {
    const flow = read(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
    assert.ok(!('target' in flow) && !('actual' in flow), `${name} has neither`);
  }
});

await c.check('what is wrong with a target or an actual is said so the builder can write it right', () => {
  const hours =
    'target: hours must be a number of hours above 0 (7 days is 168 hours): the most a case should take from start to end';
  for (const bad of [{}, { hours: 0 }, { hours: -5 }, { hours: '168' }, { hours: null }, { hours: Number.NaN }])
    refuses({ target: bad }, hours);
  refuses({ target: 'a week' }, 'target: must be an object, or left out when nobody said how long it takes');
  const both =
    'actual: from and to must be a number of hours above 0 (7 days is 168 hours); give one of them alone when people gave one number';
  for (const bad of [{}, { from: 0 }, { from: 'two weeks' }, { from: 336, to: -1 }]) refuses({ actual: bad }, both);
  refuses({ actual: 14 }, 'actual: must be an object, or left out when nobody said how long it takes');
  refuses(
    { actual: { from: 504, to: 336 } },
    'actual: from is above to: write the shorter time as from and the longer as to',
  );
});

await c.check('a name and a target is still a blank flow, and a wrong one in it is still refused', () => {
  const blank = { v: 1, name: 'Process', orgs: [], people: [], fields: [], steps: [], moves: [], ends: [] };
  assert.equal(parseFlow(blank).kind, 'empty', 'a new prototype starts blank');
  assert.equal(parseFlow({ ...blank, target, actual }).kind, 'empty', 'there is no process to hold a target against');
  assert.equal(parseFlow({ ...blank, target: { hours: 0 } }).kind, 'bad');
  assert.equal(parseFlow({ v: 1, name: 'Process', target }).kind, 'empty');
});

await c.check('join is "all" or left out, and anything else names the step and says so', () => {
  const step = (join: unknown) => ({ id: 'desk', name: 'Set up desk', by: 'hr', takes: 48, join, cards: ['desk'] });
  const withJoin = (join: unknown) => ({
    steps: [{ id: 'offer', name: 'Send offer', by: 'hr', takes: 24 }, step(join)],
  });
  assert.equal(read(raw(withJoin('all'))).steps[1]?.join, true);
  assert.equal(read(raw(withJoin(undefined))).steps[1]?.join, false, 'left out');
  const said = 'steps.desk: join must be "all" or left out, not';
  for (const bad of [true, false, 'any', 'All', 1, null]) {
    const errors = errorsOf(parseFlow(raw(withJoin(bad))));
    assert.ok(
      errors.some(e => e.startsWith(said) && e.endsWith('write "join": "all", or take "join" off')),
      `${JSON.stringify(bad)} is refused: ${errors.join('; ')}`,
    );
  }
});

await c.check('the kit’s own flow and every fixture still read', () => {
  const kit = JSON.parse(fs.readFileSync('src/kit/process/flow.json', 'utf8'));
  assert.equal(parseFlow(kit).kind, 'empty', 'the kit starts blank');
  for (const name of ['expense', 'clearance', 'leave', 'onboarding'])
    assert.equal(parseFlow(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'))).kind, 'ok');
});

await c.check('a case runs the same hours, path and events with a target and an actual as without', () => {
  const [a, b] = [plain, timed].map(f => f.cases.map(k => runCase(f, k)));
  assert.deepEqual(a, b);
  assert.equal(a?.[0]?.hours, 72);
  for (const name of ['expense', 'clearance', 'leave', 'onboarding']) {
    const flow = read(JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8')));
    const set: Flow = { ...flow, target, actual };
    assert.deepEqual(
      flow.cases.map(k => runCase(set, k)),
      flow.cases.map(k => runCase(flow, k)),
      name,
    );
  }
});

const controlled = (flow: Flow, tweaks: Record<string, unknown>) => {
  const out = withTweaks(flow, tweaks);
  return { ...out, target: out.flow.target, actual: out.flow.actual };
};

await c.check('flow.target.hours sets the target, even where the flow has none, and null or 0 takes it away', () => {
  const was = controlled(timed, { 'flow.target.hours': 120 });
  assert.deepEqual(was.ignored, []);
  assert.deepEqual(was.target, { hours: 120, cards: ['goal'] }, 'the cards that said it stay');
  assert.deepEqual(timed.target, target, 'the flow it was given is as it was');
  assert.deepEqual(controlled(plain, { 'flow.target.hours': 120 }).target, { hours: 120, cards: [] }, 'a person’s own');
  for (const gone of [null, 0]) {
    assert.equal(controlled(timed, { 'flow.target.hours': gone }).target, undefined);
    assert.deepEqual(controlled(timed, { 'flow.target.hours': gone }).actual, actual, 'and the actual stays');
    assert.equal('target' in controlled(timed, { 'flow.target.hours': gone }).flow, false, 'no key is left');
  }
});

await c.check('flow.actual.from and flow.actual.to move one end, and the other follows when one passes it', () => {
  assert.deepEqual(controlled(timed, { 'flow.actual.from': 200 }).actual, { from: 200, to: 504, cards: ['today'] });
  assert.deepEqual(controlled(timed, { 'flow.actual.to': 600 }).actual, { from: 336, to: 600, cards: ['today'] });
  assert.deepEqual(controlled(timed, { 'flow.actual.from': 600 }).actual, { from: 600, to: 600, cards: ['today'] });
  assert.deepEqual(controlled(timed, { 'flow.actual.to': 100 }).actual, { from: 100, to: 100, cards: ['today'] });
  for (const key of ['flow.actual.from', 'flow.actual.to'])
    assert.deepEqual(controlled(plain, { [key]: 240 }).actual, { from: 240, to: 240, cards: [] }, `${key} where none`);
  for (const gone of [null, 0])
    for (const key of ['flow.actual.from', 'flow.actual.to'])
      assert.equal(controlled(timed, { [key]: gone }).flow.actual, undefined, `${key} ${gone} takes it away`);
});

await c.check('a control the person did not move never undoes the one they did, whichever is listed first', () => {
  const kept = { 'flow.actual.from': 336, 'flow.actual.to': 504 };
  const moved = { to: 168 };
  for (const order of [
    { ...kept, 'flow.actual.to': moved.to },
    { 'flow.actual.to': moved.to, 'flow.actual.from': 336 },
  ])
    assert.deepEqual(controlled(timed, order).actual, { from: 168, to: 168, cards: ['today'] });
  assert.deepEqual(controlled(timed, kept).flow, timed, 'both as saved change nothing');
  const up = { 'flow.actual.to': 504, 'flow.actual.from': 600 };
  assert.deepEqual(controlled(timed, up).actual, { from: 600, to: 600, cards: ['today'] });
});

await c.check('a control that fits nothing is listed and changes nothing, and the older keys work as they did', () => {
  const got = controlled(timed, {
    'flow.target.hours': 'a week',
    'flow.actual.from': -3,
    'flow.target.days': 7,
    'flow.target': 7,
    'flow.steps.desk.takes': 12,
    'flow.steps.desk': 1,
  });
  assert.deepEqual(got.ignored, [
    'flow.target.hours: needs a number of hours above 0, or null to take it away',
    'flow.actual.from: needs a number of hours above 0, or null to take it away',
    'flow.target.days: names nothing a control can change (target.days)',
    'flow.target: is not flow.<part>.<id>.<field>, flow.target.hours, flow.actual.from or flow.actual.to',
    'flow.steps.desk: is not flow.<part>.<id>.<field>, flow.target.hours, flow.actual.from or flow.actual.to',
  ]);
  assert.equal(got.flow.steps[1]?.takes, 12, 'an older key still sets a step');
  assert.deepEqual([got.target, got.actual], [target, actual]);
});

await c.check('controls saved with a flow, read back and applied, give the flow the person left', () => {
  const saved = {
    'flow.target.hours': { kind: 'number', label: 'Target time', value: 120, unit: 'hours' },
    'flow.steps.desk.takes': { kind: 'number', label: 'Desk', value: 48 },
    cases: { kind: 'custom', label: 'Cases', value: null },
  };
  const out = withTweaks(timed, controlValues(saved));
  assert.deepEqual(out.ignored, []);
  assert.equal(out.flow.target?.hours, 120);
  assert.deepEqual(out.flow.steps, timed.steps, 'the step as saved is the step as it was');
  const same = { ...saved, 'flow.target.hours': { ...saved['flow.target.hours'], value: 168 } };
  assert.deepEqual(
    withTweaks(timed, controlValues(same)).flow,
    timed,
    'a control at the flow’s own value changes nothing',
  );
});

await c.check('a change in the target or the actual is one of the flow’s own keys', () => {
  const changes = (a: Flow, b: Flow) => diffFlows(a, b).map(x => [x.part, x.kind, x.fields.join()]);
  assert.deepEqual(changes(plain, timed), [['flow', 'changed', 'target,actual']]);
  assert.deepEqual(changes(timed, plain), [['flow', 'changed', 'target,actual']]);
  assert.deepEqual(changes(timed, { ...timed, target: { hours: 120, cards: ['goal'] } }), [
    ['flow', 'changed', 'target'],
  ]);
  assert.deepEqual(changes(timed, timed), []);
});

await c.check('the comparison says each in words, and says nothing of the cards alone changing', () => {
  const lines = (a: Flow, b: Flow) => changeLines(a, b);
  const said = (hours: number) => ({ ...timed, target: { hours, cards: ['goal'] } });
  assert.deepEqual(lines(timed, said(120)), ['The target is now 5 days (was 7 days).']);
  assert.deepEqual(lines(plain, read(raw({ target }))), ['There is now a target of 7 days.']);
  assert.deepEqual(lines(read(raw({ target })), plain), ['The target of 7 days is gone.']);
  const now = (from: number, to: number) => ({ ...timed, actual: { from, to, cards: ['today'] } });
  assert.deepEqual(lines(timed, now(240, 336)), ['It takes 10 to 14 days today (was 14 to 21 days).']);
  assert.deepEqual(lines(timed, now(240, 240)), ['It takes 10 days today (was 14 to 21 days).']);
  assert.deepEqual(lines(plain, read(raw({ actual }))), ['It takes 14 to 21 days today.']);
  assert.deepEqual(lines(read(raw({ actual })), plain), ['The time it takes today, 14 to 21 days, is gone.']);
  assert.deepEqual(lines(timed, { ...timed, target: { ...target, cards: ['other'] } }), [], 'cards alone say nothing');
  assert.deepEqual(lines(timed, { ...timed, actual: { ...actual, cards: [] } }), []);
});

await c.check('a time reads as a range in one unit, and in full where the units differ', () => {
  assert.equal(rangeText(336, 504), '14 to 21 days');
  assert.equal(rangeText(24, 48), '1 to 2 days');
  assert.equal(rangeText(6, 8), '6 to 8 h');
  assert.equal(rangeText(30, 48), '1 day 6 h to 2 days');
  assert.equal(rangeText(336, 336), '14 days');
});

const spec = (f: Flow) =>
  specOf(
    f,
    f.cases.map(k => runCase(f, k)),
  );

await c.check('the spec says each in a line near the top, and nothing where nobody said', () => {
  const lines = spec(timed).split('\n');
  assert.ok(
    lines.indexOf('Target: within 7 days.') > 0 && lines.indexOf('Target: within 7 days.') < lines.indexOf('## People'),
  );
  assert.ok(lines.includes('Today it takes 14 to 21 days.'));
  assert.ok(lines.indexOf('Target: within 7 days.') < lines.indexOf('Today it takes 14 to 21 days.'));
  assert.ok(!/Target|Today it takes/.test(spec(plain)), 'nothing when absent');
  assert.ok(spec(read(raw({ target }))).includes('Target: within 7 days.'));
  assert.ok(!spec(read(raw({ target }))).includes('Today it takes'));
  assert.ok(spec(read(raw({ actual: { from: 240 } }))).includes('Today it takes 10 days.'));
});

c.done();
