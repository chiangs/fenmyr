// A process prototype's Simulate tab keeps what a person set with Keep these values, and the others at a step move with a
// share: on the AI pilot ideas flow at 1100 px, what was set is kept and says so, it is there after the preview is built again,
// and a later build that changes the same number on its card is run by the person's number until they put it back; a step
// where every choice has a share moves the others in proportion and is put back with them; and a flow with no volume has a box
// for the first number, which starts the simulation, at 1100 px and at a phone's 375. The office day and how far a step's
// time varies are typed as two ends, move the figures, are kept and are there when the board is opened again, at 1100 px
// and at a phone's 375. (tests/processSimulateEdit.ts has each kind of number set, refused and put back.) Screenshots go in
// the folder SIM_SHOTS names.
import assert from 'node:assert';
import fs from 'node:fs';
import { DEFAULT_SIGMA, evenly, rangeAt } from '../src/kit/process/engine/timeRange.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { pilotCards } from './support/simCards.ts';
import { flowText, panelOf, run, together } from './support/simPanel.ts';
import { pilotsRaw } from './support/simPilots.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, text, texts, tab, click, until, assumes, headline, prose, setBox, tweaksOf } = w;
const c = checks();
const { rowText, perWeek, alert, keep, percent, kept, youSet, notSet } = panelOf(w);
const { spread, hours, quickest, slowest, dayFrom, dayTo } = panelOf(w);
const SENT = 'Send back for detail';
const OFFICE = 'Idea owner, Triage team, Assessment team, Security, Legal and Governance board';
const TRIAGE = 'Triage the idea';

try {
  await w.start();
  const board = await w.open(pilotsRaw(), 'AI pilot ideas', pilotCards());
  await w.widthTo(WIDE);
  await w.watch();
  await click(tab('Simulate'));
  await w.expectPage(run(pilotsRaw(), {}), 'pilots');

  await c.check(
    'Keep these values keeps what was set, says so, and it is there after the preview is built again',
    async () => {
      assert.match(await text(assumes), /What you set is kept with Keep these values\./);
      assert.strictEqual(await keep.count(), 0, 'nothing is set, so nothing to keep');
      await setBox(perWeek, '4');
      await setBox(frame.getByLabel('Legal handles, cases'), '5');
      await frame.getByLabel('Legal handles, a day or a week').selectOption('day');
      await setBox(percent('Decline', 'Assess the pilot'), '25');
      await until(async () => (await keep.count()) === 1, 'there is something to keep');
      await keep.click();
      await until(async () => 'flow.volume.perWeek' in tweaksOf(board.tweaks), 'Keep these values writes it');
      assert.deepStrictEqual(
        Object.fromEntries(Object.entries(kept(board.tweaks)).filter(([k]) => k.startsWith('flow.'))),
        {
          'flow.volume.perWeek': 4,
          'flow.people.legal.handles.cases': 5,
          'flow.people.legal.handles.per': 'day',
          'flow.moves.assess-decline.share': 0.25,
        },
      );
      await until(async () => (await keep.count()) === 0, 'with nothing left to keep');
      await w.rebuild('AI pilot ideas');
      await click(tab('Simulate'));
      const wanted = run(pilotsRaw(), {
        'flow.volume.perWeek': 4,
        'flow.people.legal.handles.cases': 5,
        'flow.people.legal.handles.per': 'day',
        'flow.moves.assess-decline.share': 0.25,
      });
      await w.expectPage(wanted, 'kept');
      assert.strictEqual(await perWeek.inputValue(), '4');
      assert.deepStrictEqual(
        [
          await frame.getByLabel('Legal handles, cases').inputValue(),
          await frame.getByLabel('Legal handles, a day or a week').inputValue(),
        ],
        ['5', 'day'],
      );
      assert.match(await rowText('How many come in'), /You set this Was 6 ideas a week for 26 weeks\./);
      assert.match(await rowText('Decline, after Assess the pilot'), /You set this Was 15%/);
    },
  );

  await c.check(
    'a later build that changes the same number on its card is run by the number the person kept',
    async () => {
      const flow = pilotsRaw();
      const volume = flow.volume;
      assert.ok(volume && typeof volume === 'object');
      Object.assign(volume, { perWeek: 9 });
      fs.writeFileSync(board.flowFile, flowText(flow));
      await w.rebuild('AI pilot ideas');
      await click(tab('Simulate'));
      await w.expectPage(
        run(flow, {
          'flow.volume.perWeek': 4,
          'flow.people.legal.handles.cases': 5,
          'flow.people.legal.handles.per': 'day',
          'flow.moves.assess-decline.share': 0.25,
        }),
        'the kept four wins over the card’s nine',
      );
      assert.strictEqual(await perWeek.inputValue(), '4');
      assert.match(await rowText('How many come in'), /You set this Was 9 ideas a week for 26 weeks\./);
      // a card that now says what the person said leaves nothing of theirs on that number
      Object.assign(volume, { perWeek: 4 });
      fs.writeFileSync(board.flowFile, flowText(flow));
      await w.rebuild('AI pilot ideas');
      await click(tab('Simulate'));
      await until(async () => !(await rowText('How many come in')).includes('You set this'), 'four is the card’s own');
      // put back to the card's number, which is what a person who typed another would have
      await setBox(perWeek, '7');
      await youSet('How many come in');
      await click(frame.getByRole('button', { name: 'Put back How many come in' }));
      await notSet('How many come in');
      assert.strictEqual(await perWeek.inputValue(), '4');
    },
  );

  await c.check(
    'a share at a step where every choice has one moves the others in proportion, and is put back with them',
    async () => {
      const flow = together();
      await w.open(flow, 'AI pilot ideas', pilotCards(flow));
      await w.widthTo(WIDE);
      await w.watch();
      await click(tab('Simulate'));
      await w.expectPage(run(flow, {}), 'every choice has a share');
      const choices = [SENT, 'Decline', 'Pass on'];
      const values = () => Promise.all(choices.map(choice => percent(choice, 'Triage the idea').inputValue()));
      assert.deepStrictEqual(await values(), ['35', '20', '45']);
      await setBox(percent('Decline', 'Triage the idea'), '30');
      await youSet('Decline, after Triage the idea');
      await w.expectPage(run(flow, { 'flow.moves.triage-decline.share': 0.3 }), 'decline 30');
      assert.deepStrictEqual(await values(), ['30.6', '30', '39.4']);
      assert.match(await rowText(SENT), /Moves with Decline so these add up to 100%/);
      assert.match(await rowText('Pass on, after Triage the idea'), /Moves with Decline so these add up to 100%/);
      assert.ok(!(await rowText(SENT)).includes('You set this'), 'the ones that moved are not the person’s');
      // the others can be set as well, and what they follow is the rest
      await setBox(percent('Pass on', 'Triage the idea'), '50');
      await youSet('Pass on, after Triage the idea');
      assert.deepStrictEqual(await values(), ['20', '30', '50']);
      await w.shot('edit-shares-1100');
      // one box put back puts back the whole step
      await click(frame.getByRole('button', { name: 'Put back Decline, after Triage the idea' }));
      await until(async () => (await values()).join() === '35,20,45', 'the step is as the flow said');
      await w.expectPage(run(flow, {}), 'put back');
      await notSet('Decline, after Triage the idea');
      await notSet('Pass on, after Triage the idea');
      await until(async () => (await keep.count()) === 0, 'nothing is set, so nothing to keep');
    },
  );

  await c.check(
    'the office day and how far a step varies are typed as two ends, move the figures, and are kept for a reopen',
    async () => {
      const mine = await w.open(pilotsRaw(), 'AI pilot ideas', pilotCards());
      await w.widthTo(WIDE);
      await w.watch();
      await click(tab('Simulate'));
      await w.expectPage(run(pilotsRaw(), {}), 'as written');
      const day = () => Promise.all([dayFrom(OFFICE).inputValue(), dayTo(OFFICE).inputValue()]);
      const range = () => Promise.all([quickest(TRIAGE).inputValue(), slowest(TRIAGE).inputValue()]);
      assert.deepStrictEqual(await day(), ['09:00', '17:00']);
      assert.deepStrictEqual(await range(), ['1.1', '3.7']);
      assert.match(await text(hours(OFFICE)), /^Idea owner.* Guess .*No card says when they work, so an office day$/);
      const before = await texts(w.cards);
      await setBox(dayFrom(OFFICE), '8');
      await setBox(dayTo(OFFICE), '18:30', 'Tab');
      const office = { 'flow.office.from': 8, 'flow.office.to': 18.5 };
      await w.expectPage(run(pilotsRaw(), office), 'an office day of 08:00 to 18:30');
      assert.notDeepStrictEqual(await texts(w.cards), before, 'the figures move');
      assert.deepStrictEqual(await day(), ['08:00', '18:30']);
      assert.match(
        await text(hours(OFFICE)),
        /^Idea owner.* You set this Was 09:00 to 17:00\. No card says when they work, so an office day Put back$/,
      );
      assert.ok(!(await text(hours(OFFICE))).includes('Guess'), 'the person’s day is no guess');
      // the slowest of 8 in 10 visits to Triage, the quickest staying as it was to the hour
      await setBox(slowest(TRIAGE), '6');
      const from = Math.round(rangeAt(2, evenly(DEFAULT_SIGMA)).from * 1e6) / 1e6;
      const both = { ...office, 'flow.steps.triage.takesRange.from': from, 'flow.steps.triage.takesRange.to': 6 };
      await w.expectPage(run(pilotsRaw(), both), 'triage varies more');
      assert.deepStrictEqual(await range(), ['1.1', '6']);
      assert.match(await text(spread(TRIAGE)), /You set this Was 1\.1 to 3\.7 hours\. No card says how much it varies/);
      // a quickest above the time it usually takes is refused, and says why
      await setBox(quickest(TRIAGE), '2.5');
      assert.strictEqual(
        await text(alert),
        'Not taken: 8 in 10 visits would take 2.5 to 6 hours, which leaves out the 2 hours it usually takes: change that first.',
      );
      await quickest(TRIAGE).press('Escape');
      await w.shot('edit-spans-1100');
      // the column runs past the window's foot at 1100 px, so for looking at the office day's row the rows above it are
      // folded away for a moment
      const fold = (away: boolean) =>
        assumes.locator('ul[aria-label="Numbers"] > li').evaluateAll((rows, away) => {
          const office = rows.findIndex(r => r.querySelector('input[aria-label$=" work from"]'));
          for (const [i, r] of rows.entries()) if (i < office - 1 && r instanceof HTMLElement) r.hidden = away;
        }, away);
      await fold(true);
      await w.shot('edit-office-1100');
      await fold(false);
      await until(async () => (await keep.count()) === 1, 'there is something to keep');
      await keep.click();
      await until(async () => 'flow.office.from' in kept(mine.tweaks), 'Keep these values writes it');
      assert.deepStrictEqual(
        Object.fromEntries(Object.entries(kept(mine.tweaks)).filter(([k]) => k.startsWith('flow.'))),
        both,
      );
      await w.reopen(board.board, 'AI pilot ideas');
      await w.reopen(mine.board, 'AI pilot ideas');
      await click(tab('Simulate'));
      await w.expectPage(run(pilotsRaw(), both), 'kept across a reopen');
      assert.deepStrictEqual([...(await day()), ...(await range())], ['08:00', '18:30', '1.1', '6']);
      assert.match(await text(spread(TRIAGE)), /You set this/);
      assert.match(await text(hours(OFFICE)), /You set this/);
      await w.widthTo(PHONE);
      await click(tab('Simulate'));
      await dayFrom(OFFICE).waitFor();
      assert.strictEqual(await w.sideways(), false);
      assert.deepStrictEqual(await w.outside(), []);
      await w.shot('edit-spans-375');
      await w.widthTo(WIDE);
      await click(tab('Simulate'));
    },
  );

  await c.check('no volume: the empty state has a box, and the first number starts the simulation', async () => {
    await w.open(raw('expense'), 'Expense approval');
    await w.widthTo(WIDE);
    await w.watch();
    await click(tab('Simulate'));
    await headline.filter({ hasText: 'Simulate needs to know how many come in' }).waitFor();
    assert.strictEqual(await text(headline), 'Simulate needs to know how many come in');
    assert.strictEqual((await texts(prose)).length, 1, 'the empty state has only its line');
    assert.strictEqual(await w.cards.count(), 0);
    const first = frame.getByLabel(/^How many .* a week$/);
    assert.strictEqual(await first.count(), 1);
    assert.strictEqual(await first.inputValue(), '');
    await w.shot('edit-no-volume-1100');
    await setBox(first, 'several');
    assert.strictEqual(await alert.count(), 1);
    await first.press('Escape');
    await w.widthTo(PHONE);
    await click(tab('Simulate'));
    await first.waitFor();
    assert.strictEqual(await w.sideways(), false);
    assert.deepStrictEqual(await w.outside(), []);
    await w.shot('edit-no-volume-375');
    await w.widthTo(WIDE);
    await click(tab('Simulate'));
    await first.focus();
    await first.fill('5');
    await first.press('Enter');
    await until(async () => (await w.cards.count()) > 0, 'the simulation starts');
    const wanted = need(doneAll(withTweaks(readFlow(raw('expense')), { 'flow.volume.perWeek': 5 }).flow));
    await w.expectPage(wanted, 'five a week from none');
    assert.match(await rowText('How many come in'), /^How many come in \S+ a week for weeks You set this$/);
    assert.strictEqual(await alert.count(), 0);
  });

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
