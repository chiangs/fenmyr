// A process prototype's Simulate tab changes what it assumes where it says it, on the AI pilot ideas flow at 1100 px and at a
// phone's 375, by keyboard and by pointer: how many come in a week and for how many weeks, a choice's share, what a person
// handles and when they meet, how long a step takes, a limit taken away, given and put back. A number the flow won't take is
// said not to be and changes nothing. Taking away the limit of someone on the main path leaves no limit as a guess in its row. What the person set says "You set this", what it was and has a way back. (tests/processSimulateKept.ts has
// Keep these values, a later build, the others at a step that move together and a flow with no volume, and
// tests/processSimulateFrom.ts which card a number came from.) Screenshots go in the folder SIM_SHOTS names.
import assert from 'node:assert';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { pilotCards } from './support/simCards.ts';
import { panelOf, run } from './support/simPanel.ts';
import { pilotsRaw } from './support/simPilots.ts';
import { PHONE, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, text, tab, click, until, assumes, headline, setBox } = w;
const c = checks();
const { row, rowText, noLimit, perWeek, weeks, alert, said, percent, youSet, notSet } = panelOf(w);

try {
  await w.start();
  await w.open(pilotsRaw(), 'AI pilot ideas', pilotCards());
  await w.widthTo(WIDE);
  await w.watch();
  await click(tab('Simulate'));
  const start = run(pilotsRaw(), {});
  await w.expectPage(start, 'pilots');

  await c.check(
    'how many come in is typed and taken on Enter, says it is set and what it was, and the results follow once',
    async () => {
      assert.strictEqual(await perWeek.inputValue(), '6');
      assert.strictEqual(await weeks.inputValue(), '26');
      assert.strictEqual(
        await rowText('How many come in'),
        'How many come in ideas a week for weeks From “Ideas come in”',
      );
      assert.strictEqual(await alert.count(), 0);
      await setBox(perWeek, '4');
      const wanted = run(pilotsRaw(), { 'flow.volume.perWeek': 4 });
      await w.expectPage(wanted, 'four a week');
      assert.strictEqual(await perWeek.inputValue(), '4');
      assert.strictEqual(
        await rowText('How many come in'),
        'How many come in ideas a week for weeks You set this Was 6 ideas a week for 26 weeks. From “Ideas come in” Put back',
      );
      const told = await said();
      assert.strictEqual(told.length, 2, 'the new result is said once, as the first was');
      assert.strictEqual(told[1], `${sayOf(wanted).headline}. ${sayOf(wanted).count}`);
      await setBox(weeks, '13', 'Tab');
      await w.expectPage(run(pilotsRaw(), { 'flow.volume.perWeek': 4, 'flow.volume.weeks': 13 }), 'weeks, on leaving');
      assert.strictEqual((await said()).length, 3);
      await w.shot('edit-volume-1100');
    },
  );

  await c.check(
    'a number that is no number, or that the flow would not take, is said not to be and changes nothing',
    async () => {
      const before = await text(headline);
      await weeks.focus();
      await weeks.fill('500');
      await weeks.press('Enter');
      assert.strictEqual(await text(alert), 'Use a whole number of weeks from 1 to 104.');
      assert.strictEqual(await weeks.getAttribute('aria-invalid'), 'true');
      assert.strictEqual(await weeks.inputValue(), '500', 'what was typed stays to be corrected');
      await weeks.press('Escape');
      assert.strictEqual(await weeks.inputValue(), '13', 'Escape puts back what the box showed');
      assert.strictEqual(await alert.count(), 0);
      await setBox(perWeek, 'lots', 'Tab');
      assert.strictEqual(await text(alert), 'Use a number above 0, such as 6 or 2.5.');
      await perWeek.press('Escape');
      // a number that reads, but not in this flow, says why in the flow's own words
      await setBox(perWeek, '400');
      assert.match(await text(alert), /^Not taken: .+\.$/);
      assert.strictEqual(await perWeek.getAttribute('aria-invalid'), 'true');
      await w.shot('edit-refused-1100');
      await perWeek.press('Escape');
      assert.strictEqual(await perWeek.inputValue(), '4');
      assert.strictEqual(await text(headline), before, 'the results are as they were');
      assert.strictEqual((await said()).length, 3, 'and nothing more is said');
    },
  );

  await c.check('Put back, by pointer, puts a number back to what the flow said, and it is no longer set', async () => {
    await click(frame.getByRole('button', { name: 'Put back How many come in' }));
    await w.expectPage(start, 'put back');
    assert.strictEqual(await perWeek.inputValue(), '6');
    assert.strictEqual(await weeks.inputValue(), '26');
    assert.strictEqual(
      await rowText('How many come in'),
      'How many come in ideas a week for weeks From “Ideas come in”',
    );
    // typing what it was has the same end
    await setBox(perWeek, '3');
    await youSet('How many come in');
    await setBox(perWeek, '6');
    await notSet('How many come in');
    await w.expectPage(start, 'six again');
  });

  await c.check(
    'what a person handles is set as a number and a day or a week together, and put back as it was',
    async () => {
      const legal = frame.getByLabel('Legal handles, cases');
      const per = frame.getByLabel('Legal handles, a day or a week');
      assert.deepStrictEqual([await legal.inputValue(), await per.inputValue()], ['3', 'week']);
      await setBox(legal, '5');
      await youSet('Legal');
      await w.expectPage(run(pilotsRaw(), { 'flow.people.legal.handles.cases': 5 }), 'five a week');
      await per.selectOption('day');
      await until(async () => (await per.inputValue()) === 'day', 'a day is taken');
      await w.expectPage(
        run(pilotsRaw(), { 'flow.people.legal.handles.cases': 5, 'flow.people.legal.handles.per': 'day' }),
        'five a day',
      );
      assert.match(
        await rowText('Legal'),
        /^Legal .* You set this Take away Was 3 a week\. From “legal load” Put back/,
      );
      await click(frame.getByRole('button', { name: 'Put back Legal' }));
      await w.expectPage(start, 'put back');
      assert.deepStrictEqual([await legal.inputValue(), await per.inputValue()], ['3', 'week']);
      await notSet('Legal');
      // a number that no limit can have is refused
      await setBox(legal, '0');
      assert.match(await text(alert), /^Use a whole number above 0/);
      await legal.press('Escape');
    },
  );

  await c.check('when they meet is set as two numbers together', async () => {
    const every = frame.getByLabel('Governance board meets every, weeks');
    const upTo = frame.getByLabel('Governance board takes up to, cases');
    assert.deepStrictEqual([await every.inputValue(), await upTo.inputValue()], ['4', '10']);
    await setBox(every, '2');
    await youSet('Governance board');
    await setBox(upTo, '6', 'Tab');
    await w.expectPage(
      run(pilotsRaw(), { 'flow.people.board.meets.everyWeeks': 2, 'flow.people.board.meets.upTo': 6 }),
      'every two weeks, up to six',
    );
    assert.match(await rowText('Governance board'), /Was every 4 weeks, up to 10/);
    await click(frame.getByRole('button', { name: 'Put back Governance board' }));
    await w.expectPage(start, 'put back');
    assert.deepStrictEqual([await every.inputValue(), await upTo.inputValue()], ['4', '10']);
  });

  await c.check(
    'a limit is taken away by pointer and put back, and given to someone with none by keyboard',
    async () => {
      // most ideas reach Security, so no limit is a guess there, in its row
      await click(frame.getByRole('button', { name: 'Take away Security’s limit' }));
      await until(async () => (await rowText('Security')).includes('nothing waits'), 'Security is no longer limited');
      assert.match(
        await rowText('Security'),
        /^Security Guess.* Give Security a limit No card says what they can take on, so nothing waits for them Was 6 a week\. From “security load” Put back$/,
      );
      assert.match(await text(assumes.locator('p').last()), /^No limit: Idea owner$/);
      await w.expectPage(
        run(pilotsRaw(), { 'flow.people.security.handles.cases': null, 'flow.people.security.handles.per': null }),
        'security unlimited',
      );
      await click(frame.getByRole('button', { name: 'Put back Security' }));
      await w.expectPage(start, 'security put back');
      assert.match(await rowText('Security'), /^Security handles/);

      // Idea owner has none: give them one, all by keyboard
      const give = frame.getByRole('button', { name: 'Give Idea owner a limit' });
      await give.focus();
      await give.press('Enter');
      const kind = frame.getByLabel('Idea owner’s limit');
      await until(async () => kind.evaluate(el => el === el.ownerDocument.activeElement), 'the form has the keyboard');
      const cases = frame.getByLabel('Idea owner handles, cases');
      await cases.fill('0');
      await cases.press('Enter');
      assert.match(await text(alert), /^Use a whole number above 0/);
      await w.shot('edit-give-limit-1100');
      await cases.fill('2');
      await frame.getByLabel('Idea owner handles, a day or a week').selectOption('day');
      await cases.press('Enter');
      await until(async () => (await row('Idea owner').count()) === 1, 'Idea owner has a limit');
      assert.match(await rowText('Idea owner'), /^Idea owner .* You set this Take away Was no limit Put back/);
      assert.strictEqual(await noLimit.count(), 0, 'and nobody is left without one');
      await w.expectPage(
        run(pilotsRaw(), { 'flow.people.owner.handles.cases': 2, 'flow.people.owner.handles.per': 'day' }),
        'owner limited',
      );
      await click(frame.getByRole('button', { name: 'Put back Idea owner' }));
      await until(async () => (await row('Idea owner').count()) === 0, 'Idea owner is without a limit again');
      await w.expectPage(start, 'owner put back');
      // and a limit of the other kind, by pointer, cancelled once
      await click(frame.getByRole('button', { name: 'Give Idea owner a limit' }));
      await click(frame.getByRole('button', { name: 'Cancel' }));
      assert.strictEqual(await frame.getByLabel('Idea owner’s limit').count(), 0);
      await click(frame.getByRole('button', { name: 'Give Idea owner a limit' }));
      await frame.getByLabel('Idea owner’s limit').selectOption('meets');
      await frame.getByLabel('Idea owner meets every, weeks').fill('3');
      await click(frame.getByRole('button', { name: 'Set the limit' }));
      assert.match(await text(alert), /^Use a whole number above 0/, 'both numbers are needed');
      await frame.getByLabel('Idea owner takes up to, cases').fill('4');
      await click(frame.getByRole('button', { name: 'Set the limit' }));
      await until(async () => (await rowText('Idea owner')).includes('meets every'), 'Idea owner meets');
      await w.expectPage(
        run(pilotsRaw(), { 'flow.people.owner.meets.everyWeeks': 3, 'flow.people.owner.meets.upTo': 4 }),
        'owner meets',
      );
      await click(frame.getByRole('button', { name: 'Put back Idea owner' }));
      await w.expectPage(start, 'owner put back again');
    },
  );

  await c.check(
    'a step’s time is typed in hours, days or weeks, says it is set and what it was, and is put back',
    async () => {
      const detail = frame.getByLabel('Add the missing detail takes', { exact: true });
      const unit = frame.getByLabel('Add the missing detail takes, in hours, days or weeks');
      assert.deepStrictEqual([await detail.inputValue(), await unit.inputValue()], ['2', 'days']);
      await setBox(detail, '3');
      await youSet('Add the missing detail');
      await w.expectPage(run(pilotsRaw(), { 'flow.steps.detail.takes': 72 }), 'three days');
      await unit.selectOption('weeks');
      await until(async () => (await unit.inputValue()) === 'weeks', 'weeks are taken');
      await w.expectPage(run(pilotsRaw(), { 'flow.steps.detail.takes': 504 }), 'three weeks');
      assert.match(
        await rowText('Add the missing detail'),
        /^Add the missing detail takes .* You set this Was 2 days\. No card says how long it takes Put back$/,
        'a time the person set is no guess',
      );
      await click(frame.getByRole('button', { name: 'Take away Legal’s limit' }));
      await until(async () => (await rowText('Legal')).includes('nothing waits'), 'Legal has no limit');
      const legalAway = { 'flow.people.legal.handles.cases': null, 'flow.people.legal.handles.per': null };
      await w.expectPage(run(pilotsRaw(), { 'flow.steps.detail.takes': 504, ...legalAway }), 'Legal with no limit');
      await w.shot('edit-time-nolimit-1100');
      await w.widthTo(PHONE);
      await click(tab('Simulate'));
      await detail.waitFor();
      assert.strictEqual(await w.sideways(), false);
      assert.deepStrictEqual(await w.outside(), []);
      await row('Add the missing detail').evaluate(el => el.scrollIntoView({ block: 'start' }));
      await w.shot('edit-time-nolimit-375');
      await w.widthTo(WIDE);
      await click(tab('Simulate'));
      await click(frame.getByRole('button', { name: 'Put back Legal' }));
      await click(frame.getByRole('button', { name: 'Put back Add the missing detail' }));
      await w.expectPage(start, 'time and limit put back');
      assert.deepStrictEqual([await detail.inputValue(), await unit.inputValue()], ['2', 'days']);
    },
  );

  await c.check(
    'a share is set, the choice that takes what is left follows, and one past 100% is refused',
    async () => {
      const decline = percent('Decline', 'Triage the idea');
      assert.strictEqual(await decline.inputValue(), '20');
      await setBox(decline, '30%');
      await youSet('Decline, after Triage the idea');
      await w.expectPage(run(pilotsRaw(), { 'flow.moves.triage-decline.share': 0.3 }), 'decline 30');
      assert.strictEqual(
        await rowText('Decline, after Triage the idea'),
        'Decline, after Triage the idea % You set this Was 20%. No card says how often Put back',
        'a share the person set is no guess',
      );
      assert.match(await rowText('Pass on, after Triage the idea'), /What the other choices leave/);
      await setBox(decline, '70');
      assert.match(
        await text(alert),
        /^Not taken: would make the shares of the choices at Triage the idea add up to 105%, more than 100%: lower another choice first\.$/,
      );
      assert.strictEqual(await decline.getAttribute('aria-invalid'), 'true');
      await decline.press('Escape');
      assert.strictEqual(await decline.inputValue(), '30');
      await setBox(decline, '20');
      await notSet('Decline, after Triage the idea');
      await w.expectPage(start, 'decline 20 again');
    },
  );

  await c.check('1100 px: nothing is wider than the page or lies over another, with a value set', async () => {
    await setBox(perWeek, '5');
    await youSet('How many come in');
    assert.strictEqual(await w.sideways(), false);
    assert.deepStrictEqual(await w.outside(), []);
    assert.deepStrictEqual(await w.apartOnPage(), []);
  });

  await c.check('a phone: the boxes and a refusal fit, and Tab goes from one box to the next', async () => {
    await w.widthTo(PHONE);
    await click(tab('Simulate'));
    await perWeek.waitFor();
    // the chart is drawn at the width it is given a frame after the page is narrowed
    await until(
      () =>
        w.waiting
          .locator('svg[role="img"]')
          .evaluate(svg => svg.getBoundingClientRect().width <= (svg.parentElement?.clientWidth ?? 0) + 0.5),
      'the chart is drawn at the width of the page',
    );
    assert.strictEqual(await w.sideways(), false);
    assert.deepStrictEqual(await w.outside(), []);
    await w.shot('edit-volume-375');
    await setBox(frame.getByLabel('Governance board takes up to, cases'), 'many');
    assert.strictEqual(await alert.count(), 1);
    assert.strictEqual(await w.sideways(), false);
    assert.deepStrictEqual(await w.outside(), []);
    await w.shot('edit-refused-375');
    await frame.getByLabel('Governance board takes up to, cases').press('Escape');
    await perWeek.focus();
    await page.keyboard.press('Tab');
    assert.strictEqual(await weeks.evaluate(el => el === el.ownerDocument.activeElement), true);
    await w.widthTo(WIDE);
    await click(tab('Simulate'));
  });

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
