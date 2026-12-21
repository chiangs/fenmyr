// A process prototype shows its process, run, in views inside the preview: Cases (each named case's path, outcome, time and
// the rules it breaks), Time (see tests/processTime.ts), Simulate (see tests/processSimulate.ts), Roles (what the shape gets
// wrong, and who carries what) and Spec (the whole process written out), under tabs that open on Cases. A flow that doesn't
// read shows its problems and no tabs. Run on the expense and the clearance flows in tests/fixtures/flow, put in as the
// prototype's src/flow.json and picked up by Refresh, and on the repairs flow, whose roles have people and whose steps have
// work, which every view draws.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { sayOf } from '../src/kit/process/views/simWords.ts';
import { launch } from './support/launch.ts';
import { buildFlow, runWithGuess } from './support/prototype.ts';
import { readFlow } from './support/readFlow.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-views-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
const fixture = (name: string) => fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8');
const need = <T>(x: T | undefined): T => {
  if (x === undefined) assert.fail('nothing worked out');
  return x;
};

const l = await launch();
const { page } = l;
const frame = page.frameLocator('#pr-preview iframe');
const texts = (where: Locator) => where.allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' ').trim()));
// The preview is scaled to fit its pane, which a click Playwright aims inside a frame doesn't allow for, so a click in it
// is sent to the element itself.
const tab = (name: string) => frame.getByRole('tab', { name, exact: true });

// a board for a process prototype, opened and given the flow as a build would write it, with the preview showing `heading`
const open = async (name: string, flow: string, heading: string) => {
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
    { repo, name },
  );
  await page.evaluate(id => window.__fenmyr.openBoard(id), name);
  // as a person who has checked how the board was read, so Simulate runs at once
  await buildFlow(page, repo, dir, flow, heading, true);
};

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
  }, repo);

  await open('Expense', fixture('expense'), 'Expense approval');
  assert.deepStrictEqual(
    await texts(frame.getByRole('tab')),
    ['Walk through', 'Cases', 'Time', 'Simulate', 'Roles', 'Spec'],
    'six views',
  );
  assert.strictEqual(await tab('Cases').getAttribute('aria-selected'), 'true', 'it opens on Cases');

  // Cases: a row for each case, the one that breaks a rule marked, and the reminder it waited past
  const rows = frame.locator('tbody tr');
  assert.strictEqual(
    await frame.locator('p', { hasText: '6 cases' }).first().textContent(),
    '6 cases · 1 breaks a rule · 1 waited past a reminder',
  );
  assert.deepStrictEqual(
    await texts(frame.locator('thead th')),
    ['Case', 'Amount', 'Reason for rejecting', 'What people chose', 'Path', 'Outcome', 'Took', 'Check'],
    'a column for each value the conditions read',
  );
  assert.strictEqual(await rows.count(), 6);
  const check = (n: number) => texts(rows.nth(n).locator('td').last()).then(t => t[0]);
  assert.deepStrictEqual(
    await Promise.all([0, 1, 2, 3, 4, 5].map(check)),
    ['Holds', 'Holds', 'Holds', 'Breaks a rule', 'Holds', 'Waited 3 days with Priya'],
    'only Taxi and hotel breaks a rule',
  );
  const taxi = await texts(rows.nth(3).locator('th, td'));
  assert.deepStrictEqual(
    taxi.slice(0, 3),
    ['Taxi and hotel', '£1,001', ''],
    'its name and the amount, with the currency',
  );
  assert.deepStrictEqual(
    taxi.slice(3, 6),
    ['Priya: Approve', 'Submit expense → Manager approves → Pay', 'Paid'],
    'what people chose, its path and its outcome',
  );
  assert.deepStrictEqual(
    await texts(rows.nth(4).locator('td').nth(2).locator('span')),
    ['Priya: Approve', 'Jo: Reject'],
    'each choice on a line of its own',
  );
  assert.strictEqual(await frame.locator('section[aria-label^="What went wrong"]').count(), 0, 'nothing shown yet');
  await rows.nth(0).getByRole('button', { name: 'Team lunch' }).dispatchEvent('click');
  assert.strictEqual(
    await frame.locator('section[aria-label^="What went wrong"]').count(),
    0,
    'choosing a case that holds shows nothing more',
  );
  await rows.nth(3).getByRole('button', { name: 'Taxi and hotel' }).dispatchEvent('click');
  const wrong = frame.locator('section[aria-label="What went wrong in Taxi and hotel"]');
  const said = await texts(wrong);
  assert.match(said[0] ?? '', /^Taxi and hotel, £1,001: Finance checks has not happened/, 'what went wrong');
  assert.match(
    said[0] ?? '',
    /The board says: “Over £1,000 is paid only after finance approves\.”/,
    'the rule, as written',
  );
  assert.deepStrictEqual(
    await texts(wrong.locator('li')),
    [
      'Submit expense → Manager approves, when Amount is £100 or more',
      'Manager approves → Pay, after Approve, when Amount is £1,001 or less',
      'Pay → Paid',
    ],
    'each move it took, with its condition in words: the one that let it through is “£1,001 or less”',
  );
  await rows.nth(3).getByRole('button', { name: 'Taxi and hotel' }).dispatchEvent('click');
  assert.strictEqual(await wrong.count(), 0, 'choosing it again puts it away');

  // the arrow keys move between the tabs
  await tab('Cases').focus();
  await page.keyboard.press('ArrowRight');
  assert.strictEqual(await tab('Time').getAttribute('aria-selected'), 'true', 'ArrowRight opens the next view');
  await page.keyboard.press('ArrowRight');
  assert.strictEqual(await tab('Simulate').getAttribute('aria-selected'), 'true', 'and the one after it');
  await page.keyboard.press('ArrowRight');
  assert.strictEqual(await tab('Roles').getAttribute('aria-selected'), 'true', 'and the one after that');

  // Roles
  const checks = await texts(frame.locator('ul > li'));
  assert.ok(
    checks.some(c => /^Nobody can do Pay Pay needs “Release payments”, and no one has it\.$/.test(c)),
    `nobody can pay: ${checks.join(' / ')}`,
  );
  assert.ok(
    checks.some(c => /^Jo decides without “Receipt” Finance checks uses Receipt, which Jo can’t see\.$/.test(c)),
    `Jo can’t see the receipt: ${checks.join(' / ')}`,
  );
  assert.strictEqual(await frame.locator('li svg[aria-label="Problem"]').count(), 2, 'two problems');
  assert.ok(
    checks.some(c => c.startsWith('Everyone has a step')),
    'and what is well, Everyone has a step',
  );
  assert.deepStrictEqual(await texts(frame.locator('thead th')), [
    'Person',
    'Steps',
    'Decides',
    'Authority',
    'Hands off',
    'Time per case',
    'Messages per case',
  ]);
  assert.deepStrictEqual(await texts(frame.locator('tbody tr').nth(2).locator('th, td')), [
    'Jo · Finance',
    'Finance checks, Pay',
    'Approve or Reject',
    'Approve over £1,000',
    'None',
    '1 day 20 h 10 min',
    '0.2',
  ]);

  // Spec
  await tab('Spec').dispatchEvent('click');
  await frame.getByRole('heading', { level: 2, name: 'Expense approval' }).waitFor();
  const people = frame.getByRole('table').first();
  assert.deepStrictEqual(await texts(people.locator('thead th')), ['Name', 'Role', 'Organisation', 'Authority']);
  assert.ok(
    (await texts(people.locator('tbody tr'))).includes('Jo Finance Company Approve over £1,000'),
    'Jo is a row',
  );
  assert.deepStrictEqual(await texts(frame.getByRole('heading', { level: 3 })), [
    'People',
    'Steps',
    'Paths',
    'Messages',
    'Rules',
    'Cases',
  ]);
  assert.strictEqual(await frame.locator('article img, article script').count(), 0, 'nothing in it is markup');

  // Walk has a card for each person (the walk itself is in processWalk.ts)
  await tab('Walk through').dispatchEvent('click');
  assert.deepStrictEqual(
    await frame.getByRole('article').evaluateAll(all => all.map(a => a.getAttribute('aria-label'))),
    ['Sam', 'Priya', 'Jo'],
  );

  // the clearance flow: everything is in place, and the referees rule breaks in four cases
  await open('Clearance', fixture('clearance'), 'Clearance for Halyard');
  assert.strictEqual(await tab('Cases').getAttribute('aria-selected'), 'true', 'a new build opens on Cases too');
  assert.strictEqual(
    await frame.locator('p', { hasText: '5 cases' }).first().textContent(),
    '5 cases · 4 break a rule · 1 waited past a reminder',
  );
  assert.strictEqual(await rows.count(), 5);
  const broke = (await Promise.all([0, 1, 2, 3, 4].map(check))).map(c => c?.includes('Breaks a rule'));
  assert.deepStrictEqual(broke, [true, true, true, true, false], 'four break a rule, and Not eligible holds');
  await rows.nth(2).getByRole('button', { name: 'Questionnaire sent back once' }).dispatchEvent('click');
  const referees = frame.locator('section[aria-label="What went wrong in Questionnaire sent back once"]');
  assert.match(
    (await texts(referees))[0] ?? '',
    /Referee 1 knows Project or Referee 2 knows Project.*The board says: “Referees are never told which project the candidate is joining\.”/,
  );
  await tab('Roles').dispatchEvent('click');
  assert.strictEqual(await frame.locator('li svg[aria-label="Problem"]').count(), 0, 'nothing wrong');
  assert.strictEqual(await frame.locator('li svg[aria-label="Passes"]').count(), 4, 'and each kind of check says so');
  assert.ok((await texts(frame.locator('ul > li'))).some(c => c.startsWith('Everyone has a step')));

  // the repairs flow: people and work, in every view
  await open('Repairs', fixture('repairs'), 'Home repairs');
  await tab('Walk through').dispatchEvent('click');
  assert.deepStrictEqual(
    await frame.getByRole('article').evaluateAll(all => all.map(a => a.getAttribute('aria-label'))),
    ['Tenant', 'Repairs desk', 'Fixer', 'Manager'],
  );
  await tab('Time').dispatchEvent('click');
  await frame.locator('[role="tabpanel"] h2').first().waitFor();
  await tab('Simulate').dispatchEvent('click');
  await runWithGuess(frame);
  const repaired = sayOf(need(doneAll(readFlow(JSON.parse(fixture('repairs'))))));
  await frame.locator('[role="tabpanel"] h2').filter({ hasText: repaired.headline }).waitFor({ timeout: 30000 });
  // a step's work and a role's people are in boxes that change them, the work empty while all of the step is guessed to be work
  const boxes: [string, string][] = [
    ['Visit and fix, work', ''],
    ['Wait for parts, work', '0'],
    ['Repairs desk, how many people', '2'],
    ['Fixer, how many people', '1'],
  ];
  for (const [label, value] of boxes)
    assert.strictEqual(await frame.getByLabel(label, { exact: true }).inputValue(), value, label);
  await tab('Spec').dispatchEvent('click');
  await frame.getByRole('heading', { level: 2, name: 'Home repairs' }).waitFor();
  const spec = (await texts(frame.locator('article')))[0] ?? '';
  for (const line of ['Fixer has 1 person (a guess).', 'Triage the repair is 1 h of work.'])
    assert.ok(spec.includes(line), `the spec says ${line}`);

  // a flow that doesn't read shows what is wrong with it, and no views
  await open(
    'Broken',
    JSON.stringify({ v: 1, name: 'Broken', steps: [{ id: 'a', name: 'A', by: 'nobody' }] }),
    'flow.json has problems',
  );
  assert.strictEqual(await frame.getByRole('tab').count(), 0, 'no tabs');
  assert.ok((await frame.locator('li').count()) > 0, 'a line for each problem');
  await quiet(page, { motion: false });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PROCESS VIEWS OK');
