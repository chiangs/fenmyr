// What Simulate says it assumes, with no app: a row for every number the runs are made from with its value in words and where it
// came from (the card's own title when a part of the flow was made from that card alone, else that a card said it, never a
// made-up name), a number nobody said marked as a guess with why, a step's time and how far it varies among them, what someone
// said in a request or set with a control, no limit as a guess for someone on the main path, who else has no limit in one line
// at the end, the line at the top that counts the guesses, and while a change is tried, which numbers it sets and which are
// still guesses. On the pilots flow, and the clearance flow, whose choices nobody gave a share.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { applyTries } from '../src/kit/process/engine/tries.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { part, personOf, pilots, pilotsRaw, stepOf } from './support/simPilots.ts';

const c = checks();

await c.check(
  'every number is a row with its value in words, the guesses marked with why, and the top counts them',
  () => {
    const { top, rows, nolimit } = assumedOf(pilots());
    // each step that takes time varies a little around it, as no card says how much: six guesses of the ten; and no card says
    // when the people with a limit work, which is one more
    assert.equal(top, '10 of these 25 are guesses. The results are only as good as they are.');
    const varies = (from: string): [string, boolean, string] => [
      `8 in 10 visits take ${from}`,
      true,
      'No card says how much it varies, so it varies a little',
    ];
    assert.deepEqual(
      rows.map(r => [r.label, r.value, r.guess, r.where]),
      [
        ['How many come in', '6 ideas a week for 26 weeks', false, 'From a card on the board'],
        ['When they come in', 'in the office day, Monday to Friday', false, 'From a card on the board'],
        ['Triage the idea', 'takes 2 hours', false, 'From “Triage the idea”'],
        ['Triage the idea', ...varies('1.1 to 3.7 hours')],
        ['Send back for detail, after Triage the idea', '35%', false, 'From a card on the board'],
        ['Decline, after Triage the idea', '20%', true, 'No card says how often'],
        ['Pass on, after Triage the idea', '45%', false, 'What the other choices leave'],
        ['Triage team', 'handles 3 a day', false, 'From a card on the board'],
        ['Add the missing detail', 'takes 2 days', true, 'No card says how long it takes'],
        ['Add the missing detail', ...varies('1.1 to 3.7 days')],
        ['Assess the pilot', 'takes 8 hours', false, 'From “Assess the pilot”'],
        ['Assess the pilot', ...varies('4.4 to 14.7 hours')],
        ['Decline, after Assess the pilot', '15%', true, 'No card says how often'],
        ['Pass on, after Assess the pilot', '85%', false, 'What the other choices leave'],
        ['Assessment team', 'handles 8 a week', false, 'From a card on the board'],
        ['Review its security', 'takes 16 hours', false, 'From “Review its security”'],
        ['Review its security', ...varies('8.7 to 29.3 hours')],
        ['Security', 'handles 6 a week', false, 'From a card on the board'],
        ['Review it for legal', 'takes 24 hours', false, 'From “Review it for legal”'],
        ['Review it for legal', ...varies('13.1 to 44 hours')],
        ['Legal', 'handles 3 a week', false, 'From a card on the board'],
        ['Decide at the board', 'takes 2 hours', false, 'From “Decide at the board”'],
        ['Decide at the board', ...varies('1.1 to 3.7 hours')],
        ['Governance board', 'meets every 4 weeks and takes up to 10', false, 'From a card on the board'],
        [
          'Idea owner, Triage team, Assessment team, Security, Legal and Governance board',
          'work 09:00 to 17:00',
          true,
          'No card says when they work, so an office day',
        ],
      ],
    );
    assert.equal(nolimit, 'No limit: Idea owner');
  },
);

await c.check(
  'a card is named by its own title when a part of the flow was made from it alone, and never by a made-up name',
  () => {
    const raw = pilotsRaw();
    Object.assign(part(raw, 'volume'), { cards: ['triage-step'] });
    assert.equal(assumedOf(readFlow(raw)).rows[0]?.where, 'From “Triage the idea”');
    Object.assign(part(raw, 'volume'), { cards: ['triage-step', 'assessment-step'] });
    assert.equal(assumedOf(readFlow(raw)).rows[0]?.where, 'From “Triage the idea” and “Assess the pilot”');
    Object.assign(part(raw, 'volume'), { cards: ['triage-step', 'somewhere'] });
    assert.equal(assumedOf(readFlow(raw)).rows[0]?.where, 'From 2 cards on the board');
  },
);

await c.check('a number the person gave in a request, or set with a control, is no guess and says who said it', () => {
  const raw = pilotsRaw();
  Object.assign(part(raw, 'volume'), { cards: [], source: 'request' });
  const asked = assumedOf(readFlow(raw));
  assert.deepEqual([asked.rows[0]?.guess, asked.rows[0]?.where], [false, 'You gave this in a request']);
  assert.equal(asked.top, '10 of these 25 are guesses. The results are only as good as they are.');
  const set = withTweaks(pilots(), {
    'flow.volume.perWeek': 3,
    'flow.moves.triage-decline.share': 0.1,
    'flow.steps.detail.takes': 24,
  });
  assert.deepEqual(set.ignored, []);
  const got = assumedOf(set.flow);
  assert.deepEqual(
    got.rows.slice(0, 1).map(r => [r.value, r.guess, r.where]),
    [['3 ideas a week for 26 weeks', false, 'You set this']],
  );
  const declined = got.rows.find(r => r.label === 'Decline, after Triage the idea');
  assert.deepEqual([declined?.value, declined?.guess, declined?.where], ['10%', false, 'You set this']);
  const detail = got.rows.find(r => r.label === 'Add the missing detail');
  assert.deepEqual([detail?.value, detail?.guess, detail?.where], ['takes 24 hours', false, 'You set this']);
  assert.equal(
    got.top,
    '8 of these 25 are guesses. The results are only as good as they are.',
    'how far each step varies',
  );
  const timed = pilotsRaw();
  Object.assign(stepOf(timed, 'detail'), { takesSaid: { cards: [], source: 'request' } });
  const told = assumedOf(readFlow(timed)).rows.find(r => r.label === 'Add the missing detail');
  assert.deepEqual([told?.guess, told?.where], [false, 'You gave this in a request'], 'a step time too');
});

await c.check(
  'with nothing guessed the top says so, and no limit is a guess on the main path and listed off it',
  () => {
    const raw = pilotsRaw();
    const moves = raw.moves;
    assert.ok(Array.isArray(moves));
    for (const m of moves) if (m.share) m.share = { of: m.share.of, cards: ['said'] };
    Object.assign(stepOf(raw, 'detail'), { takesSaid: { cards: ['said'] } });
    const steps = raw.steps;
    assert.ok(Array.isArray(steps));
    for (const s of steps) if (s.takes > 0) s.takesRange = { from: s.takes / 2, to: s.takes * 2, cards: ['said'] };
    for (const id of ['owner', 'triage', 'assessors', 'security', 'legal', 'board'])
      personOf(raw, id).hours = { from: 9, to: 17, cards: ['said'] };
    // cases that come in at any hour follow no office day, which nobody's hours do either
    Object.assign(part(raw, 'volume'), { arrive: { at: 'always', cards: ['said'] } });
    assert.equal(assumedOf(readFlow(raw)).top, 'None of these 30 is a guess.');
    // with no limit, and no step of theirs that says it is work, the hours Legal works are listed all the same, since each step
    // of theirs is done in them
    delete personOf(raw, 'legal').handles;
    const got = assumedOf(readFlow(raw));
    assert.equal(got.top, '1 of these 30 is a guess. The results are only as good as it is.');
    assert.ok(
      got.rows.some(r => r.key === 'hours:legal'),
      'Legal’s hours',
    );
    const legal = got.rows.find(r => r.key === 'limit:legal');
    assert.deepEqual(
      [legal?.label, legal?.value, legal?.guess, legal?.where, legal?.edit],
      [
        'Legal',
        'No limit',
        true,
        'No card says what they can take on, so nothing waits for them',
        { kind: 'nolimit', person: 'legal', name: 'Legal' },
      ],
      'most ideas reach Legal, so no limit there is a guess, in its row with a way to give one',
    );
    assert.equal(
      got.nolimit,
      'No limit: Idea owner',
      'most are never sent back to the idea owner, who is listed at the end',
    );
    personOf(raw, 'legal').system = true;
    const system = assumedOf(readFlow(raw));
    assert.deepEqual(
      [system.top, system.nolimit],
      ['None of these 28 is a guess.', 'No limit: Idea owner, Legal'],
      'a system',
    );
  },
);

await c.check('a flow with no volume has no rows and no one without a limit', () => {
  const raw = pilotsRaw();
  delete raw.volume;
  const got = assumedOf(readFlow(raw));
  assert.deepEqual([got.rows, got.nolimit], [[], null]);
});

await c.check(
  'a number a change being tried sets is no guess, and a guess it moves or brings in is not said to be set',
  () => {
    const SET = 'Set by a change you are trying';
    const clearance = readFlow({
      volume: { perWeek: 5, weeks: 20, cards: ['x'] },
      ...JSON.parse(fs.readFileSync('tests/fixtures/flow/clearance.flow.json', 'utf8')),
    });
    // the adjudicator's three choices share evenly, and the change sets one of them, so the other two share what it leaves
    const grant = applyTries(clearance, [{ kind: 'share', step: 'adjudicate', choice: 'Grant', of: 0.1 }]).flow;
    const rows = assumedOf(grant, { base: clearance }).rows.filter(r => r.label.endsWith('after Adjudicator decides'));
    assert.deepEqual(
      rows.map(r => [r.label, r.value, r.guess, r.where, r.edit]),
      [
        ['Grant, after Adjudicator decides', '10%', false, SET, undefined],
        [
          'Refuse, after Adjudicator decides',
          '45%',
          true,
          'No card says how often, so the choices share evenly, and a change you are trying moves it',
          undefined,
        ],
        [
          'Ask for more, after Adjudicator decides',
          '45%',
          true,
          'No card says how often, so the choices share evenly, and a change you are trying moves it',
          undefined,
        ],
      ],
    );
    // fewer ideas passed on puts the Idea owner's step on the main path, so their no limit becomes a guess the change didn't set
    const flow = pilots();
    const fewer = applyTries(flow, [{ kind: 'share', step: 'triage', choice: 'Pass on', of: 0.1 }]).flow;
    const owner = assumedOf(fewer, { base: flow }).rows.find(r => r.label === 'Idea owner');
    assert.deepEqual(
      [owner?.value, owner?.guess, owner?.where, owner?.edit?.kind],
      ['No limit', true, 'No card says what they can take on, so nothing waits for them', 'nolimit'],
    );
    const both = (tried: Flow, base: Flow) => assumedOf(tried, { base }).rows.filter(r => r.guess && r.where === SET);
    assert.deepEqual(
      [both(grant, clearance), both(fewer, flow)],
      [[], []],
      'no row is both set by the change and a guess',
    );
  },
);

c.done();
