// How a process prototype's Simulate tab works the 100 runs out in the preview, on the AI pilot ideas flow: a control changed
// while they go leaves the last result up as being worked out again and ends on the new flow's result, said once; a control
// changed again before that ends on the last alone; leaving the tab stops the runs and coming back to a finished flow is at
// once; the runs are made a few at a time, so the page is never held up for more than a small part of them (the longest is
// printed); and a change being tried on Time is in the runs as a column of its own. (tests/processSimulate.ts has what the tab
// says and how it is laid out, and tests/processSimulateChanges.ts the columns.)
import assert from 'node:assert';
import { applyTries, type Try } from '../src/kit/process/engine/tries.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { columns } from './support/simChanges.ts';
import { need, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, text, tab, click, until, pilots, said, headline, prose, assumes, busy, again, loading } = w;
const c = checks();
const withPerWeek = (perWeek: number) => withTweaks(pilots, { 'flow.volume.perWeek': perWeek }).flow;
let longest = 0;
let work = 0;

try {
  await w.start();
  await w.open(raw('pilots'), 'AI pilot ideas');
  await w.widthTo(WIDE);
  await click(tab('Time'));
  await headline.first().waitFor();
  await w.watch();
  await click(tab('Simulate'));
  await w.expectPage(need(doneAll(pilots)), 'pilots');
  const opening = (await w.seenNow()).gap;
  console.log(`longest the page was held up opening the pilots flow, 6 a week: ${Math.round(opening * 10) / 10} ms`);

  await c.check(
    'a control changed while runs are going leaves the last result up, and ends on the new flow',
    async () => {
      const wanted = need(doneAll(withPerWeek(24)));
      await w.resetGap();
      await w.control({ 'flow.volume.perWeek': 24 });
      await again.waitFor();
      assert.strictEqual(await text(headline), said.headline, 'the old result stays while the new one is worked out');
      assert.strictEqual(await busy.first().getAttribute('aria-busy'), 'true');
      await w.expectPage(wanted, 'perWeek 24');
      const seen = await w.seenNow();
      assert.ok(
        seen.again.length > 0 && seen.again.every(h => h === said.headline),
        'the old headline stood throughout',
      );
      assert.strictEqual(seen.status.length, 2, 'the new result is said once, as the first was');
      assert.strictEqual(seen.status[1], `${sayOf(wanted).headline}. ${sayOf(wanted).count}`);
      const first = assumes.locator('ul[aria-label="Numbers"] > li').first();
      assert.strictEqual(await first.getByLabel('How many ideas a week').inputValue(), '24');
      assert.match(await text(first), /^How many come in .* You set this/);
      longest = seen.gap;
      work = seen.work;
    },
  );

  await c.check('a control changed again before it is done ends on the last one alone', async () => {
    const skipped = sayOf(need(doneAll(withPerWeek(3)))).count;
    const wanted = need(doneAll(withPerWeek(12)));
    const before = (await w.seenNow()).status.length;
    await w.resetGap();
    await w.control({ 'flow.volume.perWeek': 3 });
    await again.waitFor();
    await w.control({ 'flow.volume.perWeek': 12 });
    await w.expectPage(wanted, 'perWeek 12');
    const seen = await w.seenNow();
    assert.strictEqual(seen.status.length, before + 1, 'only the last is said');
    assert.ok(!seen.counts.includes(skipped), 'and the one that was given up on never drew');
  });

  await c.check('leaving the tab stops the runs, and coming back to a finished flow is at once', async () => {
    await w.control({ 'flow.volume.perWeek': 18 });
    await again.waitFor();
    await click(tab('Roles'));
    await headline.first().waitFor();
    // sleeps on purpose: the runs would be done by now (about two seconds of them) if leaving the tab did not stop them
    await w.page.waitForTimeout(3500);
    await click(tab('Simulate'));
    await loading.waitFor();
    await w.expectPage(need(doneAll(withPerWeek(18))), 'perWeek 18');
    const before = (await w.seenNow()).loading;
    await click(tab('Roles'));
    await click(tab('Simulate'));
    await headline.waitFor();
    assert.strictEqual(await busy.count(), 0, 'it is not worked out again');
    assert.strictEqual((await w.seenNow()).loading, before, 'and never says it is');
  });

  // set against the time the same runs took, since how long one batch takes is the machine's: about 40 ms here and 70 in CI
  await c.check('the runs are made a few at a time, and none holds the page up for a tenth of the work', async () => {
    const { long } = await w.seenNow();
    const held = `${Math.round(longest * 10) / 10} ms of ${Math.round(work)} ms, long tasks: ${long}`;
    console.log(`longest the page was held up, 24 a week: ${held}`);
    assert.ok(work > 0, 'it was seen at work');
    assert.ok(longest < work / 10, `the page was held up for ${held}`);
  });

  await c.check(
    'a change being tried is in the runs, as a column of its own beside the process as it is now',
    async () => {
      await click(tab('Time'));
      await click(frame.getByRole('button', { name: 'Try a change', exact: true }));
      const side = frame.locator('aside[aria-label="Try a change"]');
      await side.waitFor();
      await click(side.getByRole('button', { name: 'Skip a step' }));
      const form = frame.getByRole('form', { name: 'Skip a step' });
      const step = form.getByLabel('Step to skip');
      await step.selectOption({ label: 'Review its security · Security' });
      const chosen = await step.inputValue();
      assert.strictEqual(await form.getByLabel('Skip it as').count(), 0, 'there is no choice to skip it as');
      await click(form.getByRole('button', { name: 'Try this' }));
      await form.waitFor({ state: 'detached' });
      await click(tab('Simulate'));
      const skip: Try = { kind: 'skip', step: chosen };
      assert.deepStrictEqual(applyTries(withPerWeek(18), [skip]).ignored, []);
      const wanted = columns([skip], withPerWeek(18));
      const names = frame.locator('ul[aria-label="Changes side by side"] > li h3');
      await names.nth(1).waitFor();
      await busy.waitFor({ state: 'detached', timeout: 30000 });
      assert.deepStrictEqual(
        await w.texts(names),
        wanted.variants.map(v => v.name),
        'a column for the process as it is now and one for the change',
      );
      assert.strictEqual(await text(headline.first()), wanted.headline.text, 'and the headline says what it does');
      assert.strictEqual(
        await prose.filter({ hasText: 'Showing the process with' }).count(),
        0,
        'with no note that it is shown',
      );
      await click(tab('Time'));
      const listed = side.locator('ol > li');
      await click(listed.getByRole('button', { name: 'Undo' }));
      await until(async () => (await listed.count()) === 0, 'the change is undone');
      await click(tab('Simulate'));
      await w.expectPage(need(doneAll(withPerWeek(18))), 'and put back');
    },
  );

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
