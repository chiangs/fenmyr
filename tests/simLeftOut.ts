// The line Simulate shows on what the model leaves out, with no app: the five things every model leaves out, a sixth only for
// a process where someone has no limit, each item keeping its words when others come off the table, and with nothing left
// there is no line. Where it is drawn is in processSimulate.ts.
import assert from 'node:assert';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { LEFT_OUT, leftOutLine, leftOutOf } from '../src/kit/process/engine/leftOut.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import type { Raw } from './support/simFlow.ts';
import { pilots } from './support/simPilots.ts';

const without = (...ids: string[]) => LEFT_OUT.filter(i => !ids.includes(i.id));
const line = (...flows: Flow[]) => leftOutLine(leftOutOf(flows)) ?? '';

const FIVE =
  'people’s other work, priorities, cases withdrawn before they end, time off and how a case’s details go together';
const SIX =
  'people’s other work, priorities, cases withdrawn before they end, time off, how a case’s details go together';
const NO_LIMIT = 'how busy anyone with no limit is';

// contracts that Legal's two people review and that the owner only submits, which takes no time: nobody has no limit
const contracts = (): Flow =>
  readFlow({
    v: 1,
    name: 'Contracts',
    people: [
      { id: 'owner', name: 'Owner' },
      { id: 'legal', name: 'Legal', people: { count: 2, cards: ['c'] } },
    ],
    steps: [
      { id: 'submit', name: 'Submit', by: 'owner', takes: 0, takesSaid: { cards: ['s'] } },
      { id: 'review', name: 'Legal review', by: 'legal', takes: 48, takesSaid: { cards: ['r'] } },
    ],
    ends: [{ id: 'done', name: 'Done' }],
    moves: [
      { id: 'm1', from: 'submit', to: 'review' },
      { id: 'm2', from: 'review', to: 'done' },
    ],
    cases: [{ id: 'k', name: 'K' }],
    volume: { perWeek: 6, weeks: 26, one: 'contract', many: 'contracts', cards: ['v'] },
  });

// a request that Ana checks in 8 hours, with the changes a check makes to it: `ana` is what she is, `check` how her step reads
const requests = (ana: Raw = {}, check: Raw = {}): Flow =>
  readFlow({
    v: 1,
    name: 'Requests',
    people: [{ id: 'ana', name: 'Ana', ...ana }],
    steps: [{ id: 'check', name: 'Check', by: 'ana', takes: 8, takesSaid: { cards: ['t'] }, ...check }],
    ends: [{ id: 'yes', name: 'Yes' }],
    moves: [{ id: 'm1', from: 'check', to: 'yes' }],
    cases: [{ id: 'k', name: 'K' }],
    volume: { perWeek: 3, weeks: 10, one: 'request', many: 'requests', cards: ['v'] },
  });

const c = checks();

await c.check('every model leaves out the same five things, in this order, whoever has a limit', () => {
  assert.equal(
    leftOutLine(LEFT_OUT.filter(i => i.when === undefined)),
    `This model leaves out ${FIVE}.`,
    'what is left out of every flow is on the line however it is asked for',
  );
  assert.equal(
    line(contracts()),
    `This model leaves out ${FIVE}.`,
    'with nobody without a limit, those five and no more',
  );
});

await c.check('on the pilots, where the idea owner has no limit, the line names how busy they are', () => {
  assert.equal(line(pilots()), `This model leaves out ${SIX} and ${NO_LIMIT}.`);
});

await c.check('anyone with no limit is named while they do a step that takes time, and not otherwise', () => {
  assert.ok(line(requests()).endsWith(` and ${NO_LIMIT}.`), 'Ana has no limit');
  assert.ok(
    !line(requests({ handles: { cases: 5, per: 'week', cards: ['h'] } })).includes(NO_LIMIT),
    'she handles 5 a week',
  );
  assert.ok(!line(requests({ system: true })).includes(NO_LIMIT), 'she is a system, so nobody waits for her');
  assert.ok(!line(requests({}, { takes: 0 })).includes(NO_LIMIT), 'her one step takes no time');
});

await c.check('over several flows it names the one item when any of them has such a person, as Compare asks', () => {
  const limited = requests({ handles: { cases: 5, per: 'week', cards: ['h'] } });
  const free = requests();
  assert.ok(!line(limited, limited).includes(NO_LIMIT));
  assert.ok(line(limited, free).includes(NO_LIMIT), 'only the second has one');
  assert.equal(
    leftOutOf([limited, free]).filter(i => i.id === 'nolimit').length,
    1,
    'once, however many flows have one',
  );
});

await c.check('an item that comes off the table comes off the line', () => {
  assert.ok(!leftOutLine(without('priorities'))?.includes('priorities'));
  assert.equal(leftOutLine(without(...LEFT_OUT.map(i => i.id))), undefined);
  assert.equal(
    leftOutLine([...LEFT_OUT.slice(0, 1), { id: 'hours', words: 'working hours' }, { id: 'more', words: 'weather' }]),
    'This model leaves out people’s other work, working hours and weather.',
  );
});

await c.check('with nothing left out there is no line', () => {
  assert.equal(leftOutLine([]), undefined);
});

await c.check('a step’s time varies now, so the line no longer says times are left out', () => {
  assert.ok(!line(pilots()).includes('vary'));
});

await c.check('people work their hours now, so the line no longer says working hours are left out', () => {
  assert.ok(!line(pilots()).includes('hours'));
});

await c.check('each item has an id of its own and words, with no “and” inside one so the list stays readable', () => {
  assert.equal(new Set(LEFT_OUT.map(i => i.id)).size, LEFT_OUT.length);
  assert.ok(LEFT_OUT.every(i => i.words.trim() !== '' && !/\band\b/.test(i.words)));
});

c.done();
console.log('SIM LEFT OUT OK');
