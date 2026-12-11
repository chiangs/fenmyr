// A process prototype's preview lets the person try changes and see at once what each does to the same cases, with no build.
// On the expense flow: Cases and Roles have a Try a change panel (Walk and Spec have none, and say when they are drawn with
// changes). Changing what the move over £1,000 and the move up to £1,001 compare with, both to 5000, sends Conference to Pay
// where it went to Finance and breaks the rule about Finance a second time: its row says so, the scorecard reads Rule breaks
// 1 → 2, and a box names the change that went against the rule, with a way to drop it or change the rule too. Undoing a
// change puts the table back as it was before it, and undoing every change as it was with none. A path turned off stops
// Team lunch at Submit expense, and a change moves a person's row in Roles.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-try-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);

const RULE = 'Over £1,000 is paid only after finance approves.';
const l = await launch();
const { page } = l;
const frame = page.frameLocator('#pr-preview iframe');
const texts = (where: Locator) => where.allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' ').trim()));
const text = async (where: Locator) => (await texts(where))[0] ?? '';
const rows = frame.locator('tbody tr');
const panel = frame.locator('aside[aria-label="Try a change"]');
const tries = panel.locator('ol > li');
const scorecard = frame.locator('section[aria-label="What the changes do"]');
const conflict = frame.locator('section[aria-label="A change goes against a rule"]');
const tab = (name: string) => frame.getByRole('tab', { name, exact: true });
const click = (where: Locator) => where.dispatchEvent('click');
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    await quiet(page, { motion: false });
  }
  assert.fail(what);
};
const conference = () => texts(rows.nth(4).locator('th, td'));

// Change a number: pick the move by what it says, type the new number and try it
const changeNumber = async (move: string, amount: string) => {
  await click(panel.getByRole('button', { name: 'Change a number' }));
  const form = frame.getByRole('form', { name: 'Change a number' });
  await form.getByLabel('What to change').selectOption({ label: move });
  await form.getByLabel('Amount').fill(amount);
  await click(form.getByRole('button', { name: 'Try this' }));
  await form.waitFor({ state: 'detached' });
};
const BIG = 'Manager approves → Finance checks, after Approve, when Amount is over £1,000';
const SMALL = 'Manager approves → Pay, after Approve, when Amount is £1,001 or less';

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
  }, repo);
  const dir = await page.evaluate(
    async ({ repo, name }) => {
      const proto = await window.Fenmyr.protoCreate({ root: repo, name, stack: 'react', kind: 'process' });
      await window.Fenmyr.save({
        id: name,
        name,
        folder: 'pf',
        kind: 'prototype',
        proto: { ...proto, device: 'desktop' },
        cards: [],
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      return proto.dir;
    },
    { repo, name: 'Expense' },
  );
  await page.evaluate(id => window.__fenmyr.openBoard(id), 'Expense');
  await frame.getByRole('heading', { level: 1, name: 'Leave request' }).waitFor({ timeout: 20000 });
  fs.writeFileSync(path.join(repo, dir, 'src/flow.json'), fs.readFileSync('tests/fixtures/flow/expense.flow.json'));
  await page.click('[data-pv="refresh"]');
  await frame.getByRole('heading', { level: 1, name: 'Expense approval' }).waitFor({ timeout: 20000 });

  // with nothing tried: the panel and its six choices, and the views as they were
  const plain = await texts(rows);
  assert.strictEqual(plain.length, 6);
  assert.strictEqual(await scorecard.count(), 0, 'no scorecard with nothing tried');
  assert.deepStrictEqual(await texts(frame.locator('thead th')), [
    'Case',
    'Amount',
    'Reason for rejecting',
    'What people chose',
    'Path',
    'Outcome',
    'Took',
    'Check',
  ]);
  assert.deepStrictEqual(await texts(panel.getByRole('heading')), ['Changes you’re trying']);
  assert.strictEqual(await tries.count(), 0);
  assert.deepStrictEqual(await texts(panel.getByRole('button')), [
    'Change a number',
    'Skip a step',
    'Give a step to someone else',
    'Turn a path off',
    'Tell someone else',
    'Grant an authority',
  ]);
  assert.match(
    await text(panel),
    /Changes here run at once, with no build\. The board stays as it is until you put them on it\.$/,
  );

  // a form that is cancelled adds nothing, and Skip a step asks which choice only for a step that has choices
  await click(panel.getByRole('button', { name: 'Skip a step' }));
  const skip = frame.getByRole('form', { name: 'Skip a step' });
  await skip.getByLabel('Step to skip').selectOption({ label: 'Finance checks · Jo' });
  assert.deepStrictEqual(await texts(skip.getByLabel('Skip it as').locator('option')), ['Approve', 'Reject']);
  await skip.getByLabel('Step to skip').selectOption({ label: 'Pay · Jo' });
  assert.strictEqual(await skip.getByLabel('Skip it as').count(), 0, 'Pay has no choice to make');
  await click(skip.getByRole('button', { name: 'Cancel' }));
  await skip.waitFor({ state: 'detached' });
  assert.strictEqual(await tries.count(), 0, 'Cancel adds nothing');

  // two changes to numbers: Conference is paid with no Finance check, which the rule forbids
  await changeNumber(BIG, '5000');
  await until(async () => (await tries.count()) === 1, 'the first change is listed');
  assert.deepStrictEqual(await texts(tries), ['Finance checks over £5,000 Undo Was over £1,000']);
  assert.strictEqual(
    await text(scorecard),
    'Typical case takes 3 days 6 min → 3 days 6 min Handovers per case 1.8 → 1.7 Longest Sam hears nothing 6 days → 6 days Rule breaks 1 → 1 Cases that stop short 0 → 1',
    'with only the move over £1,000 changed, Conference has nowhere to go and the scorecard says so',
  );
  assert.strictEqual(await conflict.count(), 0, 'and nothing goes against a rule');
  assert.match((await conference()).join(' | '), /Stops at Manager approves: no way on/);
  const onlyBig = await texts(rows);
  assert.notDeepStrictEqual(onlyBig, plain, 'the table moved');

  await changeNumber(SMALL, '5000');
  await until(async () => (await tries.count()) === 2, 'the second change is listed');
  assert.deepStrictEqual(await conference(), [
    'Conference, no receipt',
    '£1,250',
    'No receipt',
    'Priya: Approve Jo: Reject',
    'Submit expense → Manager approves → Pay (was via Finance checks)',
    'Paid (was Rejected)',
    '2 days 1 h 6 min 3 days 6 min',
    `Now breaks “${RULE}”`,
  ]);
  assert.match(await text(scorecard), /Rule breaks 1 → 2/);
  assert.doesNotMatch(await text(scorecard), /Cases that stop short/, 'no case stops any more');
  assert.deepStrictEqual(await texts(conflict), [
    `“Pay £5,000 or less” goes against a rule on the board: “${RULE}” Drop this change Change the rule too`,
  ]);
  assert.strictEqual(await text(rows.nth(3).locator('td').last()), `Still breaks “${RULE}”`, 'Taxi broke it before');
  assert.strictEqual(await text(rows.nth(0).locator('td').last()), 'Holds, as before');
  assert.strictEqual(await text(frame.locator('thead th').nth(4)), 'Path, with the changes');

  // Undo takes a change away: the table is as it was before it, and with every change gone as it was with none
  await click(tries.nth(1).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await tries.count()) === 1, 'the second change is undone');
  assert.deepStrictEqual(await texts(rows), onlyBig, 'back as it was before that change');
  assert.strictEqual(await conflict.count(), 0);
  await click(tries.nth(0).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await tries.count()) === 0, 'the first change is undone');
  assert.deepStrictEqual(await texts(rows), plain, 'as it was with none');
  assert.strictEqual(await scorecard.count(), 0);

  // Drop this change removes the one that brought the rule, and Change the rule too keeps it and says so
  await changeNumber(BIG, '5000');
  await changeNumber(SMALL, '5000');
  await conflict.waitFor();
  await click(conflict.getByRole('button', { name: 'Drop this change' }));
  await until(async () => (await tries.count()) === 1, 'Drop this change removes it');
  assert.deepStrictEqual(await texts(tries), ['Finance checks over £5,000 Undo Was over £1,000'], 'the other stays');
  await changeNumber(SMALL, '5000');
  await conflict.waitFor();
  await click(conflict.getByRole('button', { name: 'Change the rule too' }));
  await until(async () => (await conflict.count()) === 0, 'the box goes once the rule is to change too');
  assert.match((await texts(tries))[1] ?? '', /and change the rule$/);
  assert.match(await text(scorecard), /Rule breaks 1 → 2/, 'the rule still counts as broken on the board as it is');

  // Walk and Spec have no panel, and say they are drawn with the changes
  await tab('Walk').dispatchEvent('click');
  await frame.getByText('Showing the process with the 2 changes you’re trying.').waitFor();
  assert.strictEqual(await panel.count(), 0);
  await tab('Cases').dispatchEvent('click');
  await until(async () => (await tries.count()) === 2, 'the changes are kept as the person moves between the views');
  for (const n of [1, 0]) await click(tries.nth(n).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await tries.count()) === 0, 'both are undone');

  // a path turned off stops a case where it stood
  await click(panel.getByRole('button', { name: 'Turn a path off' }));
  const off = frame.getByRole('form', { name: 'Turn a path off' });
  await off.getByLabel('Path to turn off').selectOption({ label: 'Submit expense → Pay, when Amount is under £100' });
  await click(off.getByRole('button', { name: 'Try this' }));
  await until(async () => (await tries.count()) === 1, 'the path is turned off');
  assert.deepStrictEqual(await texts(tries), [
    'No path from Submit expense to Pay Undo Was taken when Amount is under £100',
  ]);
  assert.strictEqual(await text(rows.nth(0).locator('td').last()), 'Stops at Submit expense: no way on');
  assert.match(await text(scorecard), /Cases that stop short 0 → 1/);
  assert.strictEqual(await conflict.count(), 0, 'a case that stops goes against no rule');
  await click(tries.nth(0).getByRole('button', { name: /^Undo/ }));

  // a change that can't be made is listed with why, and Undo takes it away
  await click(panel.getByRole('button', { name: 'Tell someone else' }));
  const tell = frame.getByRole('form', { name: 'Tell someone else' });
  await tell.getByLabel('Message').selectOption({ label: 'New expense to approve · to Priya' });
  await tell.getByLabel('Also tell').selectOption({ label: 'Priya · Manager' });
  await click(tell.getByRole('button', { name: 'Try this' }));
  await until(async () => (await tries.count()) === 1, 'the change is listed');
  assert.deepStrictEqual(await texts(tries), [
    'Also tell Priya: New expense to approve Undo Left out: it already goes to Priya',
  ]);
  assert.strictEqual(await scorecard.count(), 0, 'and nothing is compared, as nothing changed');
  await click(tries.nth(0).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await tries.count()) === 0, 'it is undone');

  // Roles: a person's row has what it said before struck beside what it says now
  await tab('Roles').dispatchEvent('click');
  await frame.getByRole('heading', { level: 2, name: 'Who does what' }).waitFor();
  assert.ok(await panel.isVisible(), 'the panel is beside Roles too');
  await click(panel.getByRole('button', { name: 'Give a step to someone else' }));
  const give = frame.getByRole('form', { name: 'Give a step to someone else' });
  await give.getByLabel('Step').selectOption({ label: 'Pay · Jo' });
  await give.getByLabel('Give it to').selectOption({ label: 'Priya · Manager' });
  await click(give.getByRole('button', { name: 'Try this' }));
  await until(async () => (await tries.count()) === 1, 'Pay is given to Priya');
  assert.deepStrictEqual(await texts(tries), ['Pay done by Priya Undo Was done by Jo']);
  const priya = frame.locator('tbody tr').nth(1);
  assert.deepStrictEqual(await texts(priya.locator('th, td')), [
    'Priya · Manager',
    'Manager approves Manager approves, Pay',
    'Reject or Approve',
    'Approve expenses',
    'None',
    '1 day 8 h 3 days',
    '1',
  ]);
  assert.deepStrictEqual(
    await texts(frame.locator('tbody tr').nth(0).locator('s')),
    [],
    'Sam’s row has nothing struck: nothing about him changed',
  );
  await click(tries.nth(0).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await frame.locator('tbody s').count()) === 0, 'undone, nothing is struck');
  await quiet(page, { motion: false });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PROCESS TRY OK');
