// What the forms for a limit, how often a choice is made and a shorter way offer, with no app: the people who do a step, the
// boxes a limit starts from and what they read as, the choices whose share can be set, the steps a shorter way can leave from,
// what it can leave and where it can go. Each is in the flow's own names, never an id, and every one offered is one the engine
// accepts, so nothing is left out when it is tried. Shares and shorter ways are offered only where the flow has a volume. On the
// pilots flow.
import assert from 'node:assert';
import { routeFlow } from '../src/kit/process/engine/routeTry.ts';
import { shareFlow } from '../src/kit/process/engine/shareTry.ts';
import {
  limitBoxes,
  limitFrom,
  limitPeople,
  percentBox,
  percentFrom,
  routeFrom,
  routeOf,
  routeSteps,
  routeTo,
  shareOptions,
  shareWords,
} from '../src/kit/process/views/volumeOptions.ts';
import { checks } from './support/checks.ts';
import { pilots } from './support/simPilots.ts';
import { move, step, tiny } from './support/tinyFlow.ts';

const flow = pilots();
const c = checks();

await c.check('a limit is offered to the people who do a step, and starts from the one they have', () => {
  const lonely = tiny({
    people: [
      { id: 'p', name: 'P' },
      { id: 'q', name: 'Q', role: 'Nobody’s' },
    ],
    steps: [step('a', 1)],
    ends: [{ id: 'end', name: 'End' }],
    moves: [move('a', 'end')],
  });
  assert.deepEqual(limitPeople(lonely), [{ value: 'p', label: 'P · ' }]);
  assert.deepEqual(
    limitPeople(flow).map(p => p.value),
    ['owner', 'triage', 'assessors', 'security', 'legal', 'board'],
  );
  assert.equal(limitPeople(flow).find(p => p.value === 'legal')?.label, 'Legal · Legal review');
  assert.deepEqual(limitBoxes(flow, 'legal'), {
    kind: 'handles',
    cases: '3',
    per: 'week',
    everyWeeks: '',
    upTo: '',
    count: '',
  });
  assert.deepEqual(limitBoxes(flow, 'triage'), {
    kind: 'handles',
    cases: '3',
    per: 'day',
    everyWeeks: '',
    upTo: '',
    count: '',
  });
  assert.deepEqual(limitBoxes(flow, 'board'), {
    kind: 'meets',
    cases: '',
    per: 'week',
    everyWeeks: '4',
    upTo: '10',
    count: '',
  });
  assert.deepEqual(limitBoxes(flow, 'owner'), {
    kind: 'handles',
    cases: '',
    per: 'week',
    everyWeeks: '',
    upTo: '',
    count: '',
  });
});

await c.check('what is typed for a limit reads as one only when each number is a whole number above 0', () => {
  const boxes = limitBoxes(flow, 'legal');
  assert.deepEqual(limitFrom({ ...boxes, cases: '6' }), { kind: 'handles', cases: 6, per: 'week' });
  assert.deepEqual(limitFrom({ ...boxes, cases: '6', per: 'day' }), { kind: 'handles', cases: 6, per: 'day' });
  for (const cases of ['', ' ', '0', '2.5', '-1', 'six'])
    assert.equal(limitFrom({ ...boxes, cases }), undefined, cases);
  const meets = { ...boxes, kind: 'meets' as const, everyWeeks: '2', upTo: '5' };
  assert.deepEqual(limitFrom(meets), { kind: 'meets', everyWeeks: 2, upTo: 5 });
  assert.equal(limitFrom({ ...meets, upTo: '' }), undefined);
  assert.equal(limitFrom({ ...meets, everyWeeks: '1.5' }), undefined);
  assert.deepEqual(limitFrom({ ...boxes, kind: 'none', cases: '' }), { kind: 'none' });
});

await c.check('a share is typed in per cent, to the hundredth, and read as the part of the whole it is', () => {
  assert.equal(percentFrom('15'), 0.15);
  assert.equal(percentFrom('12.5'), 0.125);
  assert.equal(percentFrom('100'), 1);
  assert.equal(percentFrom('33.33'), 0.3333);
  for (const text of ['', ' ', '0', '-5', '101', 'lots']) assert.equal(percentFrom(text), undefined, text);
  assert.equal(percentFrom('0', true), 0, 'a choice may be made none of the time');
  assert.equal(percentFrom('-1', true), undefined);
  assert.equal(percentBox(0.425), '42.5');
  assert.equal(percentBox(0.35), '35');
});

await c.check(
  'the choices whose share can be set are those at a step with another choice, with where they are and what they are',
  () => {
    const options = shareOptions(flow);
    assert.deepEqual(
      options.map(o => o.label),
      [
        'Triage the idea: Send back for detail, now 35%',
        'Triage the idea: Decline, now 20%',
        'Triage the idea: Pass on, now 45%',
        'Assess the pilot: Decline, now 15%',
        'Assess the pilot: Pass on, now 85%',
      ],
    );
    assert.deepEqual(
      options.map(o => [o.step, o.choice]),
      [
        ['triage', 'Send back for detail'],
        ['triage', 'Decline'],
        ['triage', 'Pass on'],
        ['assessment', 'Decline'],
        ['assessment', 'Pass on'],
      ],
    );
    assert.equal(new Set(options.map(o => o.value)).size, options.length, 'each has a value of its own');
    assert.deepEqual(shareOptions({ ...flow, volume: undefined }), [], 'a flow with no volume has none');
    for (const o of options)
      assert.equal(typeof shareFlow(flow, { kind: 'share', step: o.step, choice: o.choice, of: 0.5 }), 'object');
  },
);

await c.check('what a share does to the others is said in words', () => {
  const t = { kind: 'share', step: 'triage', choice: 'Send back for detail', of: 0.15 } as const;
  assert.equal(shareWords(flow, t), 'Pass on goes from 45% to 65%.');
  assert.equal(
    shareWords(flow, { kind: 'share', step: 'triage', choice: 'Pass on', of: 0.5 }),
    'Send back for detail goes from 35% to 31.8% and Decline goes from 20% to 18.2%.',
  );
  assert.equal(shareWords(flow, { ...t, of: 0.35 }), '', 'one that changes nothing says nothing');
  assert.equal(shareWords(flow, { ...t, step: 'nowhere' }), '');
});

await c.check(
  'a shorter way is offered where the flow has a volume, from a choice some case takes, to a step that comes later or an end',
  () => {
    assert.deepEqual(routeSteps({ ...flow, volume: undefined }), []);
    assert.deepEqual(
      routeSteps(flow).map(s => s.value),
      ['triage', 'detail', 'assessment', 'security', 'legal', 'decide'],
    );
    assert.deepEqual(routeFrom(flow, 'assessment'), [
      { value: 'Decline', label: 'Decline (15% of the ideas here)' },
      { value: 'Pass on', label: 'Pass on (85% of the ideas here)' },
    ]);
    assert.deepEqual(routeFrom(flow, 'security'), [{ value: '', label: 'Go on to Review it for legal' }]);
    assert.deepEqual(
      routeTo(flow, 'assessment', 'Pass on').map(t => t.value),
      ['legal', 'decide', 'approved', 'declined'],
      'steps first, and not Security, which it goes to already',
    );
    assert.deepEqual(
      routeTo(flow, 'assessment', 'Pass on').map(t => t.label),
      [
        'Review it for legal · Legal',
        'Decide at the board · Governance board',
        'Pilot approved · end',
        'Idea declined · end',
      ],
    );
    assert.deepEqual(routeTo(flow, 'decide', undefined), [{ value: 'declined', label: 'Idea declined · end' }]);
    assert.deepEqual(
      routeFrom(flow, 'detail').map(o => o.value),
      [''],
      'a way on can be taken from',
    );
    assert.deepEqual(routeFrom(flow, 'nowhere'), []);
  },
);

await c.check('every shorter way offered is one the engine accepts, and what is typed reads as the try', () => {
  for (const s of routeSteps(flow))
    for (const from of routeFrom(flow, s.value))
      for (const to of routeTo(flow, s.value, from.value === '' ? undefined : from.value)) {
        const t = routeOf(s.value, from.value, to.value, '25', 'Quick');
        assert.ok(t, `${s.value} ${from.value} ${to.value}`);
        assert.equal(typeof routeFlow(flow, t), 'object', `${s.value} ${from.value} ${to.value}`);
      }
  assert.deepEqual(routeOf('assessment', 'Pass on', 'approved', '50', ' Low risk '), {
    kind: 'route',
    step: 'assessment',
    choice: 'Pass on',
    to: 'approved',
    words: 'Low risk',
    of: 0.5,
  });
  assert.deepEqual(routeOf('security', '', 'decide', '25', 'Light touch'), {
    kind: 'route',
    step: 'security',
    to: 'decide',
    words: 'Light touch',
    of: 0.25,
  });
  assert.equal(routeOf('assessment', 'Pass on', 'approved', '', 'Low risk'), undefined, 'no number');
  assert.equal(routeOf('assessment', 'Pass on', 'approved', '50', '  '), undefined, 'no words');
  assert.equal(routeOf('assessment', 'Pass on', '', '50', 'Low risk'), undefined, 'nowhere to go');
});

c.done();
console.log('FLOW VOLUME OPTIONS OK');
