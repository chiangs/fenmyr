// How often each choice at a step is made, as a simulation draws it: the share a person said, and what sharesAt makes of the
// choices nobody gave one to (what is left for the only one, an equal part for each of several, nothing for an optional path),
// what parseFlow refuses of a step's shares, and the list of every number a simulation of a flow uses, step times and how far
// they vary among them, with whether each was said or guessed. No app runs.
import assert from 'node:assert';
import { type Assumption, assumptions } from '../src/kit/process/engine/assumptions.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { type Parsed, parseFlow } from '../src/kit/process/engine/parse.ts';
import { sharesAt } from '../src/kit/process/engine/shares.ts';
import { checks } from './support/checks.ts';
import { readFlow as read } from './support/readFlow.ts';
import { drop, edit, type Raw, said, sim } from './support/simFlow.ts';

const c = checks();

// the review's four moves, with the shares of the choices given by move id; a move not named has none
const review = (shares: Record<string, number | null>, more: Raw = {}): Raw => {
  let flow = sim(more);
  for (const [id, of] of Object.entries(shares))
    flow = edit(flow, 'moves', id, { share: of === null ? undefined : said(of) });
  return flow;
};
const at = (flow: Raw, step = 'review') => sharesAt(read(flow), step).map(s => [s.choice, s.share, s.from]);
const errorsOf = (flow: Raw) => {
  const p: Parsed = parseFlow(flow);
  assert.equal(p.kind, 'bad', 'it is refused');
  return p.kind === 'bad' ? p.errors : [];
};
const refuses = (flow: Raw, error: string) => {
  const errors = errorsOf(flow);
  assert.ok(errors.includes(error), `"${error}" is among:\n  ${errors.join('\n  ')}`);
};

await c.check('every choice said is its share, from its cards, or a guess when no card said it', () => {
  assert.deepEqual(at(review({ 'review-done': 0.5, 'review-refused': 0.2, 'review-check': 0.3 })), [
    ['Pass', 0.5, 'cards'],
    ['Refuse', 0.2, 'cards'],
    ['Send back', 0.3, 'cards'],
  ]);
  const guessed = review({ 'review-done': 0.5, 'review-refused': 0.5 });
  const flow = edit(guessed, 'moves', 'review-check', { share: { of: 0 } });
  assert.deepEqual(at(flow), [
    ['Pass', 0.5, 'cards'],
    ['Refuse', 0.5, 'cards'],
    ['Send back', 0, 'guess'],
  ]);
});

await c.check('the only choice nobody gave a share gets what the others leave', () => {
  assert.deepEqual(at(review({ 'review-refused': 0.2, 'review-check': 0.35 })), [
    ['Pass', 0.45, 'rest'],
    ['Refuse', 0.2, 'cards'],
    ['Send back', 0.35, 'cards'],
  ]);
  assert.deepEqual(
    at(review({ 'review-done': 1, 'review-refused': 0 }))[2],
    ['Send back', 0, 'rest'],
    'nothing left is nothing',
  );
});

await c.check('several choices with no share split what is left evenly, and with none given split all of it', () => {
  assert.deepEqual(at(review({ 'review-done': 0.4 })), [
    ['Pass', 0.4, 'cards'],
    ['Refuse', 0.3, 'even'],
    ['Send back', 0.3, 'even'],
  ]);
  assert.deepEqual(at(review({})), [
    ['Pass', 1 / 3, 'even'],
    ['Refuse', 1 / 3, 'even'],
    ['Send back', 1 / 3, 'even'],
  ]);
});

await c.check('an optional path nobody gave a share is taken by none, a guess, and is not in the even split', () => {
  const optional = edit(sim(), 'moves', 'review-check', { optional: true });
  assert.deepEqual(at(optional), [
    ['Pass', 0.5, 'even'],
    ['Refuse', 0.5, 'even'],
    ['Send back', 0, 'guess'],
  ]);
  assert.deepEqual(at(edit(optional, 'moves', 'review-refused', { share: said(0.1) })), [
    ['Pass', 0.9, 'rest'],
    ['Refuse', 0.1, 'cards'],
    ['Send back', 0, 'guess'],
  ]);
  assert.deepEqual(at(edit(optional, 'moves', 'review-check', { share: said(0.25) }))[2], ['Send back', 0.25, 'cards']);
});

await c.check('the moves of one choice carry its share together, and cards from each', () => {
  const one = edit(sim(), 'moves', 'review-sign', { share: { of: 0.6, cards: ['a'] } });
  assert.deepEqual(sharesAt(read(one), 'review')[0], { choice: 'Pass', share: 0.6, from: 'cards', cards: ['a'] });
  const both = edit(one, 'moves', 'review-done', { share: { of: 0.6, cards: ['b', 'a'] } });
  assert.deepEqual(sharesAt(read(both), 'review')[0]?.cards, ['a', 'b']);
  assert.deepEqual(at(both), [
    ['Pass', 0.6, 'cards'],
    ['Refuse', 0.2, 'even'],
    ['Send back', 0.2, 'even'],
  ]);
  assert.equal(sharesAt(read(sim()), 'check').length, 0, 'a step with no choice has none');
  assert.equal(sharesAt(read(sim()), 'nowhere').length, 0, 'nor a step that is not there');
});

await c.check('what is wrong with the shares at a step is said so the builder can write it right', () => {
  refuses(
    edit(edit(sim(), 'moves', 'review-sign', { share: said(0.3) }), 'moves', 'review-done', { share: said(0.4) }),
    'steps.review: the moves for "Pass" carry different shares (review-sign says 0.3, review-done says 0.4): a choice has one share, so make them the same, or put it on one of them',
  );
  refuses(
    review({ 'review-done': 0.6, 'review-refused': 0.5 }),
    'steps.review: the shares of its choices add up to 1.1, more than 1: lower one',
  );
  const notOne = (sum: number) =>
    `steps.review: every choice has a share and they add up to ${sum}, not 1: change one so that they do, or leave one without a share to take what is left`;
  refuses(review({ 'review-done': 0.5, 'review-refused': 0.2, 'review-check': 0.2 }), notOne(0.9));
  refuses(review({ 'review-done': 0.2, 'review-refused': 0.2, 'review-check': 0.2 }), notOne(0.6));
  refuses(review({ 'review-done': 0, 'review-refused': 0, 'review-check': 0 }), notOne(0));
});

await c.check('shares are allowed to be out by a hundredth, and a way on with no choice takes what is left', () => {
  assert.equal(
    parseFlow(review({ 'review-done': 0.33, 'review-refused': 0.33, 'review-check': 0.33 })).kind,
    'ok',
    '0.99',
  );
  assert.equal(
    parseFlow(review({ 'review-done': 0.34, 'review-refused': 0.34, 'review-check': 0.33 })).kind,
    'ok',
    '1.01',
  );
  assert.equal(
    parseFlow(review({ 'review-done': 0.3, 'review-refused': 0.3, 'review-check': 0.3 })).kind,
    'bad',
    '0.9',
  );
  assert.equal(parseFlow(review({ 'review-done': 0.6, 'review-refused': 0.41 })).kind, 'ok', 'a hundredth over 1');
  const free = edit(sim(), 'moves', 'review-sign', { choice: undefined, if: undefined });
  const alone = drop(free, 'moves', 'review-done');
  const withFree = edit(edit(alone, 'moves', 'review-refused', { share: said(0.1) }), 'moves', 'review-check', {
    share: said(0.1),
  });
  assert.equal(parseFlow(withFree).kind, 'ok', 'the way on with no choice takes the other 0.8');
});

// a flow with a volume, the amount read by a condition, a person for each step with their limit and hours, and each step's
// time and how far it varies given by a card or the request
const full = (): Raw => {
  let flow: Raw = sim({
    volume: { perWeek: 4, weeks: 10, cards: ['intake'], arrive: { at: 'office', cards: ['intake'] } },
  });
  const range = (from: number, to: number, cards: string[]) => ({
    from,
    to,
    cards,
    ...(cards.length ? {} : { source: 'request' }),
  });
  flow = edit(flow, 'steps', 'check', {
    takesSaid: { cards: ['check-time'] },
    takesRange: range(3, 6, ['check-time']),
  });
  flow = edit(flow, 'steps', 'review', {
    takesSaid: { cards: ['review-time'] },
    takesRange: range(4, 16, ['review-time']),
  });
  flow = edit(flow, 'steps', 'sign', { takesSaid: { cards: [], source: 'request' }, takesRange: range(1, 4, []) });
  flow = edit(flow, 'fields', 'amount', { mix: { from: 20, to: 9000, cards: ['spend'] } });
  flow = edit(flow, 'moves', 'review-done', { share: said(0.5) });
  flow = edit(flow, 'moves', 'review-refused', { share: said(0.2) });
  flow = edit(flow, 'moves', 'sign-done', { share: said(0.9) });
  flow = edit(flow, 'moves', 'sign-refused', { share: said(0.1) });
  flow = edit(flow, 'people', 'clerk', {
    handles: { cases: 3, per: 'day', cards: ['clerk-load'] },
    hours: { from: 8, to: 16, cards: ['clerk-hours'] },
  });
  flow = edit(flow, 'people', 'lead', {
    handles: { cases: 8, per: 'week', cards: ['lead-load'] },
    hours: { from: 9, to: 17, cards: ['lead-hours'] },
  });
  return edit(flow, 'people', 'boss', {
    meets: { everyWeeks: 4, upTo: 10, cards: ['board'] },
    hours: { from: 10, to: 14, cards: [], source: 'request' },
  });
};
// each assumption as its kind, the part it is of, its choice and where the share is from, and whether it is a guess
const kinds = (list: Assumption[]) =>
  list.map(a => [a.kind, 'id' in a ? a.id : '', 'choice' in a ? a.choice : '', 'from' in a ? a.from : '', a.guess]);

await c.check(
  'the assumptions of a flow with everything said list each number once, in the order a case meets them',
  () => {
    const list = assumptions(read(full()));
    assert.deepEqual(kinds(list), [
      ['volume', '', '', '', false],
      ['arrive', '', '', '', false],
      ['takes', 'check', '', '', false],
      ['spread', 'check', '', '', false],
      ['handles', 'clerk', '', '', false],
      ['hours', 'clerk', '', '', false],
      ['takes', 'review', '', '', false],
      ['spread', 'review', '', '', false],
      ['field', 'amount', '', '', false],
      ['choice', 'review', 'Pass', 'cards', false],
      ['choice', 'review', 'Refuse', 'cards', false],
      ['choice', 'review', 'Send back', 'rest', false],
      ['handles', 'lead', '', '', false],
      ['hours', 'lead', '', '', false],
      ['takes', 'sign', '', '', false],
      ['spread', 'sign', '', '', false],
      ['choice', 'sign', 'Sign', 'cards', false],
      ['choice', 'sign', 'Hold', 'cards', false],
      ['meets', 'boss', '', '', false],
      ['hours', 'boss', '', '', false],
      // everyone says their own, and the cases come in in an office day nobody said
      ['hours', '', '', '', true],
    ]);
    assert.deepEqual(list[0], {
      kind: 'volume',
      value: {
        perWeek: 4,
        weeks: 10,
        one: 'case',
        many: 'cases',
        cards: ['intake'],
        arrive: { at: 'office', cards: ['intake'] },
      },
      cards: ['intake'],
      guess: false,
    });
    assert.deepEqual(
      list[1],
      { kind: 'arrive', value: 'office', cards: ['intake'], guess: false },
      'when they come in, from the card that said it',
    );
    assert.deepEqual(
      list[2],
      { kind: 'takes', id: 'check', value: 4, cards: ['check-time'], guess: false },
      'a step time a card gave names that card',
    );
    assert.deepEqual(
      list[3],
      { kind: 'spread', id: 'check', value: { from: 3, to: 6 }, given: true, cards: ['check-time'], guess: false },
      'how far it varies, from the card that said it',
    );
    assert.deepEqual(
      list[14],
      { kind: 'takes', id: 'sign', value: 2, cards: [], source: 'request', guess: false },
      'and one the request gave says so',
    );
    assert.deepEqual(list[8], {
      kind: 'field',
      id: 'amount',
      value: { from: 20, to: 9000, cards: ['spend'] },
      cards: ['spend'],
      guess: false,
    });
    assert.deepEqual(list.at(-2), {
      kind: 'hours',
      id: 'boss',
      value: { from: 10, to: 14 },
      people: ['boss'],
      cards: [],
      source: 'request',
      guess: false,
    });
    assert.deepEqual(list[11], {
      kind: 'choice',
      id: 'review',
      choice: 'Send back',
      value: 0.3,
      from: 'rest',
      cards: [],
      guess: false,
    });
  },
);

await c.check(
  'with nothing said every number is a guess, and so is no limit, but only for people on the main path',
  () => {
    // as a flow written before a step's time could say who gave it: every step time in it is a guess
    const none = sim({ volume: { perWeek: 4 } });
    const list = assumptions(read(none));
    assert.deepEqual(kinds(list), [
      ['volume', '', '', '', true],
      ['arrive', '', '', '', true],
      ['takes', 'check', '', '', true],
      ['spread', 'check', '', '', true],
      ['nolimit', 'clerk', '', '', true],
      ['takes', 'review', '', '', true],
      ['spread', 'review', '', '', true],
      ['field', 'amount', '', '', true],
      ['choice', 'review', 'Pass', 'even', true],
      ['choice', 'review', 'Refuse', 'even', true],
      ['choice', 'review', 'Send back', 'even', true],
      ['nolimit', 'lead', '', '', true],
      ['takes', 'sign', '', '', true],
      ['spread', 'sign', '', '', true],
      ['choice', 'sign', 'Sign', 'even', true],
      ['choice', 'sign', 'Hold', 'even', true],
      ['nolimit', 'boss', '', '', false],
      ['hours', '', '', '', true],
    ]);
    assert.deepEqual(
      list[2],
      { kind: 'takes', id: 'check', value: 4, cards: [], guess: true },
      'a step time nobody gave',
    );
    assert.deepEqual(
      list[7],
      { kind: 'field', id: 'amount', value: null, cards: [], guess: true },
      'from the example cases',
    );
    assert.deepEqual(
      list[4],
      { kind: 'nolimit', id: 'clerk', value: null, steps: ['check'], cards: [], guess: true },
      'every case is checked, so the clerk is on the main path',
    );
    assert.deepEqual(
      list[1],
      { kind: 'arrive', value: 'office', cards: [], guess: true },
      'in an office day nobody said either, which the clerk, the lead and the boss work in, so it is a number of its own',
    );
    assert.deepEqual(
      list.at(-1),
      { kind: 'hours', id: '', value: { from: 9, to: 17 }, people: ['clerk', 'lead', 'boss'], cards: [], guess: true },
      'the office day they keep, asked once of them all, last',
    );
    assert.deepEqual(
      list.find(a => a.kind === 'nolimit' && a.id === 'boss'),
      { kind: 'nolimit', id: 'boss', value: null, steps: [], cards: [], guess: false },
      'most cases are never signed, so the boss is off it',
    );
    assert.deepEqual(
      list.filter(a => a.kind === 'choice').map(a => a.kind === 'choice' && a.value),
      [1 / 3, 1 / 3, 1 / 3, 0.5, 0.5],
    );
  },
);

await c.check('with half said, the guesses are the numbers no card said and the rest is not one', () => {
  let flow = sim({ volume: { perWeek: 4, cards: ['intake'], arrive: { at: 'office', cards: ['intake'] } } });
  flow = edit(flow, 'moves', 'review-done', { share: said(0.6) });
  flow = edit(flow, 'moves', 'review-refused', { share: { of: 0.1 } });
  flow = edit(flow, 'people', 'clerk', { handles: { cases: 3, per: 'day', cards: ['load'] } });
  flow = edit(flow, 'people', 'lead', { handles: { cases: 8, per: 'week' } });
  flow = edit(flow, 'steps', 'review', { takesSaid: { cards: ['review-time'] } });
  // a step time with no cards and no source is as much a guess as one with nothing beside it
  flow = edit(flow, 'steps', 'sign', { takesSaid: { cards: [] } });
  assert.deepEqual(kinds(assumptions(read(flow))), [
    ['volume', '', '', '', false],
    ['arrive', '', '', '', false],
    ['takes', 'check', '', '', true],
    ['spread', 'check', '', '', true],
    ['handles', 'clerk', '', '', false],
    ['takes', 'review', '', '', false],
    ['spread', 'review', '', '', true],
    ['field', 'amount', '', '', true],
    ['choice', 'review', 'Pass', 'cards', false],
    ['choice', 'review', 'Refuse', 'guess', true],
    ['choice', 'review', 'Send back', 'rest', false],
    ['handles', 'lead', '', '', true],
    ['takes', 'sign', '', '', true],
    ['spread', 'sign', '', '', true],
    ['choice', 'sign', 'Sign', 'even', true],
    ['choice', 'sign', 'Hold', 'even', true],
    ['nolimit', 'boss', '', '', false],
    // nobody says when the clerk and the lead work, whose limits let cases go only in their hours: an office day, once
    ['hours', '', '', '', true],
  ]);
  const rest = assumptions(read(flow)).find(a => a.kind === 'choice' && a.choice === 'Send back');
  assert.equal(rest?.kind === 'choice' && rest.value, 0.3);
});

await c.check('a field several conditions read and a person who does several steps are listed once', () => {
  let flow = sim({ volume: { perWeek: 4 } });
  flow = edit(flow, 'steps', 'sign', { by: 'lead' });
  flow = edit(flow, 'moves', 'sign-done', { if: { field: 'amount', op: '>', value: 50 } });
  flow = edit(flow, 'moves', 'review-done', { if: { not: { field: 'tier', op: '=', value: 'Gold' } } });
  const list = kinds(assumptions(read(flow)));
  const count = (kind: string, id: string) => list.filter(a => a[0] === kind && a[1] === id).length;
  assert.deepEqual([count('field', 'amount'), count('field', 'tier'), count('nolimit', 'lead')], [1, 1, 1]);
  assert.deepEqual(
    list.filter(a => a[0] === 'field').map(a => a[1]),
    ['amount', 'tier'],
    'in the order the process reads them',
  );
});

await c.check('a flow with no volume has no simulation, so no assumptions', () => {
  assert.deepEqual(assumptions(read(sim())), []);
  const flow: Flow = read(full());
  const { volume: _gone, ...rest } = flow;
  assert.deepEqual(assumptions(rest), []);
});

c.done();
