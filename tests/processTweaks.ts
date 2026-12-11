// A process prototype's controls move its flow without a build, and the person's own cases are kept. On the expense flow,
// with a control named flow.moves.w-small.value in src/tweaks.json (the largest amount a manager approves alone, 1001 as
// flow.json has it): the Cases view shows Taxi and hotel, at £1,001, breaking the rule; moving the control to 1000 from
// Fenmyr's controls sends it through Finance checks and nothing breaks, and Reset puts it back. A control that names
// nothing is listed under the views. Add a case at £5,000 with Approve: a new row, and Keep these values writes it to
// src/tweaks.json, where Reset and a rebuilt preview find it. A case's name is never left empty, and a case is removed.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-tweaks-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);

const l = await launch();
const { page } = l;
const frame = page.frameLocator('#pr-preview iframe');
const texts = (where: Locator) => where.allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' ').trim()));
const rows = frame.locator('tbody tr');
const summary = frame.locator('p', { hasText: ' case' }).first();
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    await quiet(page, { motion: false });
  }
  assert.fail(what);
};
const checkOf = (n: number) => texts(rows.nth(n).locator('td').last()).then(t => t[0]);
const KEY = 'flow.moves.w-small.value';
const control = page.locator(`.pv-knobs input[data-k="${KEY}"]`);
const move = (value: number) =>
  control.evaluate((i, v) => {
    if (!(i instanceof HTMLInputElement)) return;
    i.value = String(v);
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);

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

  // the kit starts a prototype with a control for the person's cases, which is set inside the frame and never drawn
  const tweaksFile = path.join(repo, dir, 'src/tweaks.json');
  const started = JSON.parse(fs.readFileSync(tweaksFile, 'utf8'));
  assert.deepStrictEqual(started, { cases: { kind: 'custom', label: 'Cases', value: null } }, 'it starts with Cases');
  assert.ok(await page.locator('.pv-knobs').isHidden(), 'and nothing is drawn above the preview for it');

  // the builder's work: the expense flow, and controls naming its numbers, one of which names nothing
  fs.writeFileSync(path.join(repo, dir, 'src/flow.json'), fs.readFileSync('tests/fixtures/flow/expense.flow.json'));
  fs.writeFileSync(
    tweaksFile,
    JSON.stringify({
      ...started,
      [KEY]: {
        kind: 'number',
        label: 'Manager approves alone up to',
        min: 0,
        max: 5000,
        step: 1,
        unit: '',
        value: 1001,
      },
      'flow.reminders.nope.after': {
        kind: 'number',
        label: 'Reminder after',
        min: 1,
        max: 100,
        step: 1,
        unit: ' h',
        value: 48,
      },
    }),
  );
  await page.click('[data-pv="refresh"]');
  await frame.getByRole('heading', { level: 1, name: 'Expense approval' }).waitFor({ timeout: 20000 });
  assert.strictEqual(
    await summary.textContent(),
    '6 cases · 1 breaks a rule · 1 waited past a reminder',
    'at £1,001 Taxi and hotel breaks the rule',
  );
  assert.strictEqual(await checkOf(3), 'Breaks a rule');
  const ignored = frame.getByLabel('Controls that changed nothing');
  assert.deepStrictEqual(
    await texts(ignored),
    ['1 control changes nothing in this flow: flow.reminders.nope.after: names no reminder nope'],
    'the control that names nothing is listed, quietly',
  );

  // a control moved in Fenmyr reaches the views at once
  await control.waitFor();
  await move(1000);
  await until(async () => (await checkOf(3)) === 'Holds', 'at 1000 Taxi and hotel no longer breaks the rule');
  assert.strictEqual(await summary.textContent(), '6 cases · 1 waited past a reminder');
  assert.strictEqual(
    (await texts(rows.nth(3).locator('td')))[3],
    'Submit expense → Manager approves → Finance checks',
    'it goes to Finance checks',
  );
  assert.strictEqual(
    JSON.parse(fs.readFileSync(tweaksFile, 'utf8'))[KEY].value,
    1001,
    'and nothing is saved until Keep these values',
  );
  await page.click('.kb-reset');
  await until(async () => (await checkOf(3)) === 'Breaks a rule', 'Reset puts it back');

  // add a case: a row for it, and its name is ready to type over
  await frame.getByRole('button', { name: 'Add a case' }).dispatchEvent('click');
  const editor = frame.locator('section[aria-label="Change New case"]');
  await editor.waitFor();
  assert.strictEqual(await rows.count(), 7, 'a row for the new case');
  assert.strictEqual(
    await frame.getByLabel('Name', { exact: true }).evaluate(i => i === document.activeElement),
    true,
    'its name is where the cursor is',
  );
  await frame.getByLabel('Name', { exact: true }).fill('Big purchase');
  await frame.getByLabel('Amount').fill('5000');
  await frame.getByLabel('Manager approves', { exact: true }).selectOption('Approve');
  const added = await texts(rows.nth(6).locator('th, td'));
  assert.deepStrictEqual(
    added.slice(0, 5),
    ['Big purchase', '£5,000', '', 'Priya: Approve', 'Submit expense → Manager approves → Finance checks'],
    'the table reruns as it is typed: the name, the amount as money, the choice and where it went',
  );
  assert.strictEqual(await summary.textContent(), '7 cases · 1 breaks a rule · 1 waited past a reminder');

  // a name is never empty: clearing it to type another leaves the row as it was, and leaving the field puts the name back
  await frame.getByLabel('Name', { exact: true }).fill('');
  assert.strictEqual((await texts(rows.nth(6).locator('th')))[0], 'Big purchase', 'the case keeps its name');
  await frame.getByLabel('Name', { exact: true }).blur();
  assert.strictEqual(await frame.getByLabel('Name', { exact: true }).inputValue(), 'Big purchase');
  // a value taken out, and a choice, change the case the same way
  await frame.getByLabel('Amount').fill('');
  assert.strictEqual((await texts(rows.nth(6).locator('td')))[0], '', 'no amount shows nothing');
  await frame.getByLabel('Amount').fill('5000');

  // the case is the person's to keep: Keep these values writes it, along with the control
  await page.click('.kb-keep');
  await until(
    async () => Array.isArray(JSON.parse(fs.readFileSync(tweaksFile, 'utf8')).cases.value),
    'Keep these values writes the cases',
  );
  const kept = JSON.parse(fs.readFileSync(tweaksFile, 'utf8'));
  assert.deepStrictEqual(
    kept.cases.value.map((k: { id: string }) => k.id),
    ['lunch', 'train', 'laptop', 'taxi', 'conference', 'away', 'case-1'],
    'the flow’s cases and the new one',
  );
  assert.deepStrictEqual(
    kept.cases.value.at(-1),
    {
      id: 'case-1',
      name: 'Big purchase',
      values: { amount: 5000 },
      choices: { approve: ['Approve'] },
      takes: {},
      cards: [],
    },
    'in the shape flow.json has them',
  );
  assert.strictEqual(kept.cases.kind, 'custom', 'a control of its own kind');
  assert.strictEqual(kept[KEY].value, 1001, 'the other control as it was');
  assert.strictEqual(await page.locator('.kb-keep').count(), 0, 'and there is nothing left to keep');

  // removing a case, and Reset bringing the kept ones back
  await rows.nth(6).getByRole('button', { name: 'Big purchase' }).waitFor();
  await frame.getByRole('button', { name: 'Remove this case' }).dispatchEvent('click');
  await until(async () => (await rows.count()) === 6, 'a removed case is gone from the table');
  await until(async () => (await page.locator('.kb-keep').count()) === 1, 'and can be kept');
  await page.click('.kb-reset');
  await until(async () => (await rows.count()) === 7, 'Reset brings back the cases that were kept');

  // a preview built again starts from the saved cases
  await page.click('[data-pv="refresh"]');
  await frame.getByRole('heading', { level: 1, name: 'Expense approval' }).waitFor({ timeout: 20000 });
  await until(async () => (await rows.count()) === 7, 'the rebuilt preview has the case');
  assert.strictEqual((await texts(rows.nth(6).locator('th')))[0], 'Big purchase');
  await quiet(page, { motion: false });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PROCESS TWEAKS OK');
