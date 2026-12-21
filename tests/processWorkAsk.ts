// Before a process prototype's first simulation, and after the read-back, Simulate asks how much of each step is work when
// the flow says nothing and its role has people (a guess that holds one of them for all of it): on the contracts flow, Legal's
// review of 2 days, at 1100 px and at a phone's 375, in place of the figures and with no runs made. About an hour and All of
// it (16 hours, the 2 days as Legal's day counts them) and hours typed each set the step's work as a control, change the run
// and take the step out of the list; Keep these values keeps one, and one not kept is asked again once the prototype is left.
// Run with the guess runs it for the page only, so a build asks again. With two steps the keyboard moves from an answer to
// the next one, and every control is reached in order. Screenshots go in the folder SIM_SHOTS names.
import assert from 'node:assert';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { workHeading, workIntro } from '../src/kit/process/views/workAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw } from './support/simContracts.ts';
import { need, PHONE, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, text, texts, tab, click, until, panel, headline, assumes, setBox, tweaksOf } = w;
const c = checks();

const REVIEW = 'Legal review';
const ABOUT = 'About an hour';
const ALL = 'All of it (16 hours)';
const TITLE = workHeading;
const raw = (...more: Record<string, unknown>[]) => contractsRaw(2, {}, more);
const SIGN = { id: 'sign', name: 'Sign', takes: 24 };
// what the engine gives for the contracts with the controls the person set
const given = (controls: Record<string, unknown>, ...more: Record<string, unknown>[]) =>
  need(doneAll(withTweaks(readFlow(raw(...more)), controls).flow));
const asks = (name: string) =>
  panel.getByRole('group', { name: `“${name}” takes ${name === 'Sign' ? '24 hours' : '2 days'}, done by Legal.` });
const guess = frame.getByRole('button', { name: 'Run with the guess' });
const figures = frame.locator('ul[aria-label="Figures"]');
// the panel beside has a box of the same name for each step
const work = (step: string) => panel.getByLabel(`${step}, work`, { exact: true });
const workUnit = (step: string) => panel.getByLabel(`${step}, work, in hours, days or weeks`);
const tweaksFile = (file: string): Record<string, unknown> => {
  const all: Record<string, { value?: unknown }> = tweaksOf(file);
  return Object.fromEntries(Object.entries(all).map(([key, v]) => [key, v.value]));
};
// the page's controls in the order the keyboard reaches them, from the focused one on, as each is named
const focused = () =>
  frame.locator('body').evaluate(() => {
    const el = document.activeElement;
    return el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? '';
  });
const tabbed = async (count: number) => {
  const names: string[] = [await focused()];
  for (let i = 1; i < count; i++) {
    await page.keyboard.press('Tab');
    names.push(await focused());
  }
  return names;
};

try {
  await w.start();
  const board = await w.open(raw(), 'Contracts');
  await w.widthTo(WIDE);
  await w.watch();
  await click(tab('Simulate'));

  await c.check('a first Simulate asks how much of the step is work, and runs nothing yet', async () => {
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
    assert.deepStrictEqual(await texts(headline), [TITLE], 'no figures');
    assert.strictEqual(await text(panel.locator('h2 + p')), workIntro);
    assert.strictEqual(await asks(REVIEW).count(), 1);
    assert.deepStrictEqual(await texts(asks(REVIEW).locator('button')), [ALL, ABOUT]);
    assert.strictEqual(await text(asks(REVIEW).locator('legend')), '“Legal review” takes 2 days, done by Legal.');
    assert.strictEqual(await work(REVIEW).inputValue(), '', 'the box says nothing until it is answered');
    assert.strictEqual(await workUnit(REVIEW).inputValue(), 'hours');
    assert.strictEqual(await figures.count(), 0);
    assert.strictEqual((await w.seenNow()).loading, 0, 'and no runs are worked out');
    assert.deepStrictEqual(await texts(guess), ['Run with the guess']);
    await w.shot('work-ask-1100');
    await w.widthTo(PHONE);
    assert.strictEqual(await w.sideways(), false, 'nothing is wider than a phone');
    assert.deepStrictEqual(await w.outside(), []);
    await w.shot('work-ask-375');
    await w.widthTo(WIDE);
  });

  await c.check(
    'About an hour sets the step’s work, the headline changes and the step is not asked again',
    async () => {
      const [guessed, hour] = [given({}), given({ 'flow.steps.review.work': 1 })];
      assert.strictEqual(sayOf(guessed).headline, 'Contracts pile up in front of Legal', 'as it blamed Legal before');
      assert.strictEqual(sayOf(hour).headline, 'Nothing piles up');
      await click(asks(REVIEW).getByRole('button', { name: ABOUT }));
      await w.expectPage(hour, 'about an hour');
      assert.strictEqual(await panel.getByRole('group').count(), 0, 'nothing is asked any more');
      assert.match(await text(assumes), /You set this/);
      await w.shot('work-ask-answered-1100');
    },
  );

  await c.check('Keep these values keeps the answer, and it is there after the preview is built again', async () => {
    await page.locator('.kb-keep').click();
    await until(async () => 'flow.steps.review.work' in tweaksOf(board.tweaks), 'Keep these values writes it');
    assert.strictEqual(tweaksFile(board.tweaks)['flow.steps.review.work'], 1);
    await w.rebuild('Contracts');
    await click(tab('Simulate'));
    await w.expectPage(given({ 'flow.steps.review.work': 1 }), 'kept');
    assert.strictEqual(await panel.getByRole('group').count(), 0, 'a kept answer is not asked again');
  });

  await c.check('an answer not kept is asked again once the prototype is left and come back to', async () => {
    const other = await w.open(raw(), 'Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
    await click(asks(REVIEW).getByRole('button', { name: ALL }));
    await w.expectPage(given({ 'flow.steps.review.work': 16 }), 'all of it');
    assert.match(await text(headline), /pile up in front of Legal/, 'Legal’s 16 hours of work still pile up');
    assert.strictEqual(tweaksFile(other.tweaks)['flow.steps.review.work'], undefined, 'nothing is kept');
    await w.open(raw(), 'Contracts');
    await w.reopen(other.board, 'Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
    assert.strictEqual(await asks(REVIEW).count(), 1, 'it is asked again');
  });

  await c.check(
    'hours typed set the work, and a number that is no number is refused and leaves the question',
    async () => {
      await setBox(work(REVIEW), 'lots');
      assert.match(await text(frame.getByRole('alert')), /^Use a number of 0 or more/);
      assert.strictEqual(await asks(REVIEW).count(), 1, 'it is still asked');
      await w.shot('work-ask-refused-1100');
      await setBox(work(REVIEW), '4');
      await w.expectPage(given({ 'flow.steps.review.work': 4 }), 'four hours typed');
      assert.strictEqual(await panel.getByRole('group').count(), 0);
    },
  );

  await c.check('Run with the guess runs the flow as it is for the page, and a build asks again', async () => {
    await w.open(raw(), 'Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
    await click(guess);
    await w.expectPage(given({}), 'with the guess');
    assert.strictEqual(await text(headline), 'Contracts pile up in front of Legal');
    await click(tab('Walk through'));
    await click(tab('Simulate'));
    await headline.filter({ hasText: 'Contracts pile up' }).waitFor();
    assert.strictEqual(await panel.getByRole('group').count(), 0, 'it is not asked again on this page');
    await frame.getByText(/This rests on \d+ guesses? of/).waitFor();
    await w.rebuild('Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
  });

  await c.check('with two steps the keyboard goes through each control and on to the next step', async () => {
    await w.open(raw(SIGN), 'Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
    assert.strictEqual(await panel.getByRole('group').count(), 2, 'a question for each step');
    assert.deepStrictEqual(await texts(panel.locator('legend')), [
      '“Legal review” takes 2 days, done by Legal.',
      '“Sign” takes 24 hours, done by Legal.',
    ]);
    await asks(REVIEW).getByRole('button', { name: ALL }).focus();
    assert.deepStrictEqual(await tabbed(9), [
      ALL,
      ABOUT,
      'Legal review, work',
      'Legal review, work, in hours, days or weeks',
      'All of it (8 hours)',
      ABOUT,
      'Sign, work',
      'Sign, work, in hours, days or weeks',
      'Run with the guess',
    ]);
    await w.shot('work-ask-two-1100');
    await w.widthTo(PHONE);
    assert.strictEqual(await w.sideways(), false);
    assert.deepStrictEqual(await w.outside(), []);
    await w.shot('work-ask-two-375');
    await w.widthTo(WIDE);
    // Enter answers, and the keyboard goes to the step now where that one was
    await asks(REVIEW).getByRole('button', { name: ABOUT }).focus();
    await page.keyboard.press('Enter');
    await until(async () => (await panel.getByRole('group').count()) === 1, 'the answered step goes');
    await until(async () => (await focused()) === 'All of it (8 hours)', 'the keyboard goes to the step after it');
    await work('Sign').focus();
    await page.keyboard.type('3');
    await page.keyboard.press('Enter');
    await w.expectPage(given({ 'flow.steps.review.work': 1, 'flow.steps.sign.work': 3 }, SIGN), 'both answered');
  });

  await c.check('a flow that says how much is work asks nothing', async () => {
    const said = raw();
    const steps = said.steps;
    assert.ok(Array.isArray(steps));
    const review = steps[1];
    assert.ok(review && typeof review === 'object');
    Object.assign(review, { work: 4, workSaid: { cards: ['w'] } });
    await w.open(said, 'Contracts');
    await click(tab('Simulate'));
    await w.expectPage(need(doneAll(readFlow(said))), 'work said');
    assert.strictEqual(await panel.getByRole('group').count(), 0);
  });
} finally {
  await w.close();
}
c.done();
console.log('PROCESS WORK ASK OK');
