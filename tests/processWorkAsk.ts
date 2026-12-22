// Before a process prototype's first simulation, and after the read-back, Simulate asks how much of each step is work when
// the flow says nothing and its role has people (a guess that holds one of them for all the hours their role works in it): on
// the contracts flow, Legal's review of 2 days, at 1100 px and at a phone's 375, in place of the figures and with no runs
// made. All of it says the guess is right, so it gives exactly the figures Run with the guess does, which are those of the 16
// hours Legal works in its 2 days said, and is no guess any more; a quarter, half or three quarters of those hours and hours
// typed, which stay under all of it, set the step's work. Each is a control that changes the run and takes the step out of the
// list; Keep these values keeps one, and one not kept is asked again once the prototype is left. Run with the guess runs it
// for the page only, so a build asks again. With two steps the keyboard moves from an answer to the next one, every control is
// reached in order, and once the last is answered the figures' heading has the keyboard. Screenshots go in the folder
// SIM_SHOTS names.
import assert from 'node:assert';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { workIntro } from '../src/kit/process/views/workAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw } from './support/simContracts.ts';
import { need, PHONE, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, text, texts, tab, click, until, panel, headline, assumes, setBox, tweaksOf, cardTexts } = w;
const c = checks();

const REVIEW = 'Legal review';
const QUARTER = 'About a quarter';
const HALF = 'About half';
const THREE = 'About three quarters';
const ALL = 'All of it';
const ONE = 'How much of “Legal review” is work?';
const TITLE = 'How much of each step is work?';
const GUESS_WHY = 'No card says how much of it is work, so someone is busy for the 16 hours Legal works in its 2 days';
const raw = (...more: Record<string, unknown>[]) => contractsRaw(2, {}, more);
const SIGN = { id: 'sign', name: 'Sign', takes: 2 };
// what the engine gives for the contracts with the controls the person set
const given = (controls: Record<string, unknown>, ...more: Record<string, unknown>[]) =>
  need(doneAll(withTweaks(readFlow(raw(...more)), controls).flow));
const asks = (name: string) =>
  panel.getByRole('group', { name: `“${name}” takes ${name === 'Sign' ? '2 hours' : '2 days'}, done by Legal.` });
const guess = frame.getByRole('button', { name: 'Run with the guess' });
const figures = frame.locator('ul[aria-label="Figures"]');
// the question's box for hours, and the panel beside's box and unit for the same step, which are named apart
const hours = (step: string) => panel.getByLabel(`Hours of work in ${step}`, { exact: true });
const sideBox = (step: string) => assumes.getByLabel(`${step}, work`, { exact: true });
const sideRow = (step: string) => assumes.locator(`li:has(input[aria-label="${step}, work"])`);
const sideUnit = (step: string) => assumes.getByLabel(`${step}, work, in hours, days or weeks`);
const guesses = () => assumes.getByText('Guess', { exact: true }).count();
// the first two figures as the page says them, the middle and the range of the runs
const middle = async () => (await cardTexts()).slice(0, 2);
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
// the question the keyboard is in, as its legend says it
const focusedStep = () =>
  frame
    .locator('body')
    .evaluate(() => document.activeElement?.closest('fieldset')?.querySelector('legend')?.textContent?.trim() ?? '');
const tabbed = async (count: number) => {
  const names: string[] = [await focused()];
  for (let i = 1; i < count; i++) {
    await page.keyboard.press('Tab');
    names.push(await focused());
  }
  return names;
};

let guessed: string[] = [];
let guessedWords: string[] = [];
const ALLWORK = { 'flow.steps.review.work': 'all' };
const words = () => w.texts(panel.locator('p:not([role="status"]):not(.sr-only):not(.bg-blue-50)'));

try {
  await w.start();
  const board = await w.open(raw(), 'Contracts');
  await w.widthTo(WIDE);
  await w.watch();
  await click(tab('Simulate'));

  await c.check('a first Simulate asks how much of the step is work, and runs nothing yet', async () => {
    await frame.getByRole('heading', { level: 2, name: ONE }).waitFor();
    assert.deepStrictEqual(await texts(headline), [ONE], 'no figures, and the step is named when it is the only one');
    assert.strictEqual(await text(panel.locator('h2 + p')), workIntro);
    assert.strictEqual(await asks(REVIEW).count(), 1);
    assert.deepStrictEqual(await texts(asks(REVIEW).locator('button')), [QUARTER, HALF, THREE, ALL]);
    assert.strictEqual(await text(asks(REVIEW).locator('legend')), '“Legal review” takes 2 days, done by Legal.');
    assert.strictEqual(await hours(REVIEW).inputValue(), '', 'the box says nothing until it is answered');
    assert.strictEqual(await asks(REVIEW).locator('select').count(), 0, 'it takes hours, and no other unit');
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

  await c.check('the panel beside says the guess without a figure, in a box of its own name', async () => {
    assert.match(await text(assumes), new RegExp(GUESS_WHY));
    assert.strictEqual(await sideBox(REVIEW).inputValue(), '', 'no figure that would mean something else typed back');
    assert.match(await text(sideRow(REVIEW)), /all of it, or .* of work/);
    assert.strictEqual(await sideBox(REVIEW).count(), 1);
    assert.strictEqual(await hours(REVIEW).count(), 1, 'and the question’s box is another');
    assert.strictEqual(await sideUnit(REVIEW).inputValue(), 'hours');
    assert.strictEqual(await panel.getByLabel(`${REVIEW}, work, in hours, days or weeks`).count(), 0);
  });

  await c.check(
    'About a quarter sets the step’s work, the headline changes and the step is not asked again',
    async () => {
      const [guessedRun, quarter] = [given({}), given({ 'flow.steps.review.work': 4 })];
      assert.strictEqual(
        sayOf(guessedRun).headline,
        'Contracts pile up in front of Legal',
        'as it blamed Legal before',
      );
      assert.strictEqual(sayOf(quarter).headline, 'Nothing piles up');
      await click(asks(REVIEW).getByRole('button', { name: QUARTER }));
      await w.expectPage(quarter, 'about a quarter');
      assert.strictEqual(await panel.getByRole('group').count(), 0, 'nothing is asked any more');
      assert.match(await text(assumes), /You set this/);
      assert.match(await text(assumes), /Was all of it\. No card says how much of it is work/);
      await w.shot('work-ask-answered-1100');
    },
  );

  await c.check('Keep these values keeps the answer, and it is there after the preview is built again', async () => {
    await page.locator('.kb-keep').click();
    await until(async () => 'flow.steps.review.work' in tweaksOf(board.tweaks), 'Keep these values writes it');
    assert.strictEqual(tweaksFile(board.tweaks)['flow.steps.review.work'], 4);
    await w.rebuild('Contracts');
    await click(tab('Simulate'));
    await w.expectPage(given({ 'flow.steps.review.work': 4 }), 'kept');
    assert.strictEqual(await panel.getByRole('group').count(), 0, 'a kept answer is not asked again');
  });

  await c.check(
    'About half and About three quarters set 8 and 12 of the 16 hours Legal works in its 2 days',
    async () => {
      for (const [name, hoursOfWork] of [
        [HALF, 8],
        [THREE, 12],
      ] as const) {
        await w.open(raw(), 'Contracts');
        await click(tab('Simulate'));
        await frame.getByRole('heading', { level: 2, name: ONE }).waitFor();
        await click(asks(REVIEW).getByRole('button', { name }));
        await w.expectPage(given({ 'flow.steps.review.work': hoursOfWork }), name);
        assert.strictEqual(await panel.getByRole('group').count(), 0, `${name} answers the step`);
        assert.strictEqual(await sideBox(REVIEW).inputValue(), String(hoursOfWork), `${name} is ${hoursOfWork} hours`);
      }
    },
  );

  await c.check('Run with the guess runs the flow as it is for the page, and a build asks again', async () => {
    await w.open(raw(), 'Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: ONE }).waitFor();
    await click(guess);
    await w.expectPage(given({}), 'with the guess');
    assert.strictEqual(await text(headline), 'Contracts pile up in front of Legal');
    guessed = await middle();
    guessedWords = await words();
    assert.strictEqual(await frame.locator('h2:focus').count(), 1, 'the figures’ heading has the keyboard');
    await click(tab('Walk through'));
    await click(tab('Simulate'));
    await headline.filter({ hasText: 'Contracts pile up' }).waitFor();
    assert.strictEqual(await panel.getByRole('group').count(), 0, 'it is not asked again on this page');
    await frame.getByText(/This rests on \d+ guesses? of/).waitFor();
    await w.rebuild('Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: ONE }).waitFor();
  });

  await c.check('All of it gives exactly the figures Run with the guess does, and the step is then said', async () => {
    const [guess1, all] = [given({}), given(ALLWORK)];
    assert.deepStrictEqual(all.results, guess1.results, 'the same runs');
    assert.deepStrictEqual(
      given({ 'flow.steps.review.work': 16 }).results,
      all.results,
      'the same as the 16 hours Legal works in 2 days',
    );
    const other = await w.open(raw(), 'Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: ONE }).waitFor();
    const before = await guesses();
    await click(asks(REVIEW).getByRole('button', { name: ALL }));
    await w.expectPage(all, 'all of it');
    assert.deepStrictEqual(await middle(), guessed, 'the middle and the range are the guess’s');
    // the guess's line ends by saying all of the step counts as Legal's work, which is a guess; said, the rest is the same
    const isGuess = / All of “[^”]+” counts as [^.]+ work, which is a guess\./;
    assert.match(guessedWords.slice(0, 2).join(' '), isGuess, 'the guess says the whole step is a guess');
    const unsaid = guessedWords.slice(0, 2).map(line => line.replace(isGuess, ''));
    assert.deepStrictEqual((await words()).slice(0, 2), unsaid, 'and the words under the headline, but for that');
    assert.match(await text(headline), /pile up in front of Legal/);
    assert.strictEqual(await guesses(), before - 1, 'one guess fewer');
    assert.strictEqual(await panel.getByRole('group').count(), 0, 'it is not asked again');
    const row = sideRow(REVIEW);
    assert.match(await text(row), /You set this/);
    assert.doesNotMatch(await text(row), /Was/, 'it was all of it, so the row has no "Was" to repeat the answer');
    assert.doesNotMatch(await text(row), /Guess/);
    assert.strictEqual(await sideBox(REVIEW).inputValue(), '', 'still no figure');
    assert.strictEqual(tweaksFile(other.tweaks)['flow.steps.review.work'], undefined, 'nothing is kept yet');
    assert.strictEqual(await frame.locator('h2:focus').count(), 1, 'the heading has the keyboard');
    await w.shot('work-ask-all-1100');
    // Keep these values keeps it as "all", and it is not asked again
    await page.locator('.kb-keep').click();
    await until(async () => 'flow.steps.review.work' in tweaksOf(other.tweaks), 'Keep these values writes it');
    assert.strictEqual(tweaksFile(other.tweaks)['flow.steps.review.work'], 'all');
    await w.rebuild('Contracts');
    await click(tab('Simulate'));
    await w.expectPage(all, 'kept');
    assert.strictEqual(await panel.getByRole('group').count(), 0, 'a kept answer is not asked again');
    // and a number types over it, which the panel’s box does too
    await setBox(sideBox(REVIEW), '2');
    await w.expectPage(given({ 'flow.steps.review.work': 2 }), 'two hours typed in the panel');
  });

  await c.check('an answer not kept is asked again once the prototype is left and come back to', async () => {
    const other = await w.open(raw(), 'Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: ONE }).waitFor();
    await click(asks(REVIEW).getByRole('button', { name: ALL }));
    await w.expectPage(given(ALLWORK), 'all of it');
    await w.open(raw(), 'Contracts');
    await w.reopen(other.board, 'Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: ONE }).waitFor();
    assert.strictEqual(await asks(REVIEW).count(), 1, 'it is asked again');
  });

  await c.check(
    'hours typed set the work, and a number that is no number or is all of it or more is refused',
    async () => {
      await setBox(hours(REVIEW), 'lots');
      assert.match(await text(frame.getByRole('alert')), /^Use a number of 0 or more/);
      assert.strictEqual(await asks(REVIEW).count(), 1, 'it is still asked');
      await w.shot('work-ask-refused-1100');
      const note = 'That is all of it or more: Legal works 16 hours in 2 days. Use All of it for that.';
      await setBox(hours(REVIEW), '16');
      assert.strictEqual(await text(frame.getByRole('alert')), note, 'all of it has a button');
      await setBox(hours(REVIEW), '20');
      assert.strictEqual(await text(frame.getByRole('alert')), note, 'and more than all of it is refused too');
      assert.strictEqual(await asks(REVIEW).count(), 1, 'it is still asked');
      await setBox(hours(REVIEW), '4');
      await w.expectPage(given({ 'flow.steps.review.work': 4 }), 'four hours typed');
      assert.strictEqual(await panel.getByRole('group').count(), 0);
    },
  );

  await c.check('with two steps the keyboard goes through each control and on to the next step', async () => {
    await w.open(raw(SIGN), 'Contracts');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
    assert.strictEqual(await panel.getByRole('group').count(), 2, 'a question for each step');
    assert.deepStrictEqual(await texts(panel.locator('legend')), [
      '“Legal review” takes 2 days, done by Legal.',
      '“Sign” takes 2 hours, done by Legal.',
    ]);
    for (const step of [REVIEW, 'Sign']) {
      assert.deepStrictEqual(await texts(asks(step).locator('button')), [QUARTER, HALF, THREE, ALL], step);
    }
    await asks(REVIEW).getByRole('button', { name: QUARTER }).focus();
    assert.deepStrictEqual(await tabbed(11), [
      QUARTER,
      HALF,
      THREE,
      ALL,
      'Hours of work in Legal review',
      QUARTER,
      HALF,
      THREE,
      ALL,
      'Hours of work in Sign',
      'Run with the guess',
    ]);
    await w.shot('work-ask-two-1100');
    await w.widthTo(PHONE);
    assert.strictEqual(await w.sideways(), false);
    assert.deepStrictEqual(await w.outside(), []);
    await w.shot('work-ask-two-375');
    await w.widthTo(WIDE);
    // Enter answers, and the keyboard goes to the step now where that one was
    await asks(REVIEW).getByRole('button', { name: QUARTER }).focus();
    await page.keyboard.press('Enter');
    await until(async () => (await panel.getByRole('group').count()) === 1, 'the answered step goes');
    await until(
      async () => (await focusedStep()) === '“Sign” takes 2 hours, done by Legal.',
      'it goes to the step after',
    );
    await hours('Sign').focus();
    await page.keyboard.type('1');
    await page.keyboard.press('Enter');
    await w.expectPage(given({ 'flow.steps.review.work': 4, 'flow.steps.sign.work': 1 }, SIGN), 'both answered');
    assert.strictEqual(
      await frame.locator('h2:focus').count(),
      1,
      'the last answer leaves the keyboard at the figures',
    );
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

  await c.check('a flow that says all of the step is work asks nothing, and its row reads as said', async () => {
    const said = raw();
    const steps = said.steps;
    assert.ok(Array.isArray(steps));
    const review = steps[1];
    assert.ok(review && typeof review === 'object');
    Object.assign(review, { allWork: true, workSaid: { cards: ['w'] } });
    await w.open(said, 'Contracts');
    await click(tab('Simulate'));
    await w.expectPage(need(doneAll(readFlow(said))), 'all of it said');
    assert.strictEqual(await panel.getByRole('group').count(), 0);
    const row = sideRow(REVIEW);
    assert.doesNotMatch(await text(row), /Guess|No card says how much of it is work/);
    assert.strictEqual(await sideBox(REVIEW).inputValue(), '');
  });
} finally {
  await w.close();
}
c.done();
console.log('PROCESS WORK ASK OK');
