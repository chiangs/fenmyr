// The numbers a simulation is made from, said in plain words: the spec has a section of its own for them, with a guess marked as
// one (no limit for someone on the main path among them), and the comparison says each that changed and nothing of which card
// said it. No app runs.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { specOf } from '../src/kit/process/engine/spec.ts';
import { changeLines } from '../src/kit/process/views/compareWords.ts';
import { checks } from './support/checks.ts';
import { flow, NUMBERED, ok, plain } from './support/numbered.ts';
import { readFlow as read } from './support/readFlow.ts';
import { edit } from './support/simFlow.ts';

const c = checks();

await c.check('the spec says each in plain words, a guess as one, and nothing where no number is there', () => {
  const spec = (f: Flow) =>
    specOf(
      f,
      f.cases.map(k => runCase(f, k)),
    );
  const lines = spec(flow).split('\n');
  const from = lines.indexOf('## Numbers');
  assert.ok(from > lines.indexOf('## Paths') && from < lines.indexOf('## Messages'), 'a section of its own');
  assert.deepEqual(lines.slice(from + 2, from + 10), [
    '- 6 requests a week for 26 weeks.',
    '- Amount is £20 to £900.',
    '- Tier is Basic 50%, Plus 30% and Gold 20%.',
    '- Pass 50% of the time, after Review.',
    '- Send back 20% of the time, after Review.',
    '- Clerk has no limit (a guess).',
    '- Lead handles 3 a week.',
    '- Boss meets every 4 weeks and takes up to 10.',
  ]);
  assert.ok(!spec(plain).includes('Numbers'), 'nothing for a flow with none');
  const sure = read(edit(NUMBERED, 'people', 'clerk', { handles: { cases: 9, per: 'week', cards: ['c'] } }));
  assert.ok(!spec(sure).includes('no limit'), 'no line of no limit when everyone on the main path has one');
  const off = read(edit(NUMBERED, 'steps', 'check', { takes: 0 }));
  assert.ok(!spec(off).includes('Clerk has no limit'), 'nor for someone whose steps take no time');
  const guessed = read({ ...NUMBERED, volume: { perWeek: 1, weeks: 1 } });
  assert.ok(spec(guessed).includes('- 1 case a week for 1 week (a guess).'), 'one of nobody’s is marked');
  const asked = read({ ...NUMBERED, volume: { perWeek: 2.5, source: 'request' } });
  assert.ok(spec(asked).includes('- 2.5 cases a week for 26 weeks.'), 'one the person asked for is not');
  assert.ok(spec(ok({ 'flow.people.lead.handles.per': 'day' })).includes('- Lead handles 3 a day.'));
  assert.ok(spec(read({ ...NUMBERED, volume: { ...flow.volume, perWeek: 1 } })).includes('1 request a week'));
});

await c.check('the comparison says each number that changed and says nothing of the cards alone changing', () => {
  const lines = (a: Flow, b: Flow) => changeLines(a, b);
  assert.deepEqual(lines(flow, ok({ 'flow.volume.perWeek': 8 })), [
    'The volume is now 8 requests a week for 26 weeks (was 6 requests a week for 26 weeks).',
  ]);
  assert.deepEqual(lines(plain, flow).slice(0, 1), ['There is now a volume of 6 requests a week for 26 weeks.']);
  assert.deepEqual(lines(flow, plain).slice(0, 1), ['The volume of 6 requests a week for 26 weeks is gone.']);
  const choice = lines(flow, ok({ 'flow.moves.review-check.share': 0.3 }));
  assert.equal(choice.length, 1);
  assert.ok(choice[0]?.endsWith(': chosen 30% of the time (was chosen 20% of the time).'), choice[0]);
  assert.deepEqual(lines(flow, ok({ 'flow.people.lead.handles.cases': 5 })), [
    'Changed the person Lead: handles 5 a week (was handles 3 a week).',
  ]);
  assert.deepEqual(lines(flow, ok({ 'flow.people.boss.meets.everyWeeks': 2 })), [
    'Changed the person Boss: meets every 2 weeks and takes up to 10 (was meets every 4 weeks and takes up to 10).',
  ]);
  assert.deepEqual(lines(flow, ok({ 'flow.people.boss.meets.upTo': null })), [
    'Changed the person Boss: has no meeting (was meets every 4 weeks and takes up to 10).',
  ]);
  const mix = read(edit(NUMBERED, 'fields', 'amount', { mix: { from: 20, to: 500, cards: ['claims'] } }));
  assert.deepEqual(lines(flow, mix), ['Changed the field Amount: varies as £20 to £500 (was varies as £20 to £900).']);
  const cards = read(edit(NUMBERED, 'people', 'lead', { handles: { cases: 3, per: 'week', cards: ['another'] } }));
  assert.deepEqual(lines(flow, cards), [], 'which card said it is no change a person needs told');
  assert.deepEqual(lines(flow, ok({ 'flow.people.lead.handles.cases': 3 })), []);
  assert.deepEqual(
    lines(flow, ok({ 'flow.steps.review.takes': 4 })),
    ['Changed the step Review: takes 4 h (was takes 8 h).'],
    'a step time the person set says the time, and nothing of who gave it',
  );
  const timed = read(edit(NUMBERED, 'steps', 'review', { takesSaid: { cards: ['review-time'] } }));
  assert.deepEqual(lines(flow, timed), [], 'nor does a card coming to give it');
});

c.done();
