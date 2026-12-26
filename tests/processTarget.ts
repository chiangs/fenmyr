// A process prototype's Time view against the process's target and what people say it takes, in the preview. On a copy of the
// client onboarding flow with a target of 7 days and an actual of 14 to 21, which the shared fixture lacks, 1100 px wide: the
// line under the headline, the dashed line down the timeline and the axis that runs to it, the chart of every case, Planned
// against actual with its gap and why the case keeps coming back. The three times are set, changed and cleared by keyboard, and
// Keep these values writes them to a tweaks.json that had none of them, where they are still there after the preview is built
// again and a time cleared stays cleared though flow.json has it (tests/processTargetCases.ts has Cases, changes tried, a flow
// with a target only, a flow with neither and a phone).
import assert from 'node:assert';
import { quiet } from './support/settled.ts';
import { targetWorld } from './support/targetWorld.ts';

const w = await targetWorld();
const {
  close,
  l,
  page,
  frame,
  texts,
  text,
  click,
  until,
  headline,
  aimLine,
  planned,
  everyCase,
  timeline,
  targetBox,
  fromBox,
  toBox,
  gap,
  WIDE,
  widthTo,
  shot,
  TARGET,
  ACTUAL,
  flowOf,
  open,
  rebuild,
  tweaksOf,
  goTo,
  tries,
  setBox,
  bars,
  barWords,
  shares,
  lineAt,
  ticks,
  notCovered,
  sideways,
  start,
} = w;

try {
  await start();

  // with both a target and what people say, a tweaks.json with none of the three
  const tweaks = await open(flowOf({ target: TARGET, actual: ACTUAL }));
  assert.deepStrictEqual(tweaksOf(tweaks), { cases: { kind: 'custom', label: 'Cases', value: null } });
  await widthTo(WIDE);
  await goTo('Time', headline);
  assert.strictEqual(await text(headline), 'Order hardware waits for steps it may not need');
  assert.strictEqual(await text(aimLine), 'The target is 7 days: missed by 8.2 days');
  assert.strictEqual(
    await aimLine.evaluate(p => getComputedStyle(p).fontWeight),
    '600',
    'and it is not told by its colour alone: it has the words',
  );

  // every case against the target: longest first, the case shown dark, what people say outlined, the target across them
  assert.strictEqual(await text(everyCase.locator('h3')), 'Every case against the target');
  assert.deepStrictEqual(await barWords(), [
    'With stale docs, 15.2 days, missed by 8.2 days',
    'As documented, 11.2 days, missed by 4.2 days',
    'What people say it takes, 14 to 21 days',
  ]);
  const numbers = await texts(everyCase.locator('span.pl-1\\.5'));
  assert.deepStrictEqual(numbers, ['15.2 days', '11.2 days', '14 to 21 days']);
  const looks = await bars().evaluateAll(all => all.map(b => b.className));
  assert.match(looks[0] ?? '', /bg-slate-900/, 'the case shown is dark');
  assert.match(looks[1] ?? '', /bg-slate-400/, 'the other is grey');
  assert.match(
    looks[2] ?? '',
    /bg-white.*border|border.*bg-white/,
    'and what people say has no fill, only its outline',
  );
  const [stale, documented, said] = await shares();
  assert.ok(
    Math.abs((stale ?? 0) - 364 / 504) < 0.003,
    `the longest case is ${stale} of the way, not 364 of 504 hours`,
  );
  assert.ok(Math.abs((documented ?? 0) - 268 / 504) < 0.003, `and the other is ${documented}`);
  assert.ok(Math.abs((said ?? 0) - 336 / 504) < 0.003, `what people say starts as the shortest, 14 days: ${said}`);
  assert.ok(Math.abs(((await lineAt()) ?? 0) - 168 / 504) < 0.003, 'the target is at 7 days along the same hours');
  assert.strictEqual(await text(everyCase.locator('p')), '', 'no case is left out of it');

  // the timeline has the target as a dashed line, in a row of its own above the days, and the days are not covered by it
  assert.ok((await timeline.locator('.border-dashed.w-0').count()) >= 12, 'a dashed line in each row down the chart');
  assert.match(await text(timeline), /Target, 7 days/);
  assert.deepStrictEqual(await ticks(), ['Day 0', 'Day 7', 'Day 14']);
  assert.strictEqual(await notCovered(), true, 'no label of a day has the line over it');
  assert.strictEqual(await text(timeline.locator('figcaption')), 'Target, 7 days', 'and a screen reader is told it');

  // Planned against actual, with the gap and why the case keeps coming back
  assert.strictEqual(await targetBox.inputValue(), '7');
  assert.strictEqual(await fromBox.inputValue(), '14');
  assert.strictEqual(await toBox.inputValue(), '21');
  assert.deepStrictEqual(await texts(planned.locator('[aria-live]')), [
    'Up to 5.8 days aren’t on your map Even the slowest case here takes 15.2 days. Some steps take longer than the cards say, or something happens that no card mentions.',
  ]);
  assert.strictEqual(await text(planned.locator('span.text-xs')), 'These times are kept with Keep these values.');
  assert.strictEqual(await sideways(), false);
  await shot('time-both-1200');

  // why the case keeps coming back is said whenever a send-back holds it up, and the case's send-backs do, each for 20 hours,
  // whether or not the order for the hardware, which holds it up most, is started with the request
  const why = frame.getByRole('heading', { name: 'Why it keeps coming back' });
  const reason = 'IT service desk can’t see Sponsor, which Create account uses. Roles lists this too.';
  assert.strictEqual(
    await text(why.locator('+ p')),
    reason,
    'a send-back holds it up, though the hardware holds it up most',
  );
  await click(frame.getByRole('button', { name: 'Start it sooner: Order hardware' }));
  await until(
    async () => (await text(headline)) === 'Being sent back to Create account cost 4 of the 14.2 days',
    'with the hardware sooner a send-back holds it up most',
  );
  assert.strictEqual(await text(why.locator('+ p')), reason);
  await click(tries.nth(0).getByRole('button', { name: /^Undo/ }));
  await until(
    async () => (await text(headline)) === 'Order hardware waits for steps it may not need',
    'and undone, the hardware holds it up again',
  );

  // the other case has no hold-up that was sent back, so no reason is given
  await frame.getByLabel('Case', { exact: true }).selectOption({ label: 'As documented' });
  await until(
    async () => (await text(headline)) === 'Send training list waits for steps it may not need',
    'the other case is shown',
  );
  assert.strictEqual(await text(aimLine), 'The target is 7 days: missed by 4.2 days');
  assert.strictEqual(
    await frame.getByRole('heading', { name: 'Why it keeps coming back' }).count(),
    0,
    'nothing is guessed',
  );
  assert.deepStrictEqual(
    await ticks(),
    ['Day 0', 'Day 2', 'Day 4', 'Day 6', 'Day 8', 'Day 10'],
    'the days of a 10-day case',
  );
  await frame.getByLabel('Case', { exact: true }).selectOption({ label: 'With stale docs' });
  await until(
    async () => (await text(headline)) === 'Order hardware waits for steps it may not need',
    'back to the first',
  );

  // the table says the target in a line above it
  await click(frame.getByRole('button', { name: 'Show as a table' }));
  await frame.locator('table caption').waitFor({ state: 'attached' });
  assert.strictEqual(
    await text(frame.locator('p', { hasText: /^The target is 7 days\. The case/ })),
    'The target is 7 days. The case finishes after 15 days 4 h: missed by 8.2 days.',
  );
  await click(frame.getByRole('button', { name: 'Show as a chart' }));
  await timeline.waitFor();

  // the target is set, changed and cleared from its box by keyboard, and read when Enter is pressed or the box is left
  await targetBox.focus();
  await targetBox.fill('1');
  await targetBox.pressSequentially('0');
  assert.strictEqual(await text(aimLine), 'The target is 7 days: missed by 8.2 days', 'a key press sends nothing');
  await targetBox.press('Enter');
  await until(async () => (await text(aimLine)) === 'The target is 10 days: missed by 5.2 days', 'Enter sets it');
  assert.strictEqual(await text(frame.locator('text=Target, 10 days').first()), 'Target, 10 days', 'the charts say it');
  // a change of position is delayed in the lag run as any change is, so it is waited for
  await until(async () => Math.abs(((await lineAt()) ?? 0) - 240 / 504) < 0.003, 'and the line moved with it');
  await setBox(targetBox, '21', 'Tab');
  await until(
    async () => (await text(aimLine)) === 'The target is 21 days: met, with 5.8 days to spare',
    'leaving sets it',
  );
  assert.deepStrictEqual(
    await ticks(),
    ['Day 0', 'Day 7', 'Day 14', 'Day 21'],
    'the axis runs on to a target past the case',
  );
  assert.strictEqual(await notCovered(), true, 'and the label at its end is not covered by the line');
  assert.match((await aimLine.getAttribute('class')) ?? '', /text-green-700/, 'a met target is green, and says met');
  await setBox(targetBox, '7.25');
  await until(
    async () => (await text(aimLine)) === 'The target is 7 days 7 h 12 min: missed by 7.9 days',
    'to a tenth of a day',
  );
  assert.strictEqual(await targetBox.inputValue(), '7.3');
  await setBox(targetBox, '');
  await until(async () => (await aimLine.count()) === 0, 'an empty box takes the target away');
  assert.strictEqual(await text(everyCase.locator('h3')), 'Every case against what people say');
  assert.strictEqual(await timeline.locator('.border-dashed.w-0').count(), 0, 'and its line is gone');
  assert.strictEqual(await lineAt(), null);
  await setBox(targetBox, '7');
  await until(
    async () => (await text(aimLine)) === 'The target is 7 days: missed by 8.2 days',
    'and it can be put back',
  );

  // what is not a number is said so and changes nothing, and Escape puts back what the box showed
  await setBox(targetBox, 'a week');
  assert.strictEqual(await text(frame.getByRole('alert')), 'Use a number of days, such as 7 or 7.5.');
  assert.strictEqual(await targetBox.getAttribute('aria-invalid'), 'true');
  assert.strictEqual(await text(aimLine), 'The target is 7 days: missed by 8.2 days');
  await targetBox.press('Escape');
  assert.strictEqual(await targetBox.inputValue(), '7');
  assert.strictEqual(await frame.getByRole('alert').count(), 0);
  await setBox(targetBox, '0');
  assert.strictEqual(await frame.getByRole('alert').count(), 1, 'nothing is not a time of 0 days');
  await targetBox.press('Escape');

  // what people say: either end, a range or one number, taken away from either end
  await setBox(fromBox, '10');
  assert.deepStrictEqual([await fromBox.inputValue(), await toBox.inputValue()], ['10', '21']);
  await setBox(toBox, '16');
  await until(async () => (await gap.first().innerText()).startsWith('Up to 20 hours aren’t on your map'), 'to is set');
  await setBox(toBox, '15');
  await until(
    async () => (await text(gap.first().locator('b'))) === 'Your map covers the time people say it takes',
    'it covers',
  );
  assert.strictEqual(
    await text(gap.first().locator('span')),
    'The slowest case here takes 15.2 days, and people say 10 to 15 days.',
  );
  await setBox(fromBox, '20');
  assert.deepStrictEqual(
    [await fromBox.inputValue(), await toBox.inputValue()],
    ['20', '20'],
    'from past to takes it along',
  );
  await setBox(toBox, '');
  assert.deepStrictEqual(
    [await fromBox.inputValue(), await toBox.inputValue()],
    ['', ''],
    'one number emptied is taken away',
  );
  assert.match(
    await text(gap.first()),
    /^Fill in how long people say it usually takes, from the shortest to the longest\./,
  );
  assert.strictEqual(await text(everyCase.locator('h3')), 'Every case against the target');
  assert.strictEqual((await barWords()).length, 2, 'and the bar of what they say is gone');
  await setBox(toBox, '21');
  assert.deepStrictEqual(
    [await fromBox.inputValue(), await toBox.inputValue()],
    ['21', '21'],
    'one number is both ends',
  );
  await setBox(fromBox, '14');
  assert.deepStrictEqual([await fromBox.inputValue(), await toBox.inputValue()], ['14', '21']);
  assert.strictEqual(await text(gap.first().locator('b')), 'Up to 5.8 days aren’t on your map');
  await setBox(toBox, '');
  assert.deepStrictEqual(
    [await fromBox.inputValue(), await toBox.inputValue()],
    ['14', '14'],
    'the end of a range emptied leaves the other number, said once',
  );
  assert.strictEqual(await text(gap.first().locator('b')), 'Your map covers the time people say it takes');
  assert.strictEqual((await barWords()).at(-1), 'What people say it takes, 14 days');
  await setBox(fromBox, '');
  assert.deepStrictEqual([await fromBox.inputValue(), await toBox.inputValue()], ['', '']);
  await setBox(fromBox, '14');
  await setBox(toBox, '21');

  // Keep these values writes the three to a tweaks.json that had none, and they are there when the preview is built again
  await setBox(targetBox, '10');
  await setBox(fromBox, '12');
  await setBox(toBox, '18');
  await until(async () => (await page.locator('.kb-keep').count()) === 1, 'there is something to keep');
  await page.click('.kb-keep');
  await until(async () => 'flow.target.hours' in tweaksOf(tweaks), 'Keep these values writes the target');
  const kept = tweaksOf(tweaks);
  assert.strictEqual(kept['flow.target.hours'].value, 240);
  assert.strictEqual(kept['flow.actual.from'].value, 288);
  assert.strictEqual(kept['flow.actual.to'].value, 432);
  assert.deepStrictEqual(kept.cases, { kind: 'custom', label: 'Cases', value: null }, 'and keeps the control it had');
  // the bar is drawn again once the host has said the file is written, which is after the file is there
  await until(async () => (await page.locator('.kb-keep').count()) === 0, 'with nothing left to keep');
  await rebuild();
  await goTo('Time', headline);
  assert.deepStrictEqual(
    [await targetBox.inputValue(), await fromBox.inputValue(), await toBox.inputValue()],
    ['10', '12', '18'],
    'the times are as they were kept',
  );
  assert.strictEqual(await text(aimLine), 'The target is 10 days: missed by 5.2 days');

  // a time emptied and kept stays away though flow.json has it; moved and not kept, Reset puts it back
  await setBox(targetBox, '');
  await until(async () => (await aimLine.count()) === 0, 'the target is taken away');
  await page.click('.kb-keep');
  await until(async () => tweaksOf(tweaks)['flow.target.hours'].value === 0, 'the empty target is kept');
  await rebuild();
  await goTo('Time', headline);
  assert.strictEqual(await targetBox.inputValue(), '', 'flow.json has a target of 7 days, and it is still away');
  assert.strictEqual(await aimLine.count(), 0);
  await setBox(targetBox, '5');
  await until(async () => (await aimLine.count()) === 1, 'a target is set');
  await page.click('.kb-reset');
  await until(async () => (await aimLine.count()) === 0, 'Reset puts back what was kept, which is none');
  assert.strictEqual(await targetBox.inputValue(), '');
  await setBox(fromBox, '');
  await setBox(toBox, '');
  assert.deepStrictEqual(
    [await fromBox.inputValue(), await toBox.inputValue()],
    ['', ''],
    'an actual taken away is kept the same way',
  );
  await page.click('.kb-keep');
  await until(async () => tweaksOf(tweaks)['flow.actual.from'].value === 0, 'the empty actual is kept');
  assert.strictEqual(tweaksOf(tweaks)['flow.actual.to'].value, 0);
  assert.strictEqual(
    await everyCase.count(),
    0,
    'with neither a target nor what people say there is no chart of cases',
  );

  await quiet(page, { motion: false });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await close();
}
console.log('PROCESS TARGET OK');
