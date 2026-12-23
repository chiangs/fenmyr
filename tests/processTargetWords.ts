// What the views say of a process's target and of what people say it takes, with no app: whether a case meets the target and by
// how much (in hours, so a case over by a minute has missed it and none reads "Missed by 0 days"), the line under the Time
// headline and above the table, the gap between the map and the time people say, what the boxes of days read, the chart of
// every case, why a case keeps being sent back, and the scorecard's count of cases within the target. On a three-day flow and
// on a copy of the client onboarding flow with a target of 7 days and an actual of 14 to 21, which the shared fixture lacks.
import assert from 'node:assert';
import fs from 'node:fs';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { holdups } from '../src/kit/process/engine/time.ts';
import { applyTries } from '../src/kit/process/engine/tries.ts';
import { againstOf } from '../src/kit/process/views/againstWords.ts';
import { whyBack } from '../src/kit/process/views/backWords.ts';
import { actualNext, daysText, gapOf, readDays } from '../src/kit/process/views/plannedWords.ts';
import {
  caseStandings,
  standing,
  standingPhrase,
  standingText,
  tableLine,
  targetLabel,
  targetLine,
  timeText,
  within,
} from '../src/kit/process/views/targetWords.ts';
import { drawable, scaleOf } from '../src/kit/process/views/timeScale.ts';
import { runAll, type Tried, tryOut } from '../src/kit/process/views/tryRun.ts';
import { scorecard } from '../src/kit/process/views/tryWords.ts';
import { checks } from './support/checks.ts';
import { actual, raw } from './support/howLong.ts';
import { readFlow } from './support/readFlow.ts';

const MIN = 1 / 60;
// what the test knows is there, as the cases of a flow and the entries of a map are
const only = <T>(found: T | undefined): T => {
  assert.ok(found !== undefined, 'it is there');
  return found;
};
// a case of three days: Send offer takes a day and Set up desk two
const three = (more = {}) => readFlow(raw(more));
const runOf = (flow: Flow) => runCase(flow, only(flow.cases[0]));
const against = (hours: number, flow = three()) => standingText(standing(hours, runOf(flow)));

// the client onboarding flow with a target of 7 days and an actual of 14 to 21 days, written here and not in the fixture
const base = JSON.parse(fs.readFileSync('tests/fixtures/flow/onboarding.flow.json', 'utf8'));
const onboarding = readFlow({ ...base, target: { hours: 168 }, actual: { from: 336, to: 504 } });
const runs = onboarding.cases.map(k => runCase(onboarding, k));
const stale = onboarding.cases.findIndex(k => k.id === 'stale');
const documented = onboarding.cases.findIndex(k => k.id === 'documented');

const c = checks();

await c.check('a case on the target is met exactly, and one over or under it by a minute is not', () => {
  assert.equal(runOf(three()).hours, 72);
  assert.equal(against(72), 'Met exactly');
  assert.equal(against(72 - MIN), 'Missed by 1 min', 'the target a minute short of the case');
  assert.equal(against(72 + MIN), 'Met, with 1 min to spare');
  assert.equal(against(72 - 1e-9), 'Met exactly', 'a hundredth of a second is not a miss');
  assert.equal(against(72 - 10 / 3600), 'Missed by less than a minute', 'never "Missed by 0 days"');
});

await c.check('the amount is days to a tenth from two days and hours below, never rounded to nothing', () => {
  assert.equal(timeText(344 - 168), '7.3 days');
  assert.equal(timeText(52), '2.2 days');
  assert.equal(timeText(47), '47 hours');
  assert.equal(timeText(36), '36 hours');
  assert.equal(timeText(1), '1 hour');
  assert.equal(timeText(0.5), '30 min');
  assert.equal(timeText(48), '2 days');
  assert.equal(
    against(168, three({ cases: [{ id: 'usual', name: 'Usual', takes: { desk: 250 } }] })),
    'Missed by 4.4 days',
  );
});

await c.check(
  'the onboarding cases: stale docs misses 7 days by 8.2, as documented by 4.2, and both are told so',
  () => {
    assert.equal(standingText(standing(168, only(runs[stale]))), 'Missed by 8.2 days');
    assert.equal(standingText(standing(168, only(runs[documented]))), 'Missed by 4.2 days');
    assert.equal(within(168, runs), 0);
  },
);

await c.check('a case that stops short of an end never meets the target, and says so', () => {
  const stops = three({ moves: [{ id: 'm1', from: 'offer', to: 'desk', cards: [] }] });
  const o = runOf(stops);
  assert.equal(o.end, undefined);
  assert.deepEqual(standing(9999, o), { kind: 'stops' });
  assert.equal(standingText(standing(9999, o)), 'Stops short of an end');
  assert.equal(within(9999, [o]), 0, 'even with all the time in the world');
});

await c.check('the line under the headline says the target and where the case stands, and what a change did', () => {
  const t = { hours: 168, cards: [] };
  const missed = standing(168, only(runs[stale]));
  assert.equal(targetLine(t, missed), 'The target is 7 days: missed by 8.2 days');
  assert.equal(targetLine(t, { kind: 'met', spare: 52 }), 'The target is 7 days: met, with 2.2 days to spare');
  assert.equal(targetLine(t, { kind: 'met', spare: 0 }), 'The target is 7 days: met exactly');
  assert.equal(targetLine(t, { kind: 'stops' }), 'The target is 7 days: stops short of an end');
  assert.equal(targetLine(t, { kind: 'met', spare: 52 }, missed), 'Target met, with 2.2 days to spare');
  assert.equal(
    targetLine(t, { kind: 'met', spare: 4 }, { kind: 'met', spare: 2 }),
    'Target still met, with 4 hours to spare',
  );
  assert.equal(targetLine(t, missed, missed), 'Target still missed by 8.2 days');
  assert.equal(targetLine(t, missed, { kind: 'met', spare: 1 }), 'Target now missed by 8.2 days');
  assert.equal(targetLine(t, { kind: 'stops' }, missed), 'Target not met: the case stops short of an end');
  assert.equal(targetLabel(t), 'Target, 7 days');
  assert.equal(targetLabel({ hours: 175.2, cards: [] }), 'Target, 7 days 7 h 12 min');
});

await c.check('the table has the target in a line above it, in the words of the headline', () => {
  const t = { hours: 168, cards: [] };
  assert.equal(
    tableLine(t, 364, standing(168, only(runs[stale]))),
    'The target is 7 days. The case finishes after 15 days 4 h: missed by 8.2 days.',
  );
  assert.equal(tableLine(t, 100, { kind: 'stops' }), 'The target is 7 days. The case stops short of an end.');
});

await c.check('the gap is what no card explains, from the slowest case that reaches an end', () => {
  const gap = (from: number, to: number, hours: number[]) =>
    gapOf(
      { from, to, cards: [] },
      hours.map(h => ({ ...only(runs[0]), hours: h })),
    );
  assert.deepEqual(gapOf(actual, runs), {
    kind: 'missing',
    title: 'Up to 5.8 days aren’t on your map',
    detail:
      'Even the slowest case here takes 15.2 days. Some steps take longer than the cards say, or something happens that no card mentions.',
  });
  assert.equal(gap(336, 504, [176]).title, 'At least 6.7 days and up to 13.7 days aren’t on your map');
  assert.equal(
    gap(336, 504, [176]).detail,
    'Even the slowest case here takes 7.3 days, and people say 14 to 21 days. Some steps take longer than the cards say, or something happens that no card mentions.',
  );
  assert.equal(gap(336, 336, [176]).title, '6.7 days aren’t on your map', 'one number said is not a range');
  assert.equal(gap(336, 504, [336]).title, 'Up to 7 days aren’t on your map', 'the slowest is the shortest said');
  assert.equal(gap(336, 504, [504]).kind, 'covered');
  assert.equal(gap(336, 504, [504]).title, 'Your map covers the time people say it takes');
  assert.equal(gap(336, 504, [600]).kind, 'covered');
  assert.equal(gap(336, 504, [10, 504]).kind, 'covered', 'the slowest of them');
  assert.equal(gap(336, 336, [336]).kind, 'covered');
  assert.equal(gap(336, 504, [344.0000001, 100]).title, 'Up to 6.7 days aren’t on your map');
  const stops = three({ moves: [{ id: 'm1', from: 'offer', to: 'desk', cards: [] }] });
  assert.equal(gapOf(actual, [runOf(stops)]).kind, 'stops', 'no case reaches an end');
  const ask = gapOf(undefined, runs);
  assert.equal(ask.kind, 'ask');
  assert.match(
    ask.detail,
    /^Fill in how long people say it usually takes, from the shortest to the longest\. Then this shows/,
  );
  assert.equal(gapOf(actual, [{ ...only(runs[0]), hours: 5 }]).title.startsWith('At least'), true);
});

await c.check(
  'a box of days reads a number to a tenth, nothing as taking it away, and anything else as not a number',
  () => {
    assert.equal(daysText(168), '7');
    assert.equal(daysText(175.2), '7.3');
    assert.equal(daysText(344), '14.3');
    assert.deepEqual(readDays('7', ''), { kind: 'set', hours: 168 });
    assert.deepEqual(readDays(' 7,5 ', '7'), { kind: 'set', hours: 180 });
    assert.deepEqual(readDays('7.34', '7'), { kind: 'set', hours: 175.2 }, 'to a tenth');
    assert.deepEqual(readDays('7.04', '7'), { kind: 'same' }, 'it rounds to what it showed');
    assert.deepEqual(readDays('7', '7'), { kind: 'same' });
    assert.deepEqual(readDays('', ''), { kind: 'same' });
    assert.deepEqual(readDays('  ', '7'), { kind: 'clear' });
    for (const bad of ['seven', '0', '0.04', '-3', '1e3', '7 days', '7.', '3651', '.']) {
      assert.deepEqual(readDays(bad, '7'), bad === '7.' ? { kind: 'same' } : { kind: 'bad' }, `“${bad}”`);
    }
    assert.deepEqual(readDays('3650', ''), { kind: 'set', hours: 87600 }, 'ten years is the most');
  },
);

await c.check(
  'the two ends of what people say are one number or a range, and clearing one end never leaves a half',
  () => {
    const range = { from: 336, to: 504, cards: [] };
    const one = { from: 336, to: 336, cards: [] };
    const set = (hours: number) => ({ kind: 'set' as const, hours });
    assert.deepEqual(actualNext(undefined, 'from', set(240)), { from: 240, to: 240 }, 'a number alone is both ends');
    assert.deepEqual(actualNext(undefined, 'to', set(240)), { from: 240, to: 240 });
    assert.deepEqual(actualNext(range, 'from', set(240)), { from: 240, to: 504 });
    assert.deepEqual(actualNext(range, 'to', set(600)), { from: 336, to: 600 });
    assert.deepEqual(actualNext(range, 'from', set(600)), { from: 600, to: 600 }, 'from passing to takes it along');
    assert.deepEqual(actualNext(range, 'to', set(240)), { from: 240, to: 240 }, 'to passing from takes it along');
    assert.deepEqual(actualNext(range, 'from', { kind: 'clear' }), { from: 504, to: 504 }, 'the other number stands');
    assert.deepEqual(actualNext(range, 'to', { kind: 'clear' }), { from: 336, to: 336 });
    assert.equal(actualNext(one, 'to', { kind: 'clear' }), null, 'one number cleared is taken away');
    assert.equal(actualNext(one, 'from', { kind: 'clear' }), null);
    assert.equal(actualNext(undefined, 'from', { kind: 'clear' }), undefined, 'nothing to take away');
    assert.equal(actualNext(range, 'from', { kind: 'same' }), undefined);
    assert.equal(actualNext(range, 'from', { kind: 'bad' }), undefined);
  },
);

await c.check(
  'the chart has every case longest first, a bar for what people say, and the numbers at their ends',
  () => {
    const chart = againstOf(onboarding, runs, 'stale');
    assert.ok(chart);
    assert.deepEqual(
      chart.bars.map(b => [b.name, b.text, b.chosen]),
      [
        ['With stale docs', '15.2 days', true],
        ['As documented', '11.2 days', false],
      ],
    );
    assert.equal(chart.bars[0]?.words, 'With stale docs, 15.2 days, missed by 8.2 days');
    assert.equal(chart.bars[1]?.words, 'As documented, 11.2 days, missed by 4.2 days');
    assert.deepEqual(chart.actual, {
      from: 336,
      to: 504,
      text: '14 to 21 days',
      words: 'What people say it takes, 14 to 21 days',
    });
    assert.deepEqual(chart.target, { hours: 168, label: 'Target, 7 days' });
    assert.equal(chart.total, 504, 'the longest of the bars, the target and what people say');
    assert.equal(chart.more, 0);
    assert.equal(againstOf(readFlow(base), runs, 'stale'), undefined, 'no target and no actual, no chart');
    const onlyActual = againstOf(readFlow({ ...base, actual: { from: 336, to: 504 } }), runs, 'stale');
    assert.equal(onlyActual?.target, undefined);
    assert.equal(onlyActual?.bars[0]?.words, 'With stale docs, 15.2 days', 'no target, so no word of it');
    const onlyTarget = againstOf(readFlow({ ...base, target: { hours: 800 } }), runs, 'stale');
    assert.equal(onlyTarget?.actual, undefined);
    assert.equal(onlyTarget?.total, 800, 'a target later than every case runs the axis on to it');
  },
);

await c.check('at most six cases, the chosen one always among them, and the rest counted for Cases', () => {
  const many = readFlow({
    ...base,
    target: { hours: 168 },
    cases: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((id, n) => ({
      id,
      name: id.toUpperCase(),
      choices: { account: ['Created'], 'portal-a': ['Passed'] },
      // the access is the last step, so what each case adds to it is added to its total, whichever day of the week it starts
      takes: { access: 8 + n * 6 },
    })),
  });
  const times = many.cases.map(k => runCase(many, k));
  const chart = againstOf(many, times, 'a');
  assert.deepEqual(
    chart?.bars.map(b => b.name),
    ['I', 'H', 'G', 'F', 'E', 'A'],
    'longest first, the chosen shortest in place of the sixth',
  );
  assert.equal(chart?.more, 3);
  assert.equal(chart?.bars.at(-1)?.chosen, true);
  const open = againstOf(many, times, 'h');
  assert.deepEqual(
    open?.bars.map(b => b.name),
    ['I', 'H', 'G', 'F', 'E', 'D'],
  );
  assert.equal(open?.more, 3);
  const stops = readFlow({
    ...base,
    target: { hours: 168 },
    moves: base.moves.filter((m: { id: string }) => m.id !== 'access-ready'),
  });
  const stopped = stops.cases.map(k => runCase(stops, k));
  const last = againstOf(stops, stopped, 'stale');
  assert.deepEqual(
    last?.bars.map(b => [b.text, b.hours]),
    [
      ['Stops short of an end', 0],
      ['Stops short of an end', 0],
    ],
    'a case with no end has no bar',
  );
  assert.equal(last?.bars[0]?.words, 'With stale docs, stops short of an end');
});

await c.check('the axis runs on to a target later than the case, and not to one no case could be as long as', () => {
  assert.equal(scaleOf(72).total, 72);
  assert.equal(scaleOf(72, 168).total, 168);
  assert.equal(scaleOf(344, 168).total, 344, 'a target inside the case changes nothing');
  assert.equal(scaleOf(72, 168).ticks.at(-1)?.label, 'Day 7');
  assert.equal(drawable(3650 * 24), true);
  assert.equal(drawable(3650 * 24 + 1), false);
  assert.equal(scaleOf(72, 1e9).total, 72);
});

await c.check(
  'why a case keeps coming back is said only when the person who sends it back cannot see a field the step uses',
  () => {
    const k = onboarding.cases[stale];
    assert.ok(k);
    // with the order for the hardware started with the request, so that its send-backs save the most
    const sooner = (f: Flow) => applyTries(f, [{ kind: 'sooner', step: 'hardware', after: 'request' }]).flow;
    const started = sooner(onboarding);
    const found = holdups(started, k);
    assert.ok(found.some(h => h.kind === 'back'));
    assert.equal(
      whyBack(started, found),
      'IT service desk can’t see Sponsor, which Create account uses. Roles lists this too.',
    );
    assert.equal(
      whyBack(
        started,
        found.filter(h => h.kind !== 'back'),
      ),
      undefined,
      'no way back, no reason',
    );
    assert.equal(whyBack(started, []), undefined);
    const sees = sooner(
      readFlow({
        ...base,
        people: base.people.map((p: { id: string }) => (p.id === 'it' ? { ...p, sees: ['sponsor'] } : p)),
      }),
    );
    assert.equal(whyBack(sees, holdups(sees, k)), undefined, 'when they can see it, no reason is guessed');
    const two = sooner(
      readFlow({
        ...base,
        steps: base.steps.map((s: { id: string }) => (s.id === 'account' ? { ...s, uses: ['sponsor', 'project'] } : s)),
      }),
    );
    assert.equal(
      whyBack(two, holdups(two, k)),
      'IT service desk can’t see Sponsor and Project, which Create account uses. Roles lists this too.',
    );
  },
);

await c.check(
  'the scorecard counts the cases within the target before and after, worse when fewer, and only with a target',
  () => {
    const list = (...tries: Tried['try'][]): Tried[] => tries.map((t, key) => ({ key, try: t, withRule: false }));
    // the training on portal B ends on the Monday after a Friday afternoon's, so the case is within a week with the list and
    // the account for portal B sent with the request as well
    const fix = list(
      { kind: 'off', move: 'account-details' },
      { kind: 'off', move: 'portal-a-link' },
      { kind: 'skip', step: 'hardware' },
      { kind: 'sooner', step: 'list', after: 'request' },
      { kind: 'sooner', step: 'account-b', after: 'request' },
    );
    const trial = tryOut(runAll(onboarding), fix);
    const card = scorecard(trial).find(x => x.label === 'Cases within the target');
    assert.deepEqual(card, { label: 'Cases within the target', was: '0', now: '2', changed: true, worse: false });
    assert.deepEqual(
      scorecard(trial)
        .map(x => x.label)
        .slice(0, 2),
      ['Typical case takes', 'Cases within the target'],
    );
    const slower = tryOut(
      runAll(readFlow({ ...base, target: { hours: 280 } })),
      list({ kind: 'number', part: 'steps', id: 'hardware', field: 'takes', value: 200 }),
    );
    assert.deepEqual(
      scorecard(slower).find(x => x.label === 'Cases within the target'),
      { label: 'Cases within the target', was: '1', now: '0', changed: true, worse: true },
    );
    assert.equal(
      scorecard(tryOut(runAll(readFlow(base)), fix)).some(x => x.label === 'Cases within the target'),
      false,
      'no target, no card',
    );
    const stands = caseStandings(
      168,
      onboarding.cases.map((k, i) => ({ id: k.id, run: only(trial.after.runs[i]) })),
      trial,
    );
    assert.equal(standingPhrase(only(stands.get('stale')?.now)), 'met, with 2.8 days to spare');
    assert.equal(standingPhrase(only(stands.get('stale')?.was)), 'missed by 8.2 days');
    assert.equal(standingPhrase(only(stands.get('documented')?.now)), 'met, with 2.8 days to spare');
    assert.equal(caseStandings(undefined, [], trial).size, 0, 'no target, nothing said of any case');
  },
);

c.done();
console.log('PROCESS TARGET WORDS OK');
