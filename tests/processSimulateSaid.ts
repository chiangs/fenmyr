// What a process prototype's Simulate tab sets beside its figures when the flow says how long a case usually takes today and how
// many are in progress: on the AI pilot ideas flow said to take a day, which the model's typical idea takes far longer than,
// and to have 20 in progress, which a flow whose line keeps growing never settles at, the "Half are done within" card says
// what people say and how far off the model may be, in the words the engine gives, beside the end the figures start at and no
// other, and the line under the count of runs says that it never settles once the guess panel's work has made the runs that
// settle; at a phone's 375 px nothing in the card is wider than the card; and on a desk with every number said and a count in
// progress, which has nothing to guess, the line sets the count beside where the model settles, with how far off it may be
// stood out, and the panel never says it is trying guesses while it makes those runs. Screenshots go in the folder SIM_SHOTS
// names.
import assert from 'node:assert';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, endOptions, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { countSaid } from '../src/kit/process/views/simSaid.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { settlesOf } from './support/settlesOf.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

// a desk of one person with every number said, so that there is nothing to guess, and `count` said to be in progress
const deskOf = (count: number) => {
  const step = { id: 'do', name: 'Do', by: 'desk', takes: 8, takesSaid: { cards: ['t'] }, work: 8, days: [] };
  const desk = {
    v: 1,
    name: 'Desk',
    volume: {
      perWeek: 3.5,
      weeks: 26,
      one: 'case',
      many: 'cases',
      cards: ['vol'],
      arrive: { at: 'always', cards: ['vol'] },
      inProgress: { count, cards: ['ip'] },
    },
    people: [
      { id: 'desk', name: 'Desk', people: { count: 1, cards: ['p'] }, hours: { from: 9, to: 17, cards: ['h'] } },
    ],
    fields: [],
    steps: [{ ...step, workSaid: { cards: ['w'] }, takesRange: { from: 4, to: 14, cards: ['r'] } }],
    moves: [{ id: 'm', from: 'do', to: 'done' }],
    ends: [{ id: 'done', name: 'Done' }],
    cases: [{ id: 'k', name: 'K' }],
  };
  return desk;
};

const w = await simWorld();
const { frame, texts, tab, click, until, cards } = w;
const c = checks();

const pilots = raw('pilots');
const flow = {
  ...pilots,
  actual: { from: 24, to: 24, cards: [] },
  volume: { ...pilots.volume, inProgress: { count: 20, cards: ['ip'] } },
};
const done = need(doneAll(readFlow(flow)));
const end = defaultEnd(done);
const said = need(figuresOf(done, end)?.cards[0]?.said);
const typical = cards.first();
const line = typical.locator('span').filter({ hasText: said.line });
const counted = need(countSaid(done, settlesOf(done)));
const count = frame.locator('span').filter({ hasText: counted.line });
const choose = frame.getByLabel('Figures for');

try {
  await w.start();
  await w.open(flow, 'AI pilot ideas');
  await w.widthTo(WIDE);
  await click(tab('Simulate'));
  await line.waitFor({ timeout: 30000 });

  await c.check('the typical time’s card says what people say, and how far off the model may be', async () => {
    assert.ok(said.gap, 'the model’s typical idea is far from a day');
    assert.deepStrictEqual(await texts(line), [`${said.line} ${said.gap}`]);
    assert.deepStrictEqual(await texts(line.locator('span.font-semibold')), [said.gap], 'the gap stands out');
    assert.strictEqual(await cards.filter({ hasText: said.line }).count(), 1, 'in no other card');
    await w.shot('said-wide');
  });

  await c.check(
    'the line under the count of runs says how many people say are in progress, and that the model never settles',
    async () => {
      assert.strictEqual(counted.gap, undefined, 'a flow that never settles has no count to be far from');
      assert.match(counted.line, /this model never settles, as ideas keep piling up/);
      // it shows once the guess panel's runs are made: 10 s of work on a fast machine, over 50 s on one core shared by three
      await count.waitFor({ timeout: 120000 });
      assert.deepStrictEqual(await texts(count), [counted.line]);
      assert.deepStrictEqual(await texts(count.locator('span.font-semibold')), [], 'and nothing stands out');
      const above = await count.evaluate(el => el.previousElementSibling?.textContent);
      assert.strictEqual(above, sayOf(done).count, 'it is directly under the count of runs');
      await w.shot('count-wide');
    },
  );

  await c.check('it is beside the end the figures start at, and no other', async () => {
    const other = need(endOptions(done).find(o => o.id !== end)).name;
    await choose.selectOption({ label: other });
    await until(async () => (await line.count()) === 0, 'another end has no line');
    await choose.selectOption({ label: need(endOptions(done).find(o => o.id === end)).name });
    await line.waitFor({ timeout: 30000 });
  });

  await c.check('on a phone nothing in the card is wider than the card', async () => {
    await w.widthTo(PHONE);
    await line.waitFor();
    const sticking = await typical.evaluate(li => {
      const box = li.getBoundingClientRect();
      return [...li.querySelectorAll('*')]
        .filter(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.right > box.right + 0.5 || r.left < box.left - 0.5);
        })
        .map(el => el.textContent?.trim().slice(0, 24) ?? '');
    });
    assert.deepStrictEqual(sticking, []);
    assert.strictEqual(await w.sideways(), false);
    assert.deepStrictEqual(await w.outside(), []);
    assert.deepStrictEqual(await w.apartOnPage(), []);
    await w.shot('said-phone');
  });

  await c.check('a flow with nothing to guess never says it is trying each guess while the count settles', async () => {
    const desk = deskOf(3);
    const deskDone = need(doneAll(readFlow(desk)));
    const settled = need(countSaid(deskDone, settlesOf(deskDone)));
    await w.widthTo(WIDE);
    await w.open(desk, 'Desk');
    // the line shows only while the runs are made, a fraction of a second, so what watches for it is set before they start;
    // it reads the text drawn, as the page's own scripts are in its body too
    await frame.locator('body').evaluate((body: HTMLElement) => {
      const seen = { trying: false };
      Object.assign(window, { seen });
      new MutationObserver(() => {
        if (body.innerText.includes('Trying each guess')) seen.trying = true;
      }).observe(body, { childList: true, subtree: true, characterData: true });
    });
    await click(tab('Simulate'));
    await frame.locator('span').filter({ hasText: settled.line }).waitFor({ timeout: 30000 });
    const trying = await frame.locator('body').evaluate(() => Reflect.get(Reflect.get(window, 'seen'), 'trying'));
    assert.strictEqual(trying, false);
  });

  await c.check(
    'a count far from where the model settles is set beside it, with how far off it may be stood out',
    async () => {
      const desk = deskOf(12);
      const deskDone = need(doneAll(readFlow(desk)));
      const far = need(countSaid(deskDone, settlesOf(deskDone)));
      assert.ok(far.gap, 'the model settles at far fewer than 12 in progress');
      await w.open(desk, 'Desk');
      await click(tab('Simulate'));
      const line = frame.locator('span').filter({ hasText: far.line });
      await line.waitFor({ timeout: 30000 });
      assert.deepStrictEqual(await texts(line), [`${far.line} ${far.gap}`]);
      assert.deepStrictEqual(await texts(line.locator('span.font-semibold')), [far.gap], 'the gap stands out');
    },
  );

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
