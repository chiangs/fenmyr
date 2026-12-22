// What a process prototype's Simulate tab sets beside the typical time when the flow says how long a case usually takes today:
// on the AI pilot ideas flow said to take a day, which the model's typical idea takes far longer than, the "Half are done
// within" card says what people say and how far off the model may be, in the words the engine gives, beside the end the figures
// start at and no other; and at a phone's 375 px nothing in the card is wider than the card. Screenshots go in the folder
// SIM_SHOTS names.
import assert from 'node:assert';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, endOptions, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, texts, tab, click, until, cards } = w;
const c = checks();

const flow = { ...raw('pilots'), actual: { from: 24, to: 24, cards: [] } };
const done = need(doneAll(readFlow(flow)));
const end = defaultEnd(done);
const said = need(figuresOf(done, end)?.cards[0]?.said);
const typical = cards.first();
const line = typical.locator('span').filter({ hasText: said.line });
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
