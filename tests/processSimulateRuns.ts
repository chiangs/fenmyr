// How a process prototype's Simulate tab works the 100 runs out in the preview, on the AI pilot ideas flow: a control changed
// while they go leaves the last result up as being worked out again and ends on the new flow's result, said once; a control
// changed again before that ends on the last alone; leaving the tab stops the runs and coming back to a finished flow is at
// once; the page is never held up for long (the longest is printed); and a change being tried on Time is in the runs, with a
// note on this tab. (tests/processSimulate.ts has what the tab says and how it is laid out.)
import assert from 'node:assert';
import { applyTries } from '../src/kit/process/engine/tries.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { need, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, text, tab, click, until, pilots, said, panel, headline, assumes, busy, again, loading } = w;
const c = checks();
const withPerWeek = (perWeek: number) => withTweaks(pilots, { 'flow.volume.perWeek': perWeek }).flow;
let longest = 0;

try {
  await w.start();
  await w.open(raw('pilots'), 'AI pilot ideas');
  await w.widthTo(WIDE);
  await click(tab('Time'));
  await headline.first().waitFor();
  await w.watch();
  await click(tab('Simulate'));
  await w.expectPage(need(doneAll(pilots)), 'pilots');
  longest = (await w.seenNow()).gap;
  console.log(`longest the page was held up opening the pilots flow, 6 a week: ${Math.round(longest * 10) / 10} ms`);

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
      assert.strictEqual(
        await text(assumes.locator('li').first()),
        'How many come in 24 ideas a week for 26 weeks You set this',
      );
      longest = Math.max(longest, seen.gap);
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
    longest = Math.max(longest, seen.gap);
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

  await c.check(
    'the page is held up for under 50 ms at a time while it works, and the browser sees no long task',
    async () => {
      const seen = await w.seenNow();
      console.log(
        `longest the page was held up, up to 24 a week: ${Math.round(longest * 10) / 10} ms, long tasks: ${seen.long}`,
      );
      assert.ok(longest < 50, `the page was held up for ${longest} ms`);
      assert.strictEqual(seen.long, 0);
    },
  );

  await c.check('a change being tried is in the runs, with a note on this tab that it is', async () => {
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
    const tried = applyTries(withPerWeek(18), [{ kind: 'skip', step: chosen }]);
    assert.deepStrictEqual(tried.ignored, []);
    await w.expectPage(need(doneAll(tried.flow)), 'a step skipped');
    assert.strictEqual(
      await text(panel.locator('p', { hasText: 'Showing the process with the change' })),
      'Showing the process with the change you’re trying. Cases, Time and Roles list it.',
    );
    await click(tab('Time'));
    const listed = side.locator('ol > li');
    await click(listed.getByRole('button', { name: 'Undo' }));
    await until(async () => (await listed.count()) === 0, 'the change is undone');
    await click(tab('Simulate'));
    await w.expectPage(need(doneAll(withPerWeek(18))), 'and put back');
  });

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
