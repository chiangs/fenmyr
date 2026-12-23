// What a process prototype's Simulate tab sets beside its figures when the flow says how long a case usually takes today and how
// many are in progress: on the AI pilot ideas flow said to take a day, which the model's typical idea takes far longer than,
// and to have 20 in progress, which the model settles at far more than once it has run long from empty, the "Half are done
// within" card says what people say and how far off the model may be, in the words the engine gives, beside the end the
// figures start at and no other, and the line under the count of runs says the same of the count in progress once the guess
// panel's work has made the runs that settle; and at a phone's 375 px nothing in the card is wider than the card. Screenshots
// go in the folder SIM_SHOTS names.
import assert from 'node:assert';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, endOptions, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { countSaid } from '../src/kit/process/views/simSaid.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { settlesOf } from './support/settlesOf.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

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
    'the line under the count of runs says how many people say are in progress, and how many the model settles at',
    async () => {
      assert.ok(counted.gap, 'the model settles at far more than 20 in progress');
      await count.waitFor({ timeout: 30000 });
      assert.deepStrictEqual(await texts(count), [`${counted.line} ${counted.gap}`]);
      assert.deepStrictEqual(await texts(count.locator('span.font-semibold')), [counted.gap], 'the gap stands out');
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

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
