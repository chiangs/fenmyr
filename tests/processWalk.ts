// A process prototype's Walk view, in the preview: a case walked hour by hour with the clock, who the case is waiting on,
// what each person knows and was told, the choices of the person whose step runs, and the rule that breaks the moment it
// does. Run on the expense flow (Taxi and hotel to its end, a choice made and taken back) and the clearance flow (Ravi, SC,
// to the referees' rule breaking and the adjudicator held for three checks, saying which can still reach it). The words
// are in walkWords.ts.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import { launch } from './support/launch.ts';
import { buildFlow } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-walk-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
const fixture = (name: string) => fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8');

// Draft, then Legal review only when picked, then Publish, which ends the case: Priya does all three
const doc = {
  v: 1,
  name: 'Document',
  people: [{ id: 'p', name: 'Priya', role: 'Editor' }],
  steps: [
    { id: 'draft', name: 'Draft', by: 'p', takes: 1 },
    { id: 'legal', name: 'Legal review', by: 'p', takes: 1 },
    { id: 'publish', name: 'Publish', by: 'p', takes: 1 },
  ],
  ends: [{ id: 'done', name: 'Published' }],
  moves: [
    { id: 'w1', from: 'draft', to: 'legal', choice: 'Legal review', optional: true },
    { id: 'w2', from: 'draft', to: 'publish' },
    { id: 'w3', from: 'legal', to: 'publish' },
    { id: 'w4', from: 'publish', to: 'done' },
  ],
  cases: [
    { id: 'straight', name: 'Straight' },
    { id: 'checked', name: 'Checked', choices: { draft: 'Legal review' } },
  ],
};

const l = await launch();
const { page } = l;
const frame = page.frameLocator('#pr-preview iframe');
const text = (where: Locator) => where.innerText().then(t => t.replace(/\s+/g, ' ').trim());
// The preview is scaled to fit its pane, which a click Playwright aims inside a frame doesn't allow for, so a click in it
// is sent to the element itself.
const press = (name: string | RegExp) => frame.getByRole('button', { name }).dispatchEvent('click');
const person = (name: string) => frame.getByRole('article', { name, exact: true });
const clock = () => text(frame.getByRole('status'));
const banners = frame.getByRole('alert');

const open = async (name: string, flow: string, title: string) => {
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
  await buildFlow(page, repo, dir, flow, title);
  await frame.getByRole('tab', { name: 'Walk through' }).dispatchEvent('click');
};
const pick = (name: string) => frame.getByRole('combobox', { name: 'Case' }).selectOption({ label: name });

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
  }, repo);

  // the expense flow: a case at Monday 09:00, the first of the flow's, with nobody told yet
  await open('Expense', fixture('expense'), 'Expense approval');
  const picker = frame.getByRole('combobox', { name: 'Case' });
  assert.deepStrictEqual(
    await picker.locator('option').allInnerTexts(),
    ['Team lunch', 'Train to York', 'Laptop stand', 'Taxi and hotel', 'Conference, no receipt', 'Hotel, Priya away'],
    'the flow’s cases',
  );
  assert.strictEqual(await picker.inputValue(), 'lunch', 'the first is open');
  // Hotel, Priya away, begins Pay on the Friday, whose day of work ends on the Monday 6 minutes past the week
  assert.strictEqual(await frame.getByRole('button', { name: '+1 week' }).count(), 1, 'one case runs past a week');
  assert.strictEqual(
    await frame
      .getByRole('heading', { level: 2 })
      .allInnerTexts()
      .then(h => h.join()),
    'Company · internal',
  );
  await pick('Taxi and hotel');
  assert.strictEqual(await clock(), 'Mon 09:00 Day 1 · waiting on Sam');
  assert.strictEqual(await frame.getByRole('article').count(), 3, 'a card for each person');
  assert.match(await text(person('Jo')), /Knows nothing about this case yet.*Last told nothing/);
  assert.match(await text(person('Sam')), /Knows Amount Purpose Receipt/, 'Sam knows what he sees, by its label');
  assert.strictEqual(await frame.getByRole('button', { name: 'Back' }).isDisabled(), true, 'nothing to go back to');

  // the first event: Sam's step finishes, and the case is with Priya, who has two choices
  await press('Next event');
  assert.strictEqual(await clock(), 'Mon 09:06 Day 1 · waiting on Priya');
  const priya = person('Priya');
  assert.deepStrictEqual(
    await priya.getByRole('button').allInnerTexts(),
    ['Reject', 'Approve · this case'],
    'her choices, the case’s own marked',
  );
  assert.match(await text(person('Sam')), /Last told Mon 09:06, “Your expense is with Priya”/);
  assert.match(
    await text(priya),
    /Manager approves, just started.*Email Mon 09:06 New expense to approve Sam claimed £1,001 for Taxi and hotel/,
  );

  // a choice made for the person, and taken back
  await press('Approve');
  assert.strictEqual(await priya.getByRole('button').count(), 0, 'her step is over');
  assert.match(await text(priya), /Finished Manager approves and chose Approve/);
  assert.strictEqual(await clock(), 'Mon 09:06 Day 1 · waiting on Jo');
  await press('Back');
  assert.deepStrictEqual(
    await priya.getByRole('button').allInnerTexts(),
    ['Reject', 'Approve · this case'],
    'back before it',
  );
  assert.strictEqual(await clock(), 'Mon 09:06 Day 1 · waiting on Priya');
  await press('Back');
  assert.strictEqual(await clock(), 'Mon 09:00 Day 1 · waiting on Sam', 'and back to the start');
  assert.strictEqual(await frame.getByRole('button', { name: 'Back' }).isDisabled(), true);

  // the clock moves by the hour and the day, running what falls due on the way
  await press('+1 hour');
  assert.strictEqual(await clock(), 'Mon 10:00 Day 1 · waiting on Priya for 54 min');
  await press('+1 day');
  assert.strictEqual(await clock(), 'Tue 10:00 Day 2 · waiting on Jo for 54 min');
  await press('Start again');
  assert.strictEqual(await clock(), 'Mon 09:00 Day 1 · waiting on Sam');

  // Next event to the end: Priya's step takes its day, then Jo pays, and the rule about money over £1,000 breaks as it ends
  await press('Next event');
  await press('Next event');
  assert.match(await text(person('Jo')), /Pay, just started/, 'Jo has it next');
  const next = frame.getByRole('button', { name: 'Next event' });
  assert.strictEqual(await banners.count(), 0, 'nothing broken yet');
  for (let n = 0; n < 20 && (await next.isEnabled()); n++) await press('Next event');
  assert.strictEqual(await next.isEnabled(), false, 'the case is over');
  assert.strictEqual(await text(frame.getByRole('region', { name: 'How the case ended' })), 'Paid Took 3 days 6 min');
  assert.match(
    await text(banners),
    /Broke a rule at Thu 09:06: “Over £1,000 is paid only after finance approves\.” The case ended Paid\./,
  );
  assert.match(await text(person('Sam')), /Email .* Paid .*is on its way to your account/);
  assert.match(await clock(), /^Thu 09:06 Day 4 · finished$/);

  // Start again clears it all
  await press('Start again');
  assert.strictEqual(await banners.count(), 0);
  assert.strictEqual(await frame.getByRole('region', { name: 'How the case ended' }).count(), 0);

  // the clearance flow: four organisations, several waits at once, a rule that breaks, weeks
  await open('Clearance', fixture('clearance'), 'Clearance for Halyard');
  assert.deepStrictEqual(await frame.getByRole('heading', { level: 2 }).allInnerTexts(), [
    'Defence · internal',
    'Contractor · external',
    'Vetting agency · external',
    'Referees · external',
  ]);
  assert.strictEqual(await frame.getByRole('article').count(), 9);
  assert.strictEqual(await frame.getByRole('button', { name: '+1 week' }).count(), 1, 'cases that run for weeks');
  await pick('Ravi, SC');
  await press('+1 week');
  assert.strictEqual(await clock(), 'Week 2 · Mon 09:00 Day 8 · waiting on Dana for 22 h');
  await press('Start again');

  // Next event until Referee 2's letter goes out: the rule breaks at that event and not before
  const ref2 = person('Referee 2');
  let told = 0;
  for (; told < 30 && (await banners.count()) === 0; told++) {
    assert.doesNotMatch(await text(ref2), /Reference request/, 'the letter is the event that breaks it');
    await press('Next event');
  }
  assert.match(await text(ref2), /Letter .* Reference request We are assessing Ravi, who is joining Halyard/);
  assert.strictEqual(await banners.count(), 1);
  assert.match(
    await text(banners),
    /^Broke a rule at Week 2 · Thu 09:00: “Referees are never told which project the candidate is joining\.” The letter “Reference request” to Referee 2 went out\.$/,
  );
  assert.match(
    await text(frame.getByRole('status')),
    /Day 11 · waiting on 3 at once: Records checks, Referee 1 and Referee 2/,
  );
  assert.strictEqual(await text(frame.getByText(/^Now: /)), 'Now: Status in progress, Access interim');

  // Referee 1 replies first, so the adjudicator is held for the other two checks, says which steps can still reach it, and
  // names all three
  const kim = person('Kim');
  await press('Next event');
  assert.match(
    await text(kim),
    /Adjudicator decides, held until Records checks and Referee 2 replies can no longer reach it Records checks Waiting Referee 1 Done Referee 2 Waiting/,
  );
  assert.match(await text(frame.getByRole('status')), /waiting on 2 at once: Records checks and Referee 2$/);
  assert.match(await text(person('Referee 1')), /Knows Candidate.*Last told .* “Reference request”/);
  assert.strictEqual(await banners.count(), 1, 'the rule is told once');
  // a flow with an optional path: Draft goes to Legal review only by choice, and a step with one can also Carry on
  await open('Document', JSON.stringify(doc), 'Document');
  await pick('Straight');
  const editor = person('Priya');
  const buttons = () => editor.getByRole('button').allInnerTexts();
  assert.deepStrictEqual(
    await buttons(),
    ['Legal review · optional', 'Carry on · this case'],
    'an optional path says so, and Carry on is what a case that picks none does',
  );
  await press('Carry on');
  assert.match(await text(editor), /Finished Draft(?! and chose).*Started Publish/, 'Carry on takes the way on');
  assert.strictEqual(await editor.getByRole('button').count(), 0, 'Publish has no choice to make');
  await press('Back');
  assert.deepStrictEqual(await buttons(), ['Legal review · optional', 'Carry on · this case'], 'and it is taken back');
  // the case that picks the path: Carry on still takes the way on, and the path is its own choice
  await pick('Checked');
  assert.deepStrictEqual(
    await buttons(),
    ['Legal review · optional · this case', 'Carry on'],
    'a case’s own optional path is marked, and Carry on is not',
  );
  await press('Carry on');
  assert.match(await text(editor), /Started Publish/);
  assert.doesNotMatch(await text(editor), /Legal review|chose/, 'it never took the path it picks');
  await press('Back');
  await press('Legal review');
  assert.match(
    await text(editor),
    /Finished Draft and chose Legal review.*Started Legal review/,
    'the choice takes it',
  );
  await quiet(page, { motion: false });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PROCESS WALK OK');
