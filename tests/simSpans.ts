// The numbers of What this assumes that have two ends, changed with no app, on the pilots flow with Legal working 08:00 to
// 16:00 as a card says: the office day typed for the roles nobody said hours of reaches every one of them and not Legal,
// and Legal's own hours reach Legal alone; how far a step's time varies is typed as the quickest and the slowest of 8 in 10
// visits, must hold the time the step usually takes, and the visits drawn follow it. Each set number is the person's, no
// longer a guess to try, says what it was and is put back to it; an hour of the day is read as a clock says it, and a day
// that ends before it starts is refused with why.
import assert from 'node:assert';
import { clockOf } from '../src/kit/process/engine/clock.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { ratioOf, sigmaOf, visited } from '../src/kit/process/engine/timeRange.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { assumedOf, type Row } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import {
  dayUpdate,
  type Edits,
  putBackUpdate,
  rangeUpdate,
  readNumber,
  refusal,
  takesUpdate,
} from '../src/kit/process/views/simEdits.ts';
import { checks } from './support/checks.ts';
import { personOf, pilots } from './support/simPilots.ts';

const c = checks();

const written = pilots(raw => {
  personOf(raw, 'legal').hours = { from: 8, to: 16, cards: ['legal-hours'] };
});
const edits = (controls: Record<string, unknown> = {}): Edits => {
  const set = withTweaks(written, controls);
  return { written, base: set.flow, controls, ignored: set.ignored };
};
const rowOf = (e: Edits, key: string): Row => {
  const row = assumedOf(e.base, { written }).rows.find(r => r.key === key);
  assert.ok(row, `a row for ${key}`);
  return row;
};
const dayOf = (flow: Flow, id: string) => {
  const { from, to } = clockOf(flow, id);
  return [from, to];
};
const OFFICE = ['owner', 'triage', 'assessors', 'security', 'board'];
const finished = (flow: Flow) => JSON.stringify(doneAll(flow)?.over.finished);

await c.check('an hour of the day is read as a clock says it, or refused with why', () => {
  assert.deepEqual(
    ['9', '09:00', '8:30', '17.30', '24:00', '0'].map(t => readNumber(t, 'hour')),
    [9, 9, 8.5, 17.5, 24, 0],
  );
  for (const t of ['25', '9:75', '24:30', 'noon', '9.5', '-1', ''])
    assert.equal(readNumber(t, 'hour'), 'Use an hour of the day from 00:00 to 24:00, such as 9, 08:30 or 17:00.', t);
});

await c.check('the office day reaches every role its row covers, and not one with its own hours', () => {
  const before = edits();
  const office = rowOf(before, 'hours:');
  assert.deepEqual(
    [office.label, office.value, office.guess, office.where, office.edit],
    [
      'Idea owner, Triage team, Assessment team, Security and Governance board',
      'work 09:00 to 17:00',
      true,
      'No card says when they work, so an office day',
      {
        kind: 'hours',
        person: '',
        name: 'Idea owner, Triage team, Assessment team, Security and Governance board',
        from: 9,
        to: 17,
      },
    ],
  );
  assert.ok(
    guessesOf(before.base).some(g => g.key === 'hours:'),
    'a guess to try',
  );
  const set = edits(dayUpdate('', 7, 19));
  assert.deepEqual(set.ignored, []);
  for (const id of OFFICE) assert.deepEqual(dayOf(set.base, id), [7, 19], id);
  assert.deepEqual(dayOf(set.base, 'legal'), [8, 16], 'Legal keeps the hours a card gives');
  const row = rowOf(set, 'hours:');
  assert.deepEqual(
    [row.value, row.guess, row.where, row.was],
    ['work 07:00 to 19:00', false, 'You set this', 'Was 09:00 to 17:00. No card says when they work, so an office day'],
  );
  assert.ok(!guessesOf(set.base).some(g => g.key === 'hours:'), 'the person’s day is no guess to try');
  assert.equal(assumedOf(set.base).top, '9 of these 26 are guesses. The results are only as good as they are.');
  assert.notEqual(finished(set.base), finished(before.base), 'the figures move');
  // put back, it is the flow as written
  const back = edits({ ...set.controls, ...putBackUpdate(set, office.edit ?? assert.fail('no edit')) });
  assert.deepEqual(back.base, written);
});

await c.check('a role’s own hours from a card have their boxes, and reach that role alone', () => {
  const legal = rowOf(edits(), 'hours:legal');
  assert.deepEqual(
    [legal.label, legal.value, legal.guess, legal.edit],
    ['Legal', 'works 08:00 to 16:00', false, { kind: 'hours', person: 'legal', name: 'Legal', from: 8, to: 16 }],
  );
  const set = edits(dayUpdate('legal', 10, 14));
  assert.deepEqual(dayOf(set.base, 'legal'), [10, 14]);
  for (const id of OFFICE) assert.deepEqual(dayOf(set.base, id), [9, 17], id);
  const row = rowOf(set, 'hours:legal');
  assert.deepEqual(
    [row.value, row.where, row.was],
    ['works 10:00 to 14:00', 'You set this', 'Was 08:00 to 16:00. From a card on the board'],
  );
  assert.deepEqual(putBackUpdate(set, legal.edit ?? assert.fail('no edit')), dayUpdate('legal', 8, 16));
  // the cards that said it stay with it
  assert.deepEqual(set.base.people.find(p => p.id === 'legal')?.hours?.cards, ['legal-hours']);
});

await c.check('a day that ends before it starts, or an hour past the day, is refused with why', () => {
  assert.equal(
    refusal(edits(), dayUpdate('', 18, 17)),
    'would start the day at 18:00, not before it ends at 17:00: a day starts before it ends',
  );
  assert.equal(refusal(edits(), dayUpdate('legal', 12, 12))?.includes('a day starts before it ends'), true);
  assert.equal(
    refusal(edits(), { 'flow.office.to': 25 }),
    'needs an hour of the day from 0 to 24, or null to take it away',
  );
  // a whole day moved later, past where it ended, is taken: one end makes room for the other
  assert.deepEqual(edits(dayUpdate('', 18, 23)).ignored, []);
});

await c.check('how far a step varies is set by its two ends, the person’s, and holds the time it usually takes', () => {
  const before = rowOf(edits(), 'spread:triage');
  assert.deepEqual(
    [before.value, before.guess, before.edit?.kind],
    ['8 in 10 visits take 1.1 to 3.7 hours', true, 'spread'],
  );
  assert.ok(guessesOf(edits().base).some(g => g.key === 'spread:triage'));
  const set = edits(rangeUpdate('triage', 1.5, 3, 'hours'));
  assert.deepEqual(set.ignored, []);
  const row = rowOf(set, 'spread:triage');
  assert.deepEqual(
    [row.value, row.guess, row.where, row.was],
    [
      '8 in 10 visits take 1.5 to 3 hours',
      false,
      'You set this',
      'Was 1.1 to 3.7 hours. No card says how much it varies, so it varies a little',
    ],
  );
  assert.ok(!guessesOf(set.base).some(g => g.key === 'spread:triage'), 'no longer a guess to try');
  // in days, as the row's unit can be
  assert.deepEqual(rangeUpdate('detail', 1, 3.5, 'days'), {
    'flow.steps.detail.takesRange.from': 24,
    'flow.steps.detail.takesRange.to': 84,
  });
  // put back, it is a guess again
  const back = edits({ ...set.controls, ...putBackUpdate(set, row.edit ?? assert.fail('no edit')) });
  assert.deepEqual(back.base, written);
});

await c.check(
  'a range that leaves out the usual time, or runs the wrong way, is refused, and so is a time outside it',
  () => {
    assert.equal(
      refusal(edits(), rangeUpdate('triage', 2.5, 6, 'hours')),
      '8 in 10 visits would take 2.5 to 6 hours, which leaves out the 2 hours it usually takes: change that first',
    );
    assert.equal(
      refusal(edits(), rangeUpdate('triage', 1.5, 1, 'hours')),
      'the slowest of 8 in 10 visits, 1 hour, would be quicker than the quickest, 1.5 hours',
    );
    assert.equal(
      refusal(edits(), rangeUpdate('triage', 0, 3, 'hours')),
      'the quickest of 8 in 10 visits needs to take more than 0 hours',
    );
    const set = edits(rangeUpdate('triage', 1.5, 3, 'hours'));
    assert.equal(
      refusal(set, takesUpdate('triage', 4, 'hours')),
      '4 hours is outside the 1.5 to 3 hours that 8 in 10 visits take: change those first',
    );
    assert.equal(refusal(set, takesUpdate('triage', 2.5, 'hours')), undefined, 'a time within it is taken');
  },
);

await c.check('the visits drawn follow the range set, and so do the figures', () => {
  const step = (flow: Flow) => flow.steps.find(s => s.id === 'triage') ?? assert.fail('no triage');
  const draws = (flow: Flow) =>
    Array.from({ length: 4000 }, (_, i) => {
      const kase = { id: `made-${i + 1}`, name: '', values: {}, choices: {}, takes: {}, cards: [] };
      return visited(step(flow), kase, 1, { run: 1, n: i + 1 }).takes;
    }).toSorted((a, b) => a - b);
  // the slowest of 8 in 10 over the quickest, as drawn
  const spread = (flow: Flow) => {
    const d = draws(flow);
    return (d[Math.floor(0.9 * d.length)] ?? 0) / (d[Math.floor(0.1 * d.length)] ?? 1);
  };
  const wide = edits(rangeUpdate('triage', 1, 4, 'hours')).base;
  const narrow = edits(rangeUpdate('triage', 1.8, 2.2, 'hours')).base;
  assert.ok(Math.abs(spread(wide) - 4) < 0.25, `wide: ${spread(wide)}`);
  assert.ok(Math.abs(spread(narrow) - 2.2 / 1.8) < 0.05, `narrow: ${spread(narrow)}`);
  assert.ok(ratioOf(sigmaOf(step(wide))) > ratioOf(sigmaOf(step(edits().base))), 'wider than the guess');
  assert.notEqual(finished(wide), finished(edits().base), 'the figures move');
});

c.done();
