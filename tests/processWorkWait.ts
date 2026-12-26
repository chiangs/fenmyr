// Work and waiting in a process prototype's Time and Simulate tabs, on the repairs flow, whose roles have people and whose
// steps say how much of them is work, in a preview 1100 px wide and then at a phone's 375. Time says how much of the case's time
// someone is working on it, draws each bar solid for its work and pale for the waiting after it, and has a column for the work
// in its table. Simulate has a card for the share of a typical repair's time someone is working on it, where a repair's time
// goes step by step, with the nights its work pauses over, right after the work, and the hours before a role's day begins each
// in a piece of the bar apart from the wait in line, and how busy each role with a limit is, the one cases wait for named;
// each says what the engine gives for the same runs, and
// nothing sticks out of the page or lies over another. A visit begun at 13:00, whether its work is
// said or all of it is the fixer's working hours, stops at 17:00 and goes on the next morning: Time draws its work in two
// pieces with the night between, and says how long it is paused. The pilots flow, which says nothing of work, shows none
// of it. Screenshots go in the folder SIM_SHOTS names.
import assert from 'node:assert';
import { runCase } from '../src/kit/process/engine/run.ts';
import { busyOf } from '../src/kit/process/views/simBusy.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { splitOf, totalOf } from '../src/kit/process/views/simSplit.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { caseTime, longestCase } from '../src/kit/process/views/timeWords.ts';
import { checks } from './support/checks.ts';
import { runWithGuess } from './support/prototype.ts';
import { readFlow } from './support/readFlow.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, text, texts, tab, click, panel, headline, cards } = w;
const c = checks();

// the repairs flow at so many a week: at 6 the fixer, on an office day, is busier than 85%
const repairsAt = (perWeek: number) => {
  const r = raw('repairs');
  return { ...r, volume: { ...r.volume, perWeek } };
};
const repairs = readFlow(repairsAt(6));
// and with a card that says a visit is all work, 6 hours of it, done in the fixer's hours
const worked = () => {
  const r = repairsAt(6);
  const steps = r.steps;
  assert.ok(Array.isArray(steps));
  return {
    ...r,
    steps: steps.map(s => (s.id === 'visit' ? { ...s, work: 6, workSaid: { cards: ['visit-step'] } } : s)),
  };
};
const given = need(doneAll(repairs));
const end = defaultEnd(given);
const split = need(splitOf(given, end));
const busy = need(busyOf(given));
const working = need(figuresOf(given, end)?.cards.find(k => k.id === 'working'));
const runs = repairs.cases.map(k => runCase(repairs, k));
const longest = repairs.cases.find(k => k.id === longestCase(repairs, runs)) ?? assert.fail('no case');
const time = caseTime(repairs, longest, runCase(repairs, longest));

const steps = frame.locator(`section[aria-label="${split.title}"]`);
const people = frame.locator('section[aria-label="How busy people are"]');
const timeline = frame.locator('figure');
const bar = (name: string) => timeline.locator(`[role="img"][aria-label^="${name},"]`).first();
const widthOf = (where: ReturnType<typeof bar>) =>
  where.evaluate(el => ({
    all: el.getBoundingClientRect().width,
    work: el.firstElementChild?.getBoundingClientRect().width,
  }));
const simulated = async () => {
  await headline.filter({ hasText: sayOf(given).headline }).waitFor({ timeout: 30000 });
  await frame.locator('[aria-busy="true"]').waitFor({ state: 'detached', timeout: 30000 });
};

try {
  await w.start();
  await w.open(repairsAt(6), 'Home repairs');
  await w.widthTo(WIDE);

  await c.check(
    'Time: how much of the case someone works on, a bar solid for its work, and the work in the table',
    async () => {
      await click(tab('Time'));
      await headline.filter({ hasText: time.headline }).waitFor();
      assert.ok(time.working, 'the flow says something of work');
      await panel.getByText(time.working, { exact: true }).waitFor();
      assert.ok(
        (await texts(frame.locator('figure ~ * li, section li'))).includes('Waiting, nobody busy'),
        'the legend has the waiting',
      );
      const triage = await widthOf(bar('Triage the repair'));
      assert.ok(triage.work !== undefined, 'the triage bar has its work in it');
      assert.ok(Math.abs(triage.work / triage.all - 0.25) < 0.03, `1 h of work in 4: ${triage.work} of ${triage.all}`);
      // the visit is all work, 6 h of its fixer's hours, begun at 13:00: the bar is its work up to 17:00, then the night
      const first = time.lanes.find(l => l.step === 'visit')?.bars[0] ?? assert.fail('no visit bar');
      const [from, to] = first.pieces?.[0] ?? assert.fail('the visit has no work piece');
      assert.deepStrictEqual(
        [to - from, first.end - first.start],
        [4, 22],
        'begun 13:00, 4 h before the night, done Tuesday 11:00',
      );
      const visit = await widthOf(bar('Visit and fix'));
      assert.ok(visit.work !== undefined, 'the visit stops for the night, so its bar is no longer solid');
      const share = (to - from) / (first.end - first.start);
      assert.ok(
        Math.abs(visit.work / visit.all - share) < 0.03,
        `${to - from} h of ${first.end - first.start}: ${visit.work} of ${visit.all}`,
      );
      await w.shot('repairs-time-1100');
      await click(panel.getByRole('button', { name: 'Show as a table' }));
      assert.ok((await texts(frame.locator('thead th'))).includes('Of it work'));
      const cells = await frame
        .locator('table', { hasText: 'Of it work' })
        .locator('tbody tr')
        .evaluateAll(rows => rows.map(r => r.lastElementChild?.textContent));
      assert.deepStrictEqual(
        cells,
        time.facts.map(f => f.work),
      );
      await click(panel.getByRole('button', { name: 'Show as a chart' }));
    },
  );

  await c.check('Simulate: the share worked on, where a repair’s time goes, and how busy people are', async () => {
    await click(tab('Simulate'));
    await runWithGuess(frame);
    await simulated();
    const card = (await texts(cards)).find(t => t.startsWith(working.label));
    assert.strictEqual(card, [working.label, working.range, working.note, working.middle].join(' '));
    assert.strictEqual(await text(steps.locator('h3')), split.title);
    assert.deepStrictEqual(
      await texts(steps.locator('ul:not(:first-of-type) > li, ul.grid > li')),
      split.rows.map(r => `${r.name} ${r.who} ${r.parts}`),
    );
    // every part a row says has its piece of the bar, among them the hours before the role's day begins, and the legend names it
    const drawn = await steps
      .locator('ul.grid > li')
      .evaluateAll(all => all.map(li => li.querySelectorAll('[aria-hidden] > span').length));
    assert.deepStrictEqual(
      drawn,
      split.rows.map(r => [r.work, r.paused, r.line, r.day, r.rest, r.untold].filter(h => h > 0).length),
    );
    assert.ok(
      split.rows.some(r => r.day > 0),
      'a repair’s steps have hours before their role’s day begins',
    );
    const legend = await texts(steps.locator('ul.flex > li'));
    assert.ok(legend.includes('Waiting for the day to begin'));
    assert.ok(legend.includes('Paused outside working hours'), 'and the nights in the work');
    // the order the time goes in, with the time of a step that doesn't say its work, which is paused in hours too, after the work
    const order = [
      'Work',
      'Work not said',
      'Paused outside working hours',
      'Waiting for someone free',
      'Waiting for the day to begin',
      'Waiting, nobody busy',
    ];
    assert.deepStrictEqual(
      legend,
      order.filter(name => legend.includes(name)),
    );
    // the visit's bar: its work, the nights in it, the wait for the fixer and the hours before their day begins, in
    // proportion and in that order, the work and its pauses first
    const visit = split.rows.find(r => r.step === 'visit') ?? assert.fail('no visit');
    assert.ok(visit.paused > 0, 'a visit begun at 13:00 is paused overnight');
    assert.match(visit.parts, /^[\d.]+ hours of work, a guess, paused [\d.]+ hours outside Fixer’s hours, /);
    const pieces = await steps
      .locator('ul.grid > li')
      .nth(split.rows.indexOf(visit))
      .locator('[aria-hidden] > span')
      .evaluateAll(all => all.map(el => el.getBoundingClientRect().width));
    const total = pieces.reduce((a, b) => a + b, 0);
    assert.ok(
      Math.abs((pieces[0] ?? 0) / total - visit.work / totalOf(visit)) < 0.02,
      `work, then the nights in it and the wait: ${pieces}`,
    );
    assert.ok(
      Math.abs((pieces[1] ?? 0) / total - visit.paused / totalOf(visit)) < 0.02,
      `the nights in the work come right after it: ${pieces}`,
    );
    assert.deepStrictEqual(await texts(people.locator('p.font-semibold')), busy.named);
    assert.ok(busy.named.length === 1, 'the fixer is named');
    assert.deepStrictEqual(
      await texts(people.locator('li')),
      busy.rows.map(r => `${r.name} ${r.limit} ${r.said}${r.kind === 'people' ? ' Add a person' : ''}`),
    );
    assert.deepStrictEqual(await w.outside(), [], 'nothing sticks out at 1100 px');
    assert.deepStrictEqual(await w.apartOnPage(), [], 'nothing lies over another at 1100 px');
    await w.shot('repairs-simulate-1100');
  });

  await c.check('at 375 px the names go above their bars, and nothing sticks out or lies over another', async () => {
    await w.widthTo(PHONE);
    assert.deepStrictEqual(await w.outside(), []);
    assert.deepStrictEqual(await w.apartOnPage(), []);
    const row = steps.locator('ul.grid > li').first();
    const [name, drawn] = await row
      .locator(':scope > span')
      .evaluateAll(all => all.map(el => el.getBoundingClientRect()));
    assert.ok(name && drawn && drawn.top >= name.bottom - 0.5, 'the bar is under its name');
    await w.shot('repairs-simulate-375');
    await click(tab('Time'));
    await headline.filter({ hasText: time.headline }).waitFor();
    assert.deepStrictEqual(await w.outside(), []);
    await w.shot('repairs-time-375');
  });

  await c.check(
    'Time: a visit whose work runs past 17:00 is in two pieces with the night between, and says so',
    async () => {
      const flow = readFlow(worked());
      const kase = flow.cases.find(k => k.id === 'boiler') ?? assert.fail('no boiler');
      const own = caseTime(flow, kase, runCase(flow, kase));
      const visit = own.lanes.find(l => l.step === 'visit')?.bars[0] ?? assert.fail('no visit');
      assert.match(visit.words, /, 6 h of work, paused 16 h outside working hours$/);
      await w.open(worked(), 'Home repairs');
      await w.widthTo(WIDE);
      await click(tab('Time'));
      await headline.filter({ hasText: own.headline }).waitFor();
      assert.strictEqual(await bar('Visit and fix').getAttribute('aria-label'), visit.words);
      assert.strictEqual(await bar('Visit and fix').locator('span').count(), 2, 'its work in two pieces');
      await w.shot('repairs-pause-time-1100');
      await w.widthTo(PHONE);
      assert.deepStrictEqual(await w.outside(), []);
      await w.shot('repairs-pause-time-375');
    },
  );

  await c.check('pilots, which says nothing of work, shows none of it in Time or Simulate', async () => {
    await w.open(raw('pilots'), 'AI pilot ideas');
    await w.widthTo(WIDE);
    await click(tab('Time'));
    await headline.first().waitFor();
    assert.strictEqual(await panel.getByText(/^Someone is working on it/).count(), 0);
    assert.strictEqual(await panel.getByText('Waiting, nobody busy').count(), 0);
    await w.shot('pilots-time-1100');
    await click(tab('Simulate'));
    await headline.filter({ hasText: w.said.headline }).waitFor({ timeout: 30000 });
    await frame.locator('[aria-busy="true"]').waitFor({ state: 'detached', timeout: 30000 });
    assert.ok(!(await texts(cards)).some(t => t.startsWith('Someone is working')));
    assert.strictEqual(await frame.locator('section[aria-label="Where an idea’s time goes"]').count(), 0);
    // its roles handle a number or meet, so each has a row of how busy it is, and none has people to add one to
    const rows = need(busyOf(w.given)).rows;
    assert.deepStrictEqual(
      await texts(people.locator('li')),
      rows.map(r => `${r.name} ${r.limit} ${r.said}`),
    );
    assert.strictEqual(await people.getByRole('button', { name: /^Add a person/ }).count(), 0);
    await w.shot('pilots-simulate-1100');
    await w.widthTo(PHONE);
    await w.shot('pilots-simulate-375');
    await click(tab('Time'));
    await headline.first().waitFor();
    assert.deepStrictEqual(await w.outside(), []);
    await w.shot('pilots-time-375');
  });
} finally {
  await w.close();
}
c.done();
console.log('PROCESS WORK WAIT OK');
