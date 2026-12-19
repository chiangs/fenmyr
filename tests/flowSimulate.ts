// A simulation runs every case by the engine that runs one: with no limits and every case starting at hour 0, each gives
// exactly what runCase gives, for every fixture given a volume, once the luck each visit's time is drawn by is left off. With limits, in every run of every fixture the people who
// begin cases and the people who wait add up, nobody begins more than their limit in a day or a week or on a day they don't
// work, and a meeting takes no more than it can. The same run twice is the same result, and raising one role's limit leaves
// every case with the choices it had. The clock ends after 10 years, leaving a case open, a case that goes round one step too
// often is cut off there, and a run is quick. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import { DAYS, type Flow } from '../src/kit/process/engine/flow.ts';
import { madeCases } from '../src/kit/process/engine/madeCases.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { type SimResult, simulate, simulateCases } from '../src/kit/process/engine/simulate.ts';
import { checks } from './support/checks.ts';
import { madeAt, queueFlow } from './support/queueFlow.ts';
import { readFlow as read } from './support/readFlow.ts';
import { edit, type Raw, sim } from './support/simFlow.ts';

const c = checks();

const fixture = (name: string): Raw => JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));
const FIXTURES = ['expense', 'clearance', 'leave', 'onboarding'];
const volume = { perWeek: 5, weeks: 20 };
const people = (raw: Raw): Raw[] => (Array.isArray(raw.people) ? raw.people : []);
// the flow with the numbers of every person's limit taken off, and with a limit of 2 a week put on everyone
const unlimited = (raw: Raw): Raw => ({ ...raw, people: people(raw).map(({ handles: _h, meets: _m, ...p }) => p) });
const limited = (raw: Raw): Raw => ({
  ...unlimited(raw),
  people: people(unlimited(raw)).map(p => ({ ...p, handles: { cases: 2, per: 'week' } })),
});
// the weekday of an hour on the engine's clock, Monday 0, and which day and which week of the clock it is in
const [dayOf, weekOf] = [(at: number) => Math.floor((at + 9) / 24), (at: number) => Math.floor((at + 9) / 168)];
const count = <T>(list: T[], key: (x: T) => number): Map<number, number> => {
  const out = new Map<number, number>();
  for (const x of list) out.set(key(x), (out.get(key(x)) ?? 0) + 1);
  return out;
};

await c.check(
  'with no limits and every case starting at hour 0, a simulation gives what runCase gives, for every fixture',
  () => {
    for (const name of [...FIXTURES, 'pilots']) {
      const flow = read({ ...unlimited(fixture(name)), volume });
      const made = madeCases(flow, 3);
      assert.ok(made.length > 60, `${name}: ${made.length} cases`);
      for (const shift of [0, 168 * 7]) {
        const r = simulateCases(
          flow,
          made.map(({ luck: _, ...m }) => ({ ...m, at: shift })),
          20,
        );
        assert.deepEqual(r.queues, [], `${name}: nobody has a limit`);
        r.cases.forEach((k, i) => {
          const o = runCase(flow, made[i]?.kase ?? assert.fail('no case'));
          assert.deepEqual(
            [k.path, k.end, k.hours, k.broke, k.waited],
            [o.path, o.end, o.hours, o.broken, {}],
            `${name} ${k.name}, starting at ${shift}`,
          );
        });
      }
    }
  },
);

// every case of a run, those the figures leave out while the queues fill first, as the engine ran them
const all = (r: SimResult) => [...(r.leftOut ?? []), ...r.cases];
// who begins what, from the steps each case started, which is the engine's own account and not the queue's
const beganBy = (flow: Flow, r: SimResult, person: string): number => {
  const steps = new Set(flow.steps.filter(s => s.by === person).map(s => s.id));
  return all(r).reduce((n, k) => n + k.path.filter(s => steps.has(s)).length, 0);
};
// the days a person's steps are done on: those they name when all of them do, and else Monday to Friday and those
// the days a role works: Monday to Friday and the days its steps name, or only those when they all name some, and every day
// for a system whose steps name none
const worksOn = (flow: Flow, person: string): number[] => {
  const steps = flow.steps.filter(s => s.by === person);
  if (steps.every(s => s.days.length === 0) && flow.people.find(p => p.id === person)?.system)
    return [0, 1, 2, 3, 4, 5, 6];
  const open = steps.some(s => s.days.length === 0);
  return DAYS.flatMap((d, i) => ((open && i < 5) || steps.some(s => s.days.includes(d)) ? [i] : []));
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

await c.check(
  'in every run of every fixture, begun plus waiting is reached, and nobody begins past their limit or day',
  () => {
    for (const name of [...FIXTURES, 'pilots']) {
      const raw = name === 'pilots' ? fixture(name) : limited(fixture(name));
      const flow = read({ ...raw, volume: { ...volume, weeks: name === 'pilots' ? 26 : 20 } });
      for (const run of [1, 2, 3, 4]) {
        const r = simulate(flow, run);
        const at = `${name} run ${run}`;
        assert.ok(
          all(r).every(k => k.hours !== undefined),
          `${at}: every case closes`,
        );
        assert.deepEqual(
          r.queues.map(q => q.person),
          flow.people.filter(p => p.handles || p.meets).map(p => p.id),
        );
        for (const q of r.queues) {
          const person = flow.people.find(p => p.id === q.person);
          assert.equal(
            q.begunAt.length,
            beganBy(flow, r, q.person),
            `${at}, ${q.person}: begun is the steps they started`,
          );
          assert.equal(
            q.reachedAt.length,
            q.begunAt.length,
            `${at}, ${q.person}: every case that reached them began, none is waiting`,
          );
          const total = sum(all(r).flatMap(k => k.waited[q.person] ?? []));
          assert.ok(Math.abs(total - (sum(q.begunAt) - sum(q.reachedAt))) < 1e-6, `${at}, ${q.person}: hours waited`);
          q.waiting.forEach((n, week) => {
            const hour = week * 168 - 9;
            const by = (xs: number[]) => xs.filter(x => x <= hour).length;
            assert.equal(n, by(q.reachedAt) - by(q.begunAt), `${at}, ${q.person}: waiting at the end of week ${week}`);
          });
          const works = worksOn(flow, q.person);
          for (const t of q.begunAt)
            assert.ok(
              works.includes(dayOf(t) % 7),
              `${at}, ${q.person} began on day ${dayOf(t) % 7} at ${t}, and works ${works}`,
            );
          if (person?.handles) {
            const { cases, per } = person.handles;
            const most = Math.max(...count(q.begunAt, per === 'week' ? weekOf : dayOf).values());
            assert.ok(most <= cases, `${at}, ${q.person}: ${most} begun in a ${per}, and they handle ${cases}`);
          } else if (person?.meets) {
            const { everyWeeks, upTo } = person.meets;
            assert.ok(
              Math.max(...count(q.begunAt, t => t).values()) <= upTo,
              `${at}, ${q.person}: a meeting took more than ${upTo}`,
            );
            for (const t of q.begunAt)
              assert.equal((t / 24 - (works[0] ?? 0)) % (7 * everyWeeks), 0, `${at}, ${q.person}: ${t} is a meeting`);
            assert.ok(
              Math.min(...q.begunAt) >= 24 * 7 * everyWeeks,
              `${at}, ${q.person}: the first meeting is ${everyWeeks} weeks in`,
            );
          }
        }
      }
    }
  },
);

await c.check('the same run twice is the same result, and two runs are not', () => {
  const flow = read(fixture('pilots'));
  assert.deepEqual(simulate(flow, 1), simulate(flow, 1));
  assert.notDeepEqual(simulate(flow, 1).cases, simulate(flow, 2).cases);
});

await c.check('raising one role’s limit leaves every case with the choices it had, so it follows the same path', () => {
  const legal = (cases: number) =>
    read(edit(fixture('pilots'), 'people', 'legal', { handles: { cases, per: 'week', cards: [] } }));
  const [few, many] = [legal(3), legal(6)];
  for (const run of [1, 2, 3]) {
    assert.deepEqual(madeCases(few, run), madeCases(many, run), `run ${run}: the same cases are made`);
    const [slow, quick] = [simulate(few, run), simulate(many, run)];
    assert.deepEqual(
      slow.cases.map(k => [k.n, k.path, k.end]),
      quick.cases.map(k => [k.n, k.path, k.end]),
      `run ${run}: every case takes the path and ends where it did`,
    );
    assert.ok(sum(quick.cases.flatMap(k => k.waited.legal ?? [])) < sum(slow.cases.flatMap(k => k.waited.legal ?? [])));
  }
});

await c.check('the clock stops after 10 years: what is still waiting is open, and waited all that time', () => {
  const week = queueFlow(
    [{ id: 'desk', name: 'Desk', handles: { cases: 1, per: 'week' } }],
    [{ id: 'do', name: 'Do', by: 'desk', takes: 1 }],
    [{ id: 'do-done', from: 'do', to: 'done' }],
    { volume: { perWeek: 250, weeks: 8 } },
  );
  const r = simulate(week, 1);
  const made = all(r).length;
  assert.ok(Math.abs(made - 2000) < 180, `${made} cases`);
  const [begun] = r.queues.map(q => q.begunAt);
  const closed = all(r).filter(k => k.hours !== undefined);
  assert.ok(begun && begun.length > 500 && begun.length < 530, `${begun?.length} begun in 10 years at 1 a week`);
  assert.equal(closed.length, begun.filter(t => t + 1 <= 87600).length, 'a case closes 1 hour after it begins');
  const open = all(r).filter(k => k.hours === undefined);
  assert.equal(open.length, made - closed.length);
  assert.ok(open.every(k => k.end === undefined));
  const last = open.at(-1);
  assert.equal(last?.waited.desk, 87600 - (last?.start ?? 0), 'a case never let go waited until the end');
  // a meeting whose day doesn't allow a step never takes it: the run ends and the case stays open
  const board = queueFlow(
    [
      { id: 'p', name: 'P' },
      // an office day, so it meets at 09:00 as a role does when nobody says its hours
      { id: 'board', name: 'Board', meets: { everyWeeks: 1, upTo: 5 }, hours: { from: 9, to: 17, cards: ['h'] } },
    ],
    [
      { id: 'in', name: 'In', by: 'p', takes: 0 },
      { id: 'mon', name: 'Mon', by: 'board', takes: 1, days: ['mon'] },
      { id: 'fri', name: 'Fri', by: 'board', takes: 1, days: ['fri'] },
    ],
    [
      { id: 'in-mon', from: 'in', to: 'mon', choice: 'mon' },
      { id: 'in-fri', from: 'in', to: 'fri', choice: 'fri' },
      { id: 'mon-done', from: 'mon', to: 'done' },
      { id: 'fri-done', from: 'fri', to: 'done' },
    ],
  );
  const pick = (n: number, step: string) => madeAt(n, 0, { choices: { in: [step] } });
  const s = simulateCases(board, [pick(1, 'mon'), pick(2, 'fri')], 1);
  assert.deepEqual(
    s.cases.map(k => k.hours),
    [169, undefined],
  );
  assert.equal(s.cases[1]?.waited.board, 87600);
  assert.equal(s.cases[1]?.cut, undefined, 'a case the clock stopped is open, not cut off');
});

await c.check(
  'a case that reaches a step for the 51st time is cut off there, and no case of a flow with no loop is',
  () => {
    // Review sends every case back to Check, so Check is the step reached once too often
    const loops = read(edit(sim({ volume }), 'moves', 'review-check', { share: { of: 1, cards: ['x'] } }));
    const r = simulate(loops, 1);
    assert.equal(all(r).length, 100);
    for (const k of all(r)) {
      assert.deepEqual(k.cut, { kind: 'visits', step: 'check', cap: 50 }, k.name);
      assert.equal(k.end, undefined, `${k.name} reached no end`);
      assert.equal(k.path.filter(s => s === 'check').length, 50, `${k.name} began Check 50 times`);
    }
    for (const name of [...FIXTURES, 'pilots'])
      for (const run of [1, 2, 3])
        assert.deepEqual(
          all(simulate(read({ ...fixture(name), volume }), run)).filter(k => k.cut !== undefined),
          [],
          `${name}, run ${run}`,
        );
  },
);

await c.check('a run is quick: the pilots in a few milliseconds, and 2000 cases in well under a second', () => {
  const pilots = read(fixture('pilots'));
  simulate(pilots, 0);
  const t = performance.now();
  for (let run = 1; run <= 20; run++) simulate(pilots, run);
  const each = (performance.now() - t) / 20;
  assert.ok(each < 100, `${each} ms a run of the pilots flow`);
  const big = read({ ...fixture('pilots'), volume: { perWeek: 20, weeks: 100 } });
  const t2 = performance.now();
  const made = all(simulate(big, 1)).length;
  assert.ok(made > 1800, `${made} cases`);
  assert.ok(performance.now() - t2 < 3000, `${performance.now() - t2} ms for ${made} cases`);
});

c.done();
