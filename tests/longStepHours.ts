// A person's step that says no work takes no less time as it grows, with no app: one clerk who works 09:00 to 17:00, has no
// limit and gets 3 cases a week, whose one step says no work. A step of up to a day is done in their hours, and a longer one has
// a day of it done there and the rest on the clock, so the typical case of Simulate, a case's own time for the step and the
// panel's try of the step at double its time never get quicker as the step's time rises, with no jump at the length of the day.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine } from '../src/kit/process/views/guessWords.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();

// hour 0 is Monday 09:00 on the engine's clock, so hour 4 is Monday 13:00, 7 is 16:00 and 102 is Friday 15:00
const MON_13 = 4;
const MON_16 = 7;
const FRI_15 = 102;

// the step's times from 6 hours to 24, in half hours, which cross the 8 hours of the clerk's day and the 16 that is twice it
const TIMES = Array.from({ length: 37 }, (_, i) => 6 + i / 2);

// the clerk's one step, which takes `takes` hours and says no work, and `more` of it said otherwise
const clerk = (takes: number, more: Record<string, unknown> = {}): Flow =>
  readFlow({
    v: 1,
    name: 'Desk',
    volume: { perWeek: 3, weeks: 26, one: 'case', many: 'cases', cards: ['vol'] },
    people: [{ id: 'clerk', name: 'Clerk' }],
    fields: [],
    steps: [{ id: 'do', name: 'Do it', by: 'clerk', takes, days: [], ...more }],
    moves: [{ id: 'm', from: 'do', to: 'done' }],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });

// the typical case of Simulate, the middle run's middle case
const typicalOf = (flow: Flow): number =>
  doneAll(flow)?.over.finished.typical?.middle ?? assert.fail('no typical case');

// fails with the first of `figures` that is lower than the one before it, said with both, when there is one
const neverFalls = (figures: readonly { at: string; hours: number }[], what: string): void => {
  for (const [i, f] of figures.entries()) {
    const before = figures[i - 1];
    assert.ok(
      !before || f.hours >= before.hours - 1e-6,
      `${what}: ${before?.at} gives ${before?.hours} hours but ${f.at} gives ${f.hours}`,
    );
  }
};

await c.check('the typical case never falls as the step’s time rises from 6 hours to 24', () => {
  const figures = TIMES.map(takes => ({ at: `a step of ${takes} hours`, hours: typicalOf(clerk(takes)) }));
  neverFalls(figures, 'the typical case got quicker as the step got longer');
});

await c.check('the typical case never falls as the longer end of a range rises, over the day', () => {
  // the usual time of a range is √(from × to) when no card gives one (flow.ts), so a range from 6 to 12 has 8.5 hours, which
  // is where the step used to cross the clerk's day
  const ranges = [10, 11, 12, 14, 16, 20, 24].map(to => ({
    to,
    flow: clerk(Math.sqrt(6 * to), { takesRange: { from: 6, to, cards: ['r'] } }),
  }));
  const figures = ranges.map(r => ({ at: `a range of 6 to ${r.to} hours`, hours: typicalOf(r.flow) }));
  neverFalls(figures, 'the typical case got quicker as the range got longer');
});

// the hour the clerk's step ends for a case that has `own` hours of it, reached at `reached` by a system's step before it
const endOf = (reached: number, own: number): number => {
  const flow = readFlow({
    v: 1,
    name: 'Desk',
    people: [
      { id: 'sys', name: 'Sys', system: true },
      { id: 'clerk', name: 'Clerk' },
    ],
    fields: [],
    steps: [
      { id: 'before', name: 'Before', by: 'sys', takes: reached, days: [] },
      { id: 'do', name: 'Do it', by: 'clerk', takes: 8, days: [] },
    ],
    moves: [
      { id: 'm1', from: 'before', to: 'do' },
      { id: 'm2', from: 'do', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  });
  const kase = flow.cases[0] ?? assert.fail('no case');
  const events = runCase(flow, { ...kase, takes: { do: own } }).events;
  return events.find(e => e.kind === 'finish' && e.step === 'do')?.at ?? assert.fail('the step never finished');
};

await c.check('a case’s own time for the step never ends it sooner as it rises from 6 hours to 24', () => {
  for (const [name, reached] of [
    ['Monday 13:00', MON_13],
    ['Monday 16:00', MON_16],
    ['Friday 15:00', FRI_15],
  ] as const) {
    const figures = TIMES.map(own => ({ at: `${own} hours`, hours: endOf(reached, own) }));
    neverFalls(figures, `reached on ${name}, the step ended sooner for a case with more time for it`);
  }
});

await c.check('the panel’s try of the step at 16 hours does not say a typical case would take less', () => {
  const flow = clerk(8);
  const guessed = guessAll(doneAll(flow) ?? assert.fail('no runs')) ?? assert.fail('no guesses');
  const effect = guessed.effects.find(e => e.key === 'takes:do') ?? assert.fail('no guess of the step’s time');
  const high = effect.tried.filter(w => w.value === 16);
  assert.equal(high.length, 1, `the step is tried at 16 hours: ${effect.tried.map(w => w.value)}`);
  const line = effectLine(flow, { ...effect, tried: high }) ?? assert.fail('the try at 16 hours says nothing');
  assert.ok(line.startsWith('At 16 hours'), line);
  assert.ok(!/\bless\b/.test(line), `at 16 hours, a typical case would take less: ${line}`);
});

c.done();
console.log('LONG STEP HOURS OK');
