// What a number typed into Simulate's panel does, with no app: the words read as a number or refused with why, the controls each
// kind of number sets (a pair for what a person handles or when they meet), the others at a step that moves with a share, a
// number put back, what the flow the controls give would refuse, and the words of a row that was changed (what it was, the
// others that moved with it, a number a change being tried sets) and of the card it came from. On the pilots flow.
import assert from 'node:assert';
import type { CardNames } from '../src/kit/process/engine/cardNames.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import {
  awayUpdate,
  type Edits,
  limitUpdate,
  putBackUpdate,
  readNumber,
  refusal,
  shareUpdate,
  takesUpdate,
  timeShown,
  volumeUpdate,
} from '../src/kit/process/views/simEdits.ts';
import { fromWords } from '../src/kit/process/views/simFrom.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { part, pilots, pilotsRaw } from './support/simPilots.ts';

const c = checks();

// the pilots flow with a share for every choice at Triage, so that its choices move together: Send back 35%, Decline 20%
// and Pass on 45%
const fullRaw = () => {
  const raw = pilotsRaw();
  const moves = raw.moves;
  assert.ok(Array.isArray(moves));
  const pass = moves.find(m => m.id === 'triage-assess');
  assert.ok(pass);
  pass.share = { of: 0.45, cards: ['triage-pass'] };
  return raw;
};
const open = pilots();
const full = readFlow(fullRaw());
const DECLINE = 'flow.moves.triage-decline.share';
const DETAIL = 'flow.moves.triage-detail.share';
const PASS = 'flow.moves.triage-assess.share';

const edits = (written: Flow, controls: Record<string, unknown> = {}): Edits => {
  const set = withTweaks(written, controls);
  return { written, base: set.flow, controls, ignored: set.ignored };
};
const shareEdit = (e: Edits, choice: string) => {
  const row = assumedOf(e.base).rows.find(r => r.label === `${choice}, after Triage the idea`);
  assert.ok(row?.edit?.kind === 'share', `${choice} has a share to change`);
  return row.edit;
};

await c.check('what is typed is read as a number of its kind, or refused with why', () => {
  assert.deepEqual(
    ['6', ' 2.5 ', '.5', '0', 'six', '-1', '1e3', ''].map(t => readNumber(t, 'perWeek')),
    [
      6,
      2.5,
      0.5,
      'Use a number above 0, such as 6 or 2.5.',
      'Use a number above 0, such as 6 or 2.5.',
      'Use a number above 0, such as 6 or 2.5.',
      'Use a number above 0, such as 6 or 2.5.',
      'Use a number above 0, such as 6 or 2.5.',
    ],
  );
  assert.deepEqual(
    ['35', '35%', ' 33.3 %', '0', '100', '101', 'half', '-5'].map(t => readNumber(t, 'percent')),
    [0.35, 0.35, 0.333, 0, 1, ...Array(3).fill('Use a percentage from 0 to 100, such as 35.')],
  );
  assert.deepEqual(
    ['1', '26', '104', '0', '105', '2.5'].map(t => readNumber(t, 'weeks')),
    [1, 26, 104, ...Array(3).fill('Use a whole number of weeks from 1 to 104.')],
  );
  assert.deepEqual(
    ['4', '52', '53', '0'].map(t => readNumber(t, 'everyWeeks')),
    [4, 52, ...Array(2).fill('Use a whole number of weeks from 1 to 52.')],
  );
  for (const kind of ['cases', 'upTo'] as const)
    assert.deepEqual(
      ['3', '0', '2.5', 'a few'].map(t => readNumber(t, kind)),
      [3, ...Array(3).fill('Use a whole number above 0.')],
    );
});

await c.check('a role’s limit is set as a pair and taken away as a pair, and a volume one number at a time', () => {
  assert.deepEqual(volumeUpdate('perWeek', 4), { 'flow.volume.perWeek': 4 });
  assert.deepEqual(volumeUpdate('weeks', 12), { 'flow.volume.weeks': 12 });
  assert.deepEqual(limitUpdate('legal', 'handles', 5, 'day'), {
    'flow.people.legal.handles.cases': 5,
    'flow.people.legal.handles.per': 'day',
  });
  assert.deepEqual(limitUpdate('board', 'meets', 2, 8), {
    'flow.people.board.meets.everyWeeks': 2,
    'flow.people.board.meets.upTo': 8,
  });
  assert.deepEqual(awayUpdate('legal', 'handles'), {
    'flow.people.legal.handles.cases': null,
    'flow.people.legal.handles.per': null,
  });
  assert.deepEqual(awayUpdate('board', 'meets'), {
    'flow.people.board.meets.everyWeeks': null,
    'flow.people.board.meets.upTo': null,
  });
});

await c.check(
  'a share at a step that moves together sets one control, and all the others in proportion when none is left',
  () => {
    const start = edits(full);
    assert.deepEqual(shareUpdate(start, shareEdit(start, 'Decline'), 0.3), { [DECLINE]: 0.3 }, 'the others follow');
    assert.deepEqual(
      shareUpdate(edits(open), shareEdit(edits(open), 'Decline'), 0.3),
      { [DECLINE]: 0.3 },
      'where one takes what is left, nothing else is set',
    );
    // Send back and Decline are set already, so Pass on is the last left, and setting it moves them both
    const held = edits(full, { [DETAIL]: 0.5, [DECLINE]: 0.1 });
    const second = shareUpdate(held, shareEdit(held, 'Pass on'), 0.6);
    assert.deepEqual(second, { [PASS]: 0.6, [DETAIL]: 0.333333, [DECLINE]: 0.066667 });
    const after = withTweaks(full, { ...held.controls, ...second });
    assert.deepEqual(after.ignored, []);
    const total = assumedOf(after.flow)
      .rows.filter(r => r.edit?.kind === 'share' && r.edit.step === 'triage')
      .reduce((sum, r) => sum + (r.edit?.kind === 'share' ? r.edit.of : 0), 0);
    assert.ok(Math.abs(total - 1) < 1e-9, `they add up to ${total}`);
  },
);

await c.check('a number is put back to what the flow said: a share with the others it moved, a limit whole', () => {
  const moved = edits(full, { [DECLINE]: 0.3 });
  const back = putBackUpdate(moved, shareEdit(moved, 'Decline'));
  assert.deepEqual(back, { [DETAIL]: 0.35, [DECLINE]: 0.2, [PASS]: 0.45 });
  assert.deepEqual(withTweaks(full, { ...moved.controls, ...back }).flow, full, 'and the flow is as it was written');
  const alone = edits(open, { [DECLINE]: 0.3 });
  assert.deepEqual(
    putBackUpdate(alone, shareEdit(alone, 'Decline')),
    { [DECLINE]: 0.2 },
    'where one takes what is left, one',
  );
  // a limit changed from handles to meets, and put back
  const swapped = edits(open, {
    'flow.people.legal.handles.cases': null,
    'flow.people.legal.handles.per': null,
    'flow.people.legal.meets.everyWeeks': 2,
    'flow.people.legal.meets.upTo': 5,
  });
  const undo = putBackUpdate(swapped, { kind: 'limit', person: 'legal' });
  assert.deepEqual(undo, {
    'flow.people.legal.handles.cases': 3,
    'flow.people.legal.handles.per': 'week',
    'flow.people.legal.meets.everyWeeks': null,
    'flow.people.legal.meets.upTo': null,
  });
  assert.deepEqual(withTweaks(open, { ...swapped.controls, ...undo }).flow.people, open.people);
  // a limit given to someone who had none goes back to none, with only the controls that were set
  const given = edits(open, { 'flow.people.owner.handles.cases': 2, 'flow.people.owner.handles.per': 'day' });
  assert.deepEqual(putBackUpdate(given, { kind: 'limit', person: 'owner' }), {
    'flow.people.owner.handles.cases': null,
    'flow.people.owner.handles.per': null,
  });
  assert.deepEqual(
    putBackUpdate(edits(open), { kind: 'limit', person: 'owner' }),
    {},
    'and nothing is set that was not',
  );
  assert.deepEqual(
    putBackUpdate(edits(open, { 'flow.volume.perWeek': 9 }), {
      kind: 'volume',
      one: 'idea',
      many: 'ideas',
      perWeek: 9,
      weeks: 26,
    }),
    {
      'flow.volume.perWeek': 6,
      'flow.volume.weeks': 26,
    },
  );
});

await c.check('a step’s time is typed in hours, days or weeks, is the person’s own once set, and is put back', () => {
  assert.deepEqual(
    ['2', ' 1.5 ', '0', '-1', 'two', ''].map(t => readNumber(t, 'time')),
    [2, 1.5, 0, ...Array(3).fill('Use a number of 0 or more, such as 2 or 1.5.')],
  );
  assert.deepEqual(
    [timeShown(48), timeShown(24), timeShown(24, 'days'), timeShown(2, 'weeks'), timeShown(504, 'days')],
    [
      { figure: 2, unit: 'days' },
      { figure: 24, unit: 'hours' },
      { figure: 1, unit: 'days' },
      { figure: 2, unit: 'hours' },
      { figure: 21, unit: 'days' },
    ],
    'in the unit chosen while the time reads in it, and else in the one it reads best in',
  );
  assert.deepEqual(takesUpdate('detail', 1, 'days'), { 'flow.steps.detail.takes': 24 });
  assert.deepEqual(takesUpdate('detail', 1.5, 'weeks'), { 'flow.steps.detail.takes': 252 });
  const row = (e: Edits) => assumedOf(e.base, { written: open }).rows.find(r => r.key === 'takes:detail');
  const edit = row(edits(open))?.edit;
  assert.deepEqual(edit, { kind: 'takes', step: 'detail', name: 'Add the missing detail', hours: 48 });
  const set = edits(open, takesUpdate('detail', 1, 'days'));
  assert.deepEqual(set.ignored, []);
  assert.deepEqual(set.base.steps.find(s => s.id === 'detail')?.takesSaid, { cards: [], source: 'control' });
  const changed = row(set);
  assert.deepEqual(
    [changed?.value, changed?.guess, changed?.where, changed?.was],
    ['takes 24 hours', false, 'You set this', 'Was 2 days. No card says how long it takes'],
  );
  assert.ok(edit);
  const back = putBackUpdate(set, edit);
  assert.deepEqual(back, { 'flow.steps.detail.takes': 48 });
  assert.deepEqual(withTweaks(open, { ...set.controls, ...back }).flow, open, 'and the flow is as it was written');
  assert.equal(refusal(edits(open), { 'flow.steps.detail.takes': -1 }), 'needs a number of hours');
});

await c.check('what the flow would not take is said before it is set, with the engine’s own why', () => {
  const start = edits(open);
  assert.equal(refusal(start, { [DECLINE]: 0.3 }), undefined);
  assert.equal(
    refusal(start, { [DECLINE]: 0.7 }),
    'would make the shares of the choices at Triage the idea add up to 105%, more than 100%: lower another choice first',
  );
  assert.equal(refusal(start, volumeUpdate('weeks', 104)), undefined, 'a volume the flow can take is taken');
  assert.equal(
    refusal(start, volumeUpdate('perWeek', 100)),
    '26 weeks of 100 a week make 2600 cases on average, and at most 2000 are made: lower it',
  );
  assert.equal(
    refusal(start, limitUpdate('board', 'handles', 2, 'week')),
    'has meets, and a role has handles or meets, not both: take meets away first',
  );
  assert.equal(
    refusal(start, { ...awayUpdate('board', 'meets'), ...limitUpdate('board', 'handles', 2, 'week') }),
    undefined,
    'both at once fit',
  );
  assert.equal(
    refusal(edits(full), { [DETAIL]: 0.4, [DECLINE]: 0.3, [PASS]: 0.2 }),
    'would leave the shares of the choices at Triage the idea adding up to 90%, not 100%: change another choice there too',
  );
  // a control the page kept before and the flow refuses is not this one's
  assert.equal(refusal(edits(open, { [DECLINE]: 0.9 }), volumeUpdate('perWeek', 5)), undefined);
});

await c.check(
  'a row the person changed says what it was, the others say they moved with it, and none is a guess',
  () => {
    const moved = edits(full, { [DECLINE]: 0.3 });
    const { rows } = assumedOf(moved.base, { written: full, base: moved.base });
    const [detail, decline, pass] = ['Send back for detail', 'Decline', 'Pass on'].map(choice =>
      rows.find(r => r.label === `${choice}, after Triage the idea`),
    );
    assert.deepEqual([decline?.value, decline?.where, decline?.guess], ['30%', 'You set this', false]);
    assert.equal(decline?.was, 'Was 20%. No card says how often');
    assert.deepEqual(
      [detail?.value, detail?.where, detail?.guess],
      ['30.6%', 'Moves with Decline so these add up to 100%', false],
    );
    assert.deepEqual([pass?.value, pass?.where], ['39.4%', 'Moves with Decline so these add up to 100%']);
    assert.equal(detail?.was, undefined, 'only what the person set has a way back');
    assert.equal(detail?.edit?.kind, 'share', 'and the others can still be set');
    const none = assumedOf(edits(open).base, { written: open });
    assert.ok(
      none.rows.every(r => r.was === undefined),
      'a flow nothing set has neither',
    );
  },
);

await c.check('a limit taken away says what it was, one given says it was none, and a volume says what it was', () => {
  const away = edits(open, awayUpdate('legal', 'handles'));
  const got = assumedOf(away.base, { written: open });
  const legal = got.rows.find(r => r.label === 'Legal');
  assert.deepEqual(
    [legal?.value, legal?.guess, legal?.was, legal?.edit?.kind],
    ['No limit', true, 'Was 3 a week. From a card on the board', 'nolimit'],
    'Legal is on the main path, so no limit is a guess there, with what it was and a way to give one',
  );
  assert.ok(legal?.edit);
  assert.deepEqual(
    putBackUpdate(away, legal.edit),
    { 'flow.people.legal.handles.cases': 3, 'flow.people.legal.handles.per': 'week' },
    'and putting it back gives the limit back',
  );
  assert.deepEqual(
    got.free.map(f => [f.id, f.was]),
    [['owner', undefined]],
    'the idea owner is off it, and listed at the end as before',
  );
  assert.equal(got.nolimit, 'No limit: Idea owner');
  const given = edits(open, limitUpdate('owner', 'handles', 2, 'day'));
  const row = assumedOf(given.base, { written: open }).rows.find(r => r.label === 'Idea owner');
  assert.deepEqual([row?.value, row?.where, row?.was], ['handles 2 a day', 'You set this', 'Was no limit']);
  const volume = assumedOf(edits(open, { 'flow.volume.perWeek': 4 }).base, { written: open }).rows[0];
  assert.deepEqual(
    [volume?.value, volume?.where, volume?.was],
    ['4 ideas a week for 26 weeks', 'You set this', 'Was 6 ideas a week for 26 weeks. From a card on the board'],
  );
});

await c.check('a number a change being tried sets is shown, said so, and has no box here', () => {
  const tried = withTweaks(open, { 'flow.people.legal.handles.cases': 6 }).flow;
  const got = assumedOf(tried, { written: open, base: open });
  const legal = got.rows.find(r => r.label === 'Legal');
  assert.deepEqual(
    [legal?.value, legal?.where, legal?.edit],
    ['handles 6 a week', 'Set by a change you are trying', undefined],
  );
  assert.ok(
    got.rows
      .filter(r => r.label !== 'Legal' && !r.key.startsWith('spread:') && !r.key.startsWith('hours:'))
      .every(r => r.edit !== undefined),
    'the others still have theirs, the steps’ times among them',
  );
  assert.ok(
    got.rows.filter(r => r.key.startsWith('spread:')).every(r => r.edit === undefined),
    'how far a step’s time varies has no box',
  );
});

await c.check(
  'where a number came from is the card by the board’s name, whatever kind it is, and never a made-up name',
  () => {
    const names: CardNames = {
      intake: { name: 'Ideas come in', type: 'note' },
      'triage-team': { name: 'Triage team', type: 'section' },
      'triage-load': { name: '', type: 'image' },
    };
    assert.equal(fromWords(open, ['intake'], names), 'From “Ideas come in”');
    assert.equal(fromWords(open, ['triage-team'], names), 'From the Triage team section');
    assert.equal(fromWords(open, ['intake', 'triage-team'], names), 'From “Ideas come in” and the Triage team section');
    assert.equal(fromWords(open, ['triage-load'], names), 'From a card on the board');
    assert.equal(fromWords(open, ['legal-load'], names), 'From a card no longer on the board');
    assert.equal(fromWords(open, ['legal-load', 'board-meets'], names), 'From 2 cards no longer on the board');
    assert.equal(
      fromWords(open, ['intake', 'triage-load', 'legal-load'], names),
      'From “Ideas come in”, a card on the board and a card no longer on the board',
    );
    assert.equal(fromWords(open, ['intake', 'intake'], names), 'From “Ideas come in”', 'a card is said once');
    // outside Fenmyr there are no names, and it is as it was
    assert.equal(fromWords(open, ['intake'], null), 'From a card on the board');
    assert.equal(fromWords(open, ['triage-step'], null), 'From “Triage the idea”');
    assert.equal(fromWords(open, ['triage-step', 'somewhere'], null), 'From 2 cards on the board');
    const row = assumedOf(open, { names }).rows.filter(r => !r.key.startsWith('spread:'));
    assert.deepEqual(row.map(r => r.where).slice(0, 6), [
      'From “Ideas come in”',
      'From a card no longer on the board',
      'From a card no longer on the board',
      'No card says how often',
      'What the other choices leave',
      'From a card on the board',
    ]);
    assert.equal(part(pilotsRaw(), 'volume').cards !== undefined, true);
  },
);

c.done();
