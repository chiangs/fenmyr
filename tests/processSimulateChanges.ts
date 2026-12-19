// A process prototype's Simulate tab with changes tried, on the AI pilot ideas flow in a preview 1100 px wide and then phone wide,
// all by the keyboard: the Try a change button opens the panel in a column above What this assumes and the results keep 560 px;
// with Legal at 6 a week there is a column for the process as it is now and one for the change, with the figures, how sure it is
// and where the queue went that the engine gives; with sent back 15% of the time and half of the passed-on ideas going straight to
// Pilot approved there is a column for each and for all of them together, the best with a border, on one scale, and adding one
// runs only that one and all of them together; Put this one on the board sends that change alone and the panel's button all of
// them; an earlier version compared with is a column named by its label; a change worked out as no clear difference goes in a
// line under the columns, which can show it; and the longest hold-up
// while the columns are made again after a control moved is a small share of the time they took (as tests/processSimulateRuns.ts
// measures it). With nothing tried the tab is as it was.
import assert from 'node:assert';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { columns, LEGAL, LOW, SENT_BACK, SOONER } from './support/simChanges.ts';
import { changesPage } from './support/simChangesPage.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, text, texts, tab, click, until, pilots, headline, assumes, said } = w;
const c = checks();
const {
  panel,
  list,
  cols,
  column,
  settled,
  tryLegal,
  trySentBack,
  tryLow,
  trySooner,
  watch,
  seenNow,
  resetSeen,
  listenForPuts,
  compareWith,
  puts,
  expectColumns,
  atPhone,
  layout,
} = changesPage(w);

try {
  await w.start();
  await w.open(raw('pilots'), 'AI pilot ideas');
  await w.widthTo(WIDE);
  await click(tab('Simulate'));
  await w.expectPage(need(doneAll(pilots)), 'nothing tried');
  await watch();
  await listenForPuts();
  const opener = frame.getByRole('button', { name: 'Try a change', exact: true });

  await c.check('with nothing tried the tab is as it was, with a button for the panel', async () => {
    assert.strictEqual(await list.count(), 0, 'no columns');
    assert.strictEqual(await panel.count(), 0, 'and no panel until it is asked for');
    assert.strictEqual(await opener.count(), 1);
    assert.strictEqual(await assumes.count(), 1, 'What this assumes is beside the results');
    await w.shot(`0-none-${WIDE}`);
    await w.widthTo(PHONE);
    assert.strictEqual(await w.sideways(), false);
    await w.shot(`0-none-${PHONE}`);
    await w.widthTo(WIDE);
  });

  await c.check('the button opens the panel above What this assumes, and the results keep their room', async () => {
    await opener.focus();
    await page.keyboard.press('Enter');
    await panel.waitFor();
    await frame.getByRole('button', { name: 'Close' }).waitFor();
    assert.strictEqual(await opener.count(), 0, 'the button goes while the panel is there');
    assert.strictEqual(await assumes.count(), 1, 'and What this assumes stays');
    await layout('panel open, nothing tried', true);
  });

  await c.check('one change gives the process as it is now and that change, with where the queue went', async () => {
    await tryLegal();
    await settled();
    const one = columns([LEGAL]);
    await expectColumns(one, [], 'Legal at 6 a week');
    assert.strictEqual(
      await text(headline.first()),
      '“Legal handles 6 a week” moves the queue to Governance board. It makes no clear difference to how long ideas take.',
    );
    assert.strictEqual(
      await text(column('Legal handles 6 a week').locator('p', { hasText: 'No clear' })),
      'No clear difference',
    );
    assert.strictEqual(
      await list.getByText('Also tried, with no clear difference').count(),
      0,
      'a queue that moved stays',
    );
    assert.strictEqual(
      await panel.getByText(/^Shows in/).count(),
      0,
      'the panel leaves out the note that a change shows only on another tab, since it shows here',
    );
    const entry = columns([LEGAL]).variants[1];
    assert.ok(entry && entry.name === 'Legal handles 6 a week');
    await layout('one change', true);
    await w.shot(`1-one-${WIDE}`);
    await atPhone('1-one', 'one change');
  });

  await c.check(
    'three changes give a column for each and for all of them, the best with a border, on one scale',
    async () => {
      await resetSeen();
      await trySentBack();
      await settled();
      await expectColumns(columns([LEGAL, SENT_BACK]), [], 'two changes');
      assert.deepStrictEqual((await seenNow()).busy.toSorted(), [
        'All of them together',
        'Send back for detail 15% of the time',
      ]);
      await resetSeen();
      await tryLow();
      await settled();
      const three = columns([LEGAL, SENT_BACK, LOW]);
      await expectColumns(three, [], 'three changes');
      assert.deepStrictEqual(
        (await seenNow()).busy.toSorted(),
        ['All of them together', 'Low risk route'],
        'adding a change runs that one and all of them together, and none of the others',
      );
      assert.strictEqual(await text(headline.first()), three.headline.text);
      assert.strictEqual(
        three.headline.text,
        '“Legal handles 6 a week” moves the queue to Governance board. “Low risk route” removes it. “Low risk route” is the fastest of 3 changes tried. It saves 5 to 10.1 weeks in 8 in 10 runs.',
      );
      const edged = await cols.evaluateAll(all =>
        all.filter(li => li.className.includes('border-blue-600')).map(li => li.querySelector('h3')?.textContent),
      );
      assert.deepStrictEqual(edged, ['Low risk route'], 'the best one is the one with a border');
      // one scale: the same marks up the side of every chart, and the same people in each
      const scales = await cols.evaluateAll(all =>
        all.map(li =>
          [...li.querySelectorAll('svg g')]
            .filter(g => g.querySelector('line'))
            .map(g => g.textContent)
            .join(' '),
        ),
      );
      assert.ok(scales[0] && scales.every(s => s === scales[0]), `one scale: ${JSON.stringify(scales)}`);
      const drawn = await cols.evaluateAll(all =>
        all.map(li =>
          (li.querySelector('svg[aria-label*="At the end"]')?.getAttribute('aria-label') ?? '')
            .replace(/[0-9]+/g, '')
            .replace(/^.*At the end, /, ''),
        ),
      );
      assert.ok(
        drawn[0] && drawn.every(d => d === drawn[0]),
        `the same lines in every column: ${JSON.stringify(drawn)}`,
      );
      assert.strictEqual(await frame.locator('ul[aria-label="Lines"] > li').count(), 2, 'with one legend');
      await layout('three changes', true);
      await w.shot(`3-three-${WIDE}`);
      await atPhone('3-three', 'three changes');
    },
  );

  await c.check(
    'Put this one on the board sends that change alone, and the panel’s button sends them all',
    async () => {
      await frame.getByLabel('Figures for').focus();
      await page.keyboard.press('Tab');
      const legal = column('Legal handles 6 a week').getByRole('button', { name: 'Put this one on the board' });
      assert.ok(
        await legal.evaluate(x => x === document.activeElement),
        'the next stop after the figures’ end is the first change',
      );
      await page.keyboard.press('Enter');
      await until(async () => (await puts()).length === 1, 'Fenmyr is told');
      assert.deepStrictEqual(JSON.parse((await puts())[0] ?? ''), [LEGAL]);
      await click(column('Low risk route').getByRole('button', { name: 'Put this one on the board' }));
      await until(async () => (await puts()).length === 2, 'and again for another change');
      assert.deepStrictEqual(JSON.parse((await puts())[1] ?? ''), [LOW]);
      await click(panel.getByRole('button', { name: 'Put these on the board' }));
      await until(async () => (await puts()).length === 3, 'and for all of them');
      assert.deepStrictEqual(JSON.parse((await puts())[2] ?? ''), [LEGAL, SENT_BACK, LOW]);
    },
  );

  await c.check(
    'a control moved makes every column again a few runs at a time, and holds the page up for little of it',
    async () => {
      const more = withTweaks(pilots, { 'flow.volume.perWeek': 12 }).flow;
      const wanted = columns([LEGAL, SENT_BACK, LOW], more);
      await resetSeen();
      await w.control({ 'flow.volume.perWeek': 12 });
      await until(async () => (await seenNow()).busy.length > 0, 'the columns are being worked out');
      assert.ok((await headline.first().innerText()).length > 0, 'a headline stands while they are');
      await settled();
      await expectColumns(wanted, [], 'twelve a week');
      const seen = await seenNow();
      assert.deepStrictEqual(
        seen.busy.toSorted(),
        [...wanted.variants.map(v => v.name)].toSorted(),
        'every column was worked out again',
      );
      const held = `${Math.round(seen.gap * 10) / 10} ms of ${Math.round(seen.work)} ms`;
      console.log(`longest the page was held up, ${wanted.variants.length} columns at 12 a week: ${held}`);
      assert.ok(seen.work > 0, 'it was seen at work');
      assert.ok(seen.gap < seen.work / 10, `the page was held up for ${held}`);
      await resetSeen();
      await w.control({ 'flow.volume.perWeek': 6 });
      await expectColumns(columns([LEGAL, SENT_BACK, LOW]), [], 'put back');
      assert.deepStrictEqual((await seenNow()).busy, [], 'put back to what was worked out before, it is at once');
    },
  );

  await c.check('undoing every change puts the tab back as it was', async () => {
    for (let i = 0; i < 3; i++) await click(panel.getByRole('button', { name: /^Undo/ }).first());
    await w.expectPage(need(doneAll(pilots)), 'all undone');
    assert.strictEqual(await list.count(), 0);
  });

  await c.check(
    'an earlier version compared with is a column named by its label, and comparing with nothing takes it away',
    async () => {
      const earlier = raw('pilots');
      earlier.people.find((p: { id: string }) => p.id === 'legal').handles.cases = 6;
      const label = 'Last commit';
      await compareWith(label, JSON.stringify(earlier));
      await settled();
      const wanted = columns([], undefined, { label, flow: readFlow(earlier) });
      await expectColumns(wanted, [], 'compared with an earlier version');
      assert.deepStrictEqual(await texts(cols.locator('h3')), ['As it is now', label]);
      assert.strictEqual(
        await text(headline.first()),
        `No clear difference between now and “${label}” in how long ideas take.`,
      );
      await compareWith(label, null);
      await w.expectPage(need(doneAll(pilots)), 'compared with nothing');
      assert.strictEqual(await list.count(), 0);
    },
  );

  await c.check('an earlier version that says no volume, or another one, has a column that says so', async () => {
    const label = 'Before the build';
    const { volume, ...without } = raw('pilots');
    await compareWith(label, JSON.stringify(without));
    await until(async () => (await column(label).count()) === 1, 'the earlier version has a column');
    const busy = frame.locator('[aria-busy="true"]');
    await until(async () => (await busy.count()) === 0, 'nothing is left to work out');
    assert.strictEqual(await text(headline.first()), said.headline, 'the headline is the process as it is now');
    const column1 = await text(column(label));
    assert.match(column1, /It doesn’t say how many come in, so there is nothing to run\./);
    assert.doesNotMatch(column1, /Working it out/);
    await compareWith(label, JSON.stringify({ ...without, volume: { ...volume, perWeek: 3 } }));
    await until(
      async () => /\d+ to \d+ in “Before the build”/.test(await text(headline.first().locator('..'))),
      'the two are not the same ideas',
    );
    await settled();
    assert.match(
      await text(headline.first()),
      /^Slower now than in “Before the build”\. The process as it is now adds [\d.]+ to [\d.]+ weeks in 8 in 10 runs\. A typical idea takes /,
    );
    await compareWith(label, null);
    await w.expectPage(need(doneAll(pilots)), 'compared with nothing');
  });

  await c.check('a change with no clear difference goes in a line under the columns, which can show it', async () => {
    await trySooner();
    await settled();
    const only = columns([SOONER]);
    const name = 'Start Review it for legal right after Assess the pilot';
    await expectColumns(only, [name], 'no clear difference');
    assert.strictEqual(await text(headline.first()), `“${name}” makes no clear difference to how long ideas take.`);
    const line = frame.getByText('Also tried, with no clear difference:');
    assert.strictEqual(await text(line.locator('..')), `Also tried, with no clear difference: ${name} (8.5 weeks).`);
    await layout('no clear difference', true);
    await w.shot(`4-same-${WIDE}`);
    await atPhone('4-same', 'no clear difference');
    const show = frame.getByRole('button', { name: 'Show them' });
    await show.focus();
    await page.keyboard.press('Enter');
    await expectColumns(only, [], 'shown');
    assert.strictEqual(await text(column(name).locator('p', { hasText: 'No clear' })), 'No clear difference');
    const hide = frame.getByRole('button', { name: 'Hide them' });
    assert.strictEqual(await hide.getAttribute('aria-expanded'), 'true');
    await click(hide);
    await expectColumns(only, [name], 'hidden again');
  });

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
