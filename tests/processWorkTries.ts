// A step's work, its waiting and a role's people changed from a process prototype's preview, on the repairs flow at 6 a week,
// where the Fixer is busier than 85%. Simulate's Add a person beside the Fixer tries the Fixer with one person more. Try a
// change offers Do the work faster and Wait less, each on the steps that have that part, says what it does and adds it to the
// list. What this assumes has a box for a step's work and one for a role's people, which set the number the runs are made from,
// as the engine gives it for the same controls, and put back what the flow said. On the contracts flow, where Legal works 8
// hours of a day, Do the work faster tells Legal review's 16 hours of work as 2 days, starts its form on 1 day and says the
// try in those days. Screenshots go in the folder SIM_SHOTS names.
import assert from 'node:assert';
import { tryText } from '../src/kit/process/engine/tries.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { partSteps } from '../src/kit/process/views/tryOptions.ts';
import { checks } from './support/checks.ts';
import { runWithGuess } from './support/prototype.ts';
import { readFlow } from './support/readFlow.ts';
import { contracts, contractsRaw, work } from './support/simContracts.ts';
import { panelOf, run } from './support/simPanel.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, texts, tab, click, headline, setBox } = w;
const c = checks();
const { rowText, youSet, notSet } = panelOf(w);
// the row a box is in, as Visit and fix has one for its time and one for its work
const rowOf = (box: ReturnType<typeof frame.getByLabel>) =>
  w.assumes.locator('ul[aria-label="Numbers"] > li').filter({ has: box });
const setIn = (box: ReturnType<typeof frame.getByLabel>, yes: boolean) =>
  w.until(async () => (await texts(rowOf(box))).join('').includes('You set this') === yes, `set is ${yes}`);

const repairsRaw = () => {
  const r = raw('repairs');
  return { ...r, volume: { ...r.volume, perWeek: 6 } };
};
const repairs = readFlow(repairsRaw());
const given = need(doneAll(repairs));
const panel = frame.locator('aside[aria-label="Try a change"]');
const tries = panel.locator('ol > li');
const said = async () => (await texts(tries)).map(t => t.replace(/ Undo$/, '').replace(/Undo /, ''));
const undoAll = async () => {
  while ((await tries.count()) > 0) {
    const n = await tries.count();
    await click(tries.first().getByRole('button', { name: /^Undo/ }));
    await w.until(async () => (await tries.count()) < n, 'a try is undone');
  }
};
const openForm = async (name: string) => {
  const opener = frame.getByRole('button', { name: 'Try a change', exact: true });
  if (await opener.isVisible()) await click(opener);
  await click(panel.getByRole('button', { name, exact: true }));
  const form = frame.getByRole('form', { name });
  await form.waitFor();
  return form;
};

try {
  await w.start();
  await w.open(repairsRaw(), 'Home repairs');
  await w.widthTo(WIDE);
  await click(tab('Simulate'));
  await runWithGuess(frame);
  await headline.filter({ hasText: sayOf(given).headline }).waitFor({ timeout: 30000 });

  await c.check('Add a person beside the Fixer tries the Fixer with 2 people', async () => {
    const add = frame.getByRole('button', { name: 'Add a person: Fixer' });
    await add.waitFor();
    await click(add);
    await tries.first().waitFor();
    const t = tryText({ kind: 'limit', person: 'fixer', limit: { kind: 'people', count: 2 } }, repairs);
    const [first = ''] = await said();
    assert.ok(first.startsWith(`${t.what} ${t.was}`), first);
    await w.shot('repairs-add-person-1100');
    await undoAll();
  });

  await c.check('Do the work faster and Wait less offer the steps with that part, and add the try', async () => {
    const work = await openForm('Do the work faster');
    const step = work.getByLabel('Step', { exact: true });
    assert.deepStrictEqual(
      await texts(step.locator('option')),
      partSteps(repairs, 'work').map(p => p.label),
    );
    await step.selectOption('visit');
    await work.getByLabel('Work in, days').fill('0');
    await work.getByLabel('Work in, hours').fill('3');
    await work.getByText('Visit and fix is 3 h of work.').waitFor();
    await click(work.getByRole('button', { name: 'Try this' }));
    await work.waitFor({ state: 'detached' });
    const wait = await openForm('Wait less');
    assert.deepStrictEqual(
      await texts(wait.getByLabel('Step', { exact: true }).locator('option')),
      partSteps(repairs, 'wait').map(p => p.label),
    );
    await wait.getByLabel('Wait after the work, hours').fill('1');
    await wait.getByText('Triage the repair waits 1 h after its work.').waitFor();
    await w.shot('repairs-wait-less-1100');
    await click(wait.getByRole('button', { name: 'Try this' }));
    await wait.waitFor({ state: 'detached' });
    const list = await said();
    assert.match(list[0] ?? '', /^Visit and fix is 3 h of work Was 6 h/);
    assert.match(list[1] ?? '', /^Triage the repair waits 1 h after its work Was 2 h 43 min/);
    await undoAll();
  });

  await c.check(
    'What this assumes sets a step’s work and a role’s people, as the engine gives it, and puts them back',
    async () => {
      await headline.filter({ hasText: sayOf(given).headline }).waitFor({ timeout: 30000 });
      const visit = frame.getByLabel('Visit and fix, work', { exact: true });
      assert.strictEqual(await visit.inputValue(), '', 'all of the step is no figure to type back');
      assert.match((await texts(rowOf(visit)))[0] ?? '', /all of it, or .* of work/);
      // a day typed is the Fixer's working day of 8 hours, though the visit takes 6 on the clock
      const unit = frame.getByLabel('Visit and fix, work, in hours, days or weeks');
      await unit.selectOption('days');
      await w.until(async () => (await unit.inputValue()) === 'days', 'days are taken');
      await setBox(visit, '0.5');
      await w.expectPage(run(repairsRaw(), { 'flow.steps.visit.work': 4 }), 'half a day is 4 hours of work');
      assert.strictEqual(await visit.inputValue(), '0.5');
      assert.strictEqual(await unit.inputValue(), 'days', 'and it is shown as it was typed');
      assert.match((await texts(rowOf(visit)))[0] ?? '', /You set this/);
      await click(frame.getByRole('button', { name: 'Put back the work of Visit and fix' }));
      await setIn(visit, false);
      await unit.selectOption('hours');
      await w.until(async () => (await unit.inputValue()) === 'hours', 'hours are taken');
      await setBox(visit, '2');
      await setIn(visit, true);
      assert.match(
        (await texts(rowOf(visit)))[0] ?? '',
        /You set this Was all of it\. No card says how much of it is work, so someone is busy for all of its 6 hours/,
      );
      await w.expectPage(run(repairsRaw(), { 'flow.steps.visit.work': 2 }), 'the visit is 2 h of work');
      const fixer = frame.getByLabel('Fixer, how many people', { exact: true });
      assert.strictEqual(await fixer.inputValue(), '1');
      await setBox(fixer, '2');
      await youSet('Fixer');
      await w.expectPage(
        run(repairsRaw(), { 'flow.steps.visit.work': 2, 'flow.people.fixer.people.count': 2 }),
        'and the Fixer is 2 people',
      );
      assert.match(await rowText('Fixer'), /You set this Take away Was 1 person\. .*Put back/);
      await w.shot('repairs-boxes-1100');
      await w.widthTo(PHONE);
      assert.deepStrictEqual(await w.outside(), [], 'nothing sticks out at 375 px');
      await w.shot('repairs-boxes-375');
      await w.widthTo(WIDE);
      await click(frame.getByRole('button', { name: 'Put back the work of Visit and fix' }));
      await click(frame.getByRole('button', { name: 'Put back Fixer' }));
      await notSet('Fixer');
      await setIn(visit, false);
      await w.expectPage(given, 'put back');
      await setBox(visit, '7', 'Tab');
      await frame.getByRole('alert').filter({ hasText: 'work is part of its time' }).waitFor();
    },
  );

  await c.check(
    'Do the work faster counts a work in its role’s working days, and the wait in the clock’s',
    async () => {
      const legal = contractsRaw(2, work(16));
      await w.open(legal, 'Contracts');
      await w.widthTo(WIDE);
      await click(tab('Simulate'));
      await headline.filter({ hasText: sayOf(contracts(2, work(16))).headline }).waitFor({ timeout: 30000 });
      const form = await openForm('Do the work faster');
      const step = form.getByLabel('Step', { exact: true });
      assert.deepStrictEqual(await texts(step.locator('option')), ['Legal review, now 2 days of work']);
      // half of the 16 hours Legal works in the review is one of its days
      assert.strictEqual(await form.getByLabel('Work in, days').inputValue(), '1');
      assert.strictEqual(await form.getByLabel('Work in, hours').inputValue(), '0');
      await form.getByText('Legal review is 1 day of work.').waitFor();
      await w.shot('contracts-work-days-1100');
      // 12 hours are a day of Legal's 8 and 4 more, not half a day of the clock's 24
      await form.getByLabel('Work in, days').fill('0');
      await form.getByLabel('Work in, hours').fill('12');
      await form.getByText('Legal review is 1 day 4 h of work.').waitFor();
      await form.getByLabel('Work in, days').fill('1');
      await form.getByLabel('Work in, hours').fill('0');
      await form.getByText('Legal review is 1 day of work.').waitFor();
      await click(form.getByRole('button', { name: 'Try this' }));
      await form.waitFor({ state: 'detached' });
      assert.match((await said())[0] ?? '', /^Legal review is 1 day of work Was 2 days/);
      await undoAll();
      const wait = await openForm('Wait less');
      assert.deepStrictEqual(await texts(wait.getByLabel('Step', { exact: true }).locator('option')), [
        'Legal review, now waits 24 min',
      ]);
      // half of the 24 minutes is not a day of the clock, so it starts in hours
      assert.strictEqual(await wait.getByLabel('Wait after the work, days').inputValue(), '');
      assert.strictEqual(await wait.getByLabel('Wait after the work, hours').inputValue(), '0.2');
      // and a day typed is 24 hours of the clock, not the 8 Legal works
      await wait.getByLabel('Wait after the work, days').fill('1');
      await wait.getByLabel('Wait after the work, hours').fill('0');
      await wait.getByText('Legal review waits 1 day after its work.').waitFor();
      await click(wait.getByRole('button', { name: 'Cancel' }));
    },
  );
} finally {
  await w.close();
}
c.done();
console.log('PROCESS WORK TRIES OK');
