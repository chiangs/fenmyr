// The limit try, with no app: what a person can take on is set to so many a day or a week, to a meeting every so many weeks, or
// taken away, whichever they had is replaced, and what it sets reads as the person's own with none of the cards that said the
// old number. It is refused with why for a person the flow doesn't have and a number a limit can't be, said in words with what
// it was, read back from a list a window sends, and checked against the flow a build wrote: made only when the person has the
// limit the try says. On the pilots flow, where Legal handles 3 a week and the governance board meets every 4 weeks.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { readTries } from '../src/kit/process/engine/readTries.ts';
import { applyTries, type Try, tryText } from '../src/kit/process/engine/tries.ts';
import { triesMade } from '../src/kit/process/engine/triesMade.ts';
import { withLimit } from '../src/kit/process/engine/volume.ts';
import { checks } from './support/checks.ts';
import { pilots } from './support/simPilots.ts';

const flow = pilots();
const asGiven = structuredClone(flow);
const person = (f: Flow, id: string) => {
  const p = f.people.find(x => x.id === id);
  if (!p) assert.fail(`no ${id}`);
  return p;
};
const handles = (id: string, cases: number, per: 'day' | 'week' = 'week'): Try => ({
  kind: 'limit',
  person: id,
  limit: { kind: 'handles', cases, per },
});
const meets = (id: string, everyWeeks: number, upTo: number): Try => ({
  kind: 'limit',
  person: id,
  limit: { kind: 'meets', everyWeeks, upTo },
});
const none = (id: string): Try => ({ kind: 'limit', person: id, limit: { kind: 'none' } });
const made = (t: Try, on: Flow = flow) => {
  const got = applyTries(on, [t]);
  assert.deepEqual(got.ignored, [], JSON.stringify(t));
  return got.flow;
};

const c = checks();

await c.check(
  'a limit replaces the one the person had, as their own, with none of the cards that said the old one',
  () => {
    assert.deepEqual(person(flow, 'legal').handles, { cases: 3, per: 'week', cards: ['legal-load'] });
    const six = made(handles('legal', 6));
    assert.deepEqual(person(six, 'legal').handles, { cases: 6, per: 'week', cards: [], source: 'control' });
    assert.equal(person(six, 'legal').meets, undefined);
    assert.deepEqual(person(made(handles('legal', 2, 'day')), 'legal').handles, {
      cases: 2,
      per: 'day',
      cards: [],
      source: 'control',
    });
    // a meeting where there was a number a week, and the other way round: a person has one or the other
    const meeting = person(made(meets('legal', 2, 5)), 'legal');
    assert.deepEqual(meeting.meets, { everyWeeks: 2, upTo: 5, cards: [], source: 'control' });
    assert.equal(meeting.handles, undefined, 'the number a week is gone');
    const board = person(made(handles('board', 4)), 'board');
    assert.deepEqual(board.handles, { cases: 4, per: 'week', cards: [], source: 'control' });
    assert.equal(board.meets, undefined, 'and the meeting');
    assert.deepEqual(asGiven, flow, 'the flow it was given is as it was');
  },
);

await c.check('no limit takes whichever the person had away, and is nothing for a person with none', () => {
  const free = made(none('legal'));
  assert.equal(person(free, 'legal').handles, undefined);
  assert.equal(person(made(none('board')), 'board').meets, undefined);
  const got = applyTries(flow, [none('owner')]);
  assert.deepEqual(got.ignored, [{ try: none('owner'), why: 'changes nothing' }]);
  assert.deepEqual(
    applyTries(free, [none('legal')]).ignored.map(i => i.why),
    ['changes nothing'],
  );
});

await c.check('a limit the person has already changes nothing, and one the flow can’t hold is refused with why', () => {
  const bad: [Try, string][] = [
    [handles('legal', 3), 'changes nothing'],
    [handles('nobody', 3), 'names no person nobody'],
    [handles('legal', 0), 'needs a whole number of cases above 0'],
    [handles('legal', 2.5), 'needs a whole number of cases above 0'],
    [meets('board', 0, 5), 'needs a whole number of weeks from 1 to 52'],
    [meets('board', 53, 5), 'needs a whole number of weeks from 1 to 52'],
    [meets('board', 4, 10), 'changes nothing'],
    [meets('board', 4, 0), 'needs a whole number of cases above 0 for a meeting to take'],
  ];
  const got = applyTries(
    flow,
    bad.map(([t]) => t),
  );
  assert.deepEqual(
    got.ignored.map(i => i.why),
    bad.map(([, why]) => why),
  );
  assert.deepEqual(got.flow, flow);
});

await c.check('a limit is said as the card says it, with what the person was', () => {
  const words = (t: Try) => tryText(t, flow);
  assert.deepEqual(words(handles('legal', 6)), {
    what: 'Legal handles 6 a week',
    was: 'Was 3 a week',
    note: 'Shows in Simulate. The example cases in Cases and Time stay the same.',
  });
  assert.equal(words(handles('triage', 5, 'day')).what, 'Triage team handles 5 a day');
  assert.equal(words(meets('board', 2, 10)).what, 'Governance board meets every 2 weeks and takes up to 10');
  assert.equal(words(meets('board', 1, 10)).what, 'Governance board meets every week and takes up to 10');
  assert.equal(words(meets('board', 2, 10)).was, 'Was every 4 weeks, up to 10');
  assert.equal(words(none('legal')).what, 'Legal has no limit');
  assert.equal(words(handles('owner', 4)).was, 'Had no limit');
});

await c.check('a limit is read from a list a window sends, as the panel makes it and nothing else', () => {
  const tries = [handles('legal', 6), meets('board', 2, 10), none('legal')];
  assert.deepEqual(readTries(JSON.parse(JSON.stringify(tries))), tries);
  const bad = [
    { kind: 'limit', person: 'legal' },
    { kind: 'limit', person: '', limit: { kind: 'none' } },
    { kind: 'limit', person: 'legal', limit: { kind: 'handles', cases: 'six', per: 'week' } },
    { kind: 'limit', person: 'legal', limit: { kind: 'handles', cases: 6, per: 'month' } },
    { kind: 'limit', person: 'legal', limit: { kind: 'meets', everyWeeks: 2 } },
    { kind: 'limit', person: 'legal', limit: { kind: 'forever' } },
  ];
  for (const x of bad) assert.strictEqual(readTries([x]), null, JSON.stringify(x));
  const extra = { ...handles('legal', 6), extra: 1 };
  assert.deepEqual(readTries([extra]), [handles('legal', 6)], 'a field that is not one of a try’s is left out');
});

await c.check('a build made the limit when the person has it as the try says, found by id or by the cards', () => {
  const tries = [handles('legal', 6)];
  const want = applyTries(flow, tries).flow;
  assert.deepEqual(triesMade(flow, tries, want), { made: tries, missed: [] });
  assert.deepEqual(triesMade(flow, tries, flow), { made: [], missed: tries }, 'the flow as it was has not');
  // the build wrote the card's own words: Legal's cards say 6 a week, which is the same limit with the card behind it
  const written: Flow = {
    ...flow,
    people: flow.people.map(p =>
      p.id === 'legal' ? withLimit(p, { handles: { cases: 6, per: 'week', cards: ['legal-load'] } }) : p,
    ),
  };
  assert.deepEqual(triesMade(flow, tries, written), { made: tries, missed: [] });
  // under another id, from the same cards
  const renamed: Flow = {
    ...written,
    people: written.people.map(p => (p.id === 'legal' ? { ...p, id: 'legal-team' } : p)),
  };
  assert.deepEqual(triesMade(flow, tries, renamed), { made: tries, missed: [] });
  // 6 a day is not 6 a week, and a person limited to something else has not been given this
  const perDay: Flow = {
    ...written,
    people: written.people.map(p =>
      p.id === 'legal' && p.handles ? { ...p, handles: { ...p.handles, per: 'day' } } : p,
    ),
  };
  assert.deepEqual(triesMade(flow, tries, perDay).missed, tries);
  assert.deepEqual(triesMade(flow, [none('legal')], written).missed, [none('legal')]);
  assert.deepEqual(triesMade(flow, [none('legal')], applyTries(flow, [none('legal')]).flow).made, [none('legal')]);
  assert.deepEqual(
    triesMade(flow, [handles('legal', 3)], flow),
    { made: [], missed: [] },
    'one that changes nothing is in neither',
  );
});

c.done();
console.log('FLOW LIMIT TRY OK');
