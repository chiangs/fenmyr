// A process prototype's Cases view against the process's target, and what a change tried does to it, in the preview. On a copy
// of the client onboarding flow with a target of 7 days and an actual of 14 to 21: each case in Cases says whether it met the
// target and by how much, and five changes tried turn missed into met there, in Time and in the scorecard's cases within the
// target. A flow with a target only and a flow with neither show what they have and nothing more, and at 375 px every part fits.
import assert from 'node:assert';
import type { Locator } from 'playwright';
import { quiet } from './support/settled.ts';
import { targetWorld } from './support/targetWorld.ts';

const w = await targetWorld();
const {
  close,
  start,
  l,
  page,
  frame,
  texts,
  text,
  tab,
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
  panel,
  tries,
  scorecard,
  WIDE,
  widthTo,
  shot,
  TARGET,
  ACTUAL,
  flowOf,
  open,
  goTo,
  setBox,

  barWords,
  lineAt,
  ticks,
  notCovered,
  rows,
  tryOff,
  trySkip,
  sideways,
} = w;

try {
  await start();

  // Cases says of each case whether it met the target and by how much, and Time and the scorecard say the same of changes
  await open(flowOf({ target: TARGET, actual: ACTUAL }));
  await widthTo(WIDE);
  await rows.first().waitFor();
  assert.deepStrictEqual(await texts(frame.locator('thead th')), [
    'Case',
    'What people chose',
    'Path',
    'Outcome',
    'Took',
    'Target, 7 days',
    'Check',
  ]);
  const standing = () => Promise.all([0, 1].map(n => text(rows.nth(n).locator('td').nth(-2))));
  assert.deepStrictEqual(await standing(), ['Missed by 4.2 days', 'Missed by 8.2 days']);
  const colours = await rows
    .locator('td')
    .nth(-2)
    .locator('span')
    .evaluateAll(all => all.map(s => s.className));
  assert.match(colours[0] ?? '', /text-red-700/, 'and a miss is in red, with its words');
  await shot('cases-1200');

  await click(frame.getByRole('button', { name: 'Try a change', exact: true }));
  await panel.waitFor();
  // the first four leave the cases 4 hours over a week, so it takes these five to bring both inside it
  await tryOff('Create account → Answer missing details, after Details missing');
  await tryOff('Training on portal A → Find the right training link, after Link is stale');
  await trySkip('Order hardware · Hardware team');
  await trySkip('Send training list · Host manager');
  await trySkip('Create account for portal B · IT service desk');
  await until(async () => (await tries.count()) === 5, 'all five changes are listed');
  await until(
    async () =>
      (await standing()).join('|') ===
      'Met, with 2.8 days to spare was missed by 4.2 days|Met, with 2.8 days to spare was missed by 8.2 days',
    'each case says it now meets the target, and what it did before',
  );
  const met = await rows
    .locator('td')
    .nth(-2)
    .locator('span')
    .first()
    .evaluate(s => s.className);
  assert.match(met, /text-green-700/, 'a met target is green, and says met');
  assert.match(await text(scorecard), /Cases within the target 0 → 2/, 'the scorecard counts them');
  assert.match(
    await text(scorecard),
    /^Typical case takes .* Cases within the target 0 → 2 Handovers per case/,
    'next to the typical time',
  );
  await shot('cases-tried-1200');
  await goTo('Time', headline);
  await until(
    async () => (await text(aimLine)) === 'Target met, with 2.8 days to spare',
    'Time says it of the case shown',
  );
  assert.strictEqual(await text(frame.locator('p', { hasText: /^Took / })), 'Took 4.2 days, was 11.2 days');
  assert.deepStrictEqual(await barWords(), [
    'As documented, 4.2 days, met, with 2.8 days to spare',
    'With stale docs, 4.2 days, met, with 2.8 days to spare',
    'What people say it takes, 14 to 21 days',
  ]);
  assert.match(
    await text(gap.first()),
    /^Up to 5\.8 days aren’t on your map Even the slowest case here takes 15\.2 days/,
    'the gap is of the process without what is tried, since that is what people were asked about',
  );
  await shot('time-tried-1200');
  await click(tries.nth(4).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await text(aimLine)) === 'Target still missed by 4 hours', 'one change undone');
  await click(tries.nth(3).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await text(aimLine)) === 'Target still missed by 28 hours', 'and another');
  await click(tries.nth(2).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await text(aimLine)) === 'Target still missed by 4.2 days', 'and a third');
  await click(tries.nth(1).getByRole('button', { name: /^Undo/ }));
  await click(tries.nth(0).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await text(aimLine)) === 'The target is 7 days: missed by 8.2 days', 'and the rest');

  // the buttons on the list take the case inside the target, and a screen reader hears where each leaves it
  const heard = frame.locator('[role="tabpanel"] p[role="status"]');
  // by name, since once both cases take the same, the one first in the list is shown, and a change tried says nothing of the other
  await frame.getByLabel('Case', { exact: true }).selectOption({ label: 'With stale docs' });
  const press = async (button: string, said: string, why: string) => {
    await click(frame.getByRole('button', { name: button }));
    await until(async () => (await text(heard)) === said, why);
  };
  await press(
    'Start it sooner: Order hardware',
    'Took 14.2 days, was 15.2 days. Target still missed by 7.2 days',
    'the hardware sooner is not enough',
  );
  await press(
    'Turn this path off: Create account to Answer missing details',
    'Took 10.2 days, was 15.2 days. Target still missed by 3.2 days',
    'nor is the path off as well',
  );
  await press(
    'Turn this path off: Training on portal A to Find the right training link',
    'Took 8.2 days, was 15.2 days. Target still missed by 28 hours',
    'nor the other path',
  );
  await press(
    'Start it sooner: Send training list',
    'Took 7.2 days, was 15.2 days. Target still missed by 4 hours',
    'nor the list sent with the request',
  );
  await press(
    'Start it sooner: Create account for portal B',
    'Took 4.2 days, was 15.2 days. Target met, with 2.8 days to spare',
    'the account for portal B started with it is',
  );
  await shot('time-buttons-1200');

  // a target and nothing else: its chart without a bar for what people say, and what to fill in
  await open(flowOf({ target: TARGET }));
  await widthTo(WIDE);
  await goTo('Time', headline);
  assert.strictEqual(await text(aimLine), 'The target is 7 days: missed by 8.2 days');
  assert.strictEqual(await text(everyCase.locator('h3')), 'Every case against the target');
  assert.deepStrictEqual(await barWords(), [
    'With stale docs, 15.2 days, missed by 8.2 days',
    'As documented, 11.2 days, missed by 4.2 days',
  ]);
  assert.strictEqual(await text(everyCase.locator('span.text-xs')), 'Dark: the case shown above.');
  assert.deepStrictEqual(
    [await targetBox.inputValue(), await fromBox.inputValue(), await toBox.inputValue()],
    ['7', '', ''],
  );
  assert.match(await text(gap.first()), /^Fill in how long people say it usually takes/);
  assert.strictEqual(await planned.locator('[aria-live] > div').count(), 0, 'and there is no gap to say');
  await shot('time-target-1200');

  // what people say and no target: the chart has no line, and no case is said to meet or miss anything
  await open(flowOf({ actual: ACTUAL }));
  await widthTo(WIDE);
  await goTo('Time', headline);
  assert.strictEqual(await aimLine.count(), 0);
  assert.strictEqual(await text(everyCase.locator('h3')), 'Every case against what people say');
  assert.deepStrictEqual(await barWords(), [
    'With stale docs, 15.2 days',
    'As documented, 11.2 days',
    'What people say it takes, 14 to 21 days',
  ]);
  assert.strictEqual(await lineAt(), null, 'no line of a target');
  assert.strictEqual(await timeline.locator('.border-dashed.w-0').count(), 0);
  assert.strictEqual(await timeline.locator('figcaption').count(), 0);
  assert.strictEqual(await targetBox.inputValue(), '');
  assert.match(await text(gap.first().locator('b')), /^Up to 5.8 days/);
  await shot('time-actual-1200');

  // neither: Time and Cases are as they were, with the boxes to fill in
  await open(flowOf({}));
  await widthTo(WIDE);
  await rows.first().waitFor();
  assert.strictEqual(await text(frame.locator('thead th').nth(-2)), 'Took', 'no column for a target');
  assert.strictEqual(await rows.first().locator('td').count(), 5, 'and none in its rows');
  await goTo('Time', headline);
  assert.strictEqual(await aimLine.count(), 0);
  assert.strictEqual(await everyCase.count(), 0, 'no chart of cases');
  assert.strictEqual(await timeline.locator('.border-dashed.w-0').count(), 0);
  assert.strictEqual(await timeline.locator('figcaption').count(), 0);
  assert.deepStrictEqual(
    [await targetBox.inputValue(), await fromBox.inputValue(), await toBox.inputValue()],
    ['', '', ''],
  );
  assert.match(
    await text(gap.first()),
    /^Fill in how long people say it usually takes, from the shortest to the longest\. Then this/,
  );
  assert.deepStrictEqual(await ticks(), ['Day 0', 'Day 7', 'Day 14']);
  await shot('time-neither-1200');
  await setBox(targetBox, '7');
  await until(async () => (await aimLine.count()) === 1, 'a target can be said where there was none');
  await setBox(targetBox, '');
  await click(tab('Cases'));
  await click(frame.getByRole('button', { name: 'Try a change', exact: true }));
  await panel.waitFor();
  await tryOff('Create account → Answer missing details, after Details missing');
  await until(async () => (await tries.count()) === 1, 'a change is tried');
  assert.doesNotMatch(
    await text(scorecard),
    /within the target/,
    'with no target the scorecard has no count of cases within it',
  );

  // at 375 px every part fits, the names go above their bars, and the three boxes are in view
  await open(flowOf({ target: TARGET, actual: ACTUAL }));
  await widthTo(375);
  await goTo('Time', headline);
  assert.strictEqual(await sideways(), false, 'nothing scrolls sideways');
  const room = await everyCase.evaluate(section => {
    const cells = [...section.querySelectorAll(':scope > div:not(:first-child) > div:not([aria-hidden])')];
    const [name, track] = [cells[0]?.getBoundingClientRect(), cells[1]?.getBoundingClientRect()];
    return { above: (name?.bottom ?? 1) <= (track?.top ?? 0) + 1, width: track?.width ?? 0 };
  });
  assert.ok(room.above, 'the names are above their bars');
  assert.ok(room.width >= 280, `the bars have ${room.width} px`);
  const inView = (box: Locator) => box.evaluate(b => b.getBoundingClientRect().right <= window.innerWidth + 0.5);
  assert.deepStrictEqual(await Promise.all([targetBox, fromBox, toBox].map(inView)), [true, true, true]);
  assert.strictEqual(await notCovered(), true);
  await shot('time-both-375');
  await open(flowOf({ target: TARGET }));
  await widthTo(375);
  await goTo('Time', headline);
  await shot('time-target-375');
  await open(flowOf({}));
  await widthTo(375);
  await goTo('Time', headline);
  await shot('time-neither-375');
  await open(flowOf({ target: TARGET, actual: ACTUAL }));
  await widthTo(375);
  await rows.first().waitFor();
  assert.strictEqual(await sideways(), false, 'Cases scrolls inside its table and not the page');
  await shot('cases-375');

  await quiet(page, { motion: false });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await close();
}
console.log('PROCESS TARGET CASES OK');
