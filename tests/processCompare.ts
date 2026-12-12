// A process prototype's preview can compare the process as built now with an earlier version of it, read from git, both run
// on the same cases and drawn in the earlier version's order, so only what changed moves. On the expense flow in a preview
// 1100 px wide, committed once and captured, then changed in the folder (the move over £1,000 now over £5,000, and a case
// at £5,200 that stands first in the list): the bar's Compare with starts on Nothing and lists the version before the
// newest build and the capture, and, once the folder differs, the last commit. Choosing the last commit opens the panel
// with a line for the changed path and one for the new case, keeps Cases in the earlier order with the new case last and
// marked, and says what each case did against then (Conference now stops at Manager approves). The capture, of the same
// commit, reads the same, and Nothing takes it all away. Committing the change leaves the capture comparing and takes the
// last commit off the list. While a capture is in the preview the dropdown is off, and the comparison is back after it.
// Walk has an A | B switch that keeps each person's card in the same place in both. A version with no flow is not offered.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Locator } from 'playwright';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-process-compare-');
const git = (...a: string[]) =>
  execFileSync('git', ['-C', repo, ...a])
    .toString()
    .trim();
git('config', 'user.name', 'Ann');
git('config', 'user.email', 'ann@example.com');
// a commit from before the prototype was made, with no process in it
git('commit', '--allow-empty', '-qm', 'Start');
const before = git('rev-parse', 'HEAD');
const fixture = fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8');
const shots = process.env.COMPARE_SHOTS;

// the version made in the folder: the move over £1,000 is over £5,000, and a case at £5,200 stands first
const changed = () => {
  const f = JSON.parse(fixture);
  f.moves.find((m: { id: string }) => m.id === 'w-big').if.value = 5000;
  f.cases.unshift({
    id: 'big',
    name: 'Big purchase',
    values: { amount: 5200, purpose: 'Big purchase', receipt: true },
    choices: { approve: 'Approve', finance: 'Approve' },
  });
  return `${JSON.stringify(f, null, 2)}\n`;
};

const l = await launch();
const { page } = l;
const frame = page.frameLocator('#pr-preview iframe');
const texts = (where: Locator) => where.allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' ').trim()));
const text = async (where: Locator) => (await texts(where))[0] ?? '';
const rows = frame.locator('tbody tr');
const panel = frame.locator('aside[aria-label="Try a change"]');
const compared = frame.locator('section[aria-label="Compared with an earlier version"]');
const scorecard = frame.locator('section[aria-label="What the changes do"]');
const tab = (name: string) => frame.getByRole('tab', { name, exact: true });
const select = page.locator('[data-pv-compare]');
const options = () => select.locator('option').allTextContents();
const click = (where: Locator) => where.dispatchEvent('click');
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    await quiet(page, { motion: false });
  }
  assert.fail(what);
};
const WIDE = 1100;

// The preview's frame at a width, dragged from its handle as a person does, as processTry.ts does.
const widthNow = () => page.locator('.pv-frame').evaluate(f => Number.parseFloat(f.style.width));
const widthTo = async (target: number) => {
  for (let i = 0; i < 4; i++) {
    const now = await widthNow();
    if (Math.abs(now - target) <= 1) break;
    const handle = await page.locator('.pv-handle').boundingBox();
    const shown = await page.locator('.pv-frame').boundingBox();
    assert.ok(handle && shown, 'the preview has a handle to drag its width');
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + ((target - now) * shown.width) / now, y, { steps: 6 });
    await page.mouse.up();
  }
  assert.ok(Math.abs((await widthNow()) - target) <= 1, `the preview is not ${target} px wide`);
  const inside = () => frame.locator('body').evaluate(() => window.innerWidth);
  await until(
    async () => Math.abs((await inside()) - target) <= 1,
    `the page inside the preview is not ${target} px wide`,
  );
};
// For looking at: the preview over the whole window, where 1100 px is not scaled down to fit its pane
const shot = async (name: string, last?: Locator) => {
  if (!shots) return;
  const pane = page.locator('#pr-preview');
  await pane.evaluate(el => {
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: '99999', background: 'white' });
    const only = document.createElement('style');
    only.id = 'only-preview';
    only.textContent =
      'body * { visibility: hidden !important } #pr-preview, #pr-preview * { visibility: visible !important }';
    document.head.append(only);
  });
  await quiet(page, { motion: false });
  await last?.scrollIntoViewIfNeeded();
  await quiet(page, { motion: false });
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
  await pane.evaluate(el => {
    el.removeAttribute('style');
    document.getElementById('only-preview')?.remove();
  });
  await quiet(page, { motion: false });
};
// the Check cell of a case's row, by its name
const rowOf = (name: string) => rows.filter({ has: frame.getByRole('rowheader', { name }) });
const checkOf = (name: string) => text(rowOf(name).locator('td').last());
const caseNames = async () => (await texts(rows.locator('th'))).map(t => t.replace(/ new$/, ''));

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
  }, repo);
  const proto = await page.evaluate(
    repo => window.Fenmyr.protoCreate({ root: repo, name: 'Expense', stack: 'react', kind: 'process' }),
    repo,
  );
  fs.writeFileSync(path.join(repo, proto.dir, 'src/flow.json'), fixture);
  git('add', '-A');
  git('commit', '-qm', 'Expense approval');
  const first = git('rev-parse', 'HEAD');
  // the first commit is also what the board's newest build began from
  await page.evaluate(
    async ({ proto, first }) => {
      const at = Date.now();
      await window.Fenmyr.save({
        id: 'Expense',
        name: 'Expense',
        folder: 'pf',
        kind: 'prototype',
        proto: { ...proto, device: 'desktop' },
        cards: [],
        wires: [],
        tray: [],
        chat: [
          {
            who: 'myra',
            text: '',
            t: at,
            acts: [
              {
                kind: 'build',
                board: 'Expense',
                build: 'b1',
                request: 'The expense process',
                cards: 0,
                start: { at, snapshot: first },
              },
            ],
          },
        ],
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('Expense');
    },
    { proto, first },
  );
  await frame.getByRole('heading', { level: 1, name: 'Expense approval' }).waitFor({ timeout: 20000 });
  await widthTo(WIDE);

  // with nothing chosen nothing is compared, and the folder is the commit, so it is the version before the last build and
  // nothing else that there is to compare with
  assert.strictEqual(await select.inputValue(), '', 'it starts on Nothing');
  assert.strictEqual(await page.locator('.pv-bar >> text=Compare with').count(), 1);
  await until(async () => (await options()).length === 2, 'the versions are listed');
  assert.deepStrictEqual(await options(), ['Nothing', 'Before the last build']);
  assert.strictEqual(await panel.count(), 0, 'no panel, and no scorecard');
  assert.strictEqual(await scorecard.count(), 0);
  const original = await texts(rows);
  assert.strictEqual(original.length, 6);

  // a capture of the commit
  await page.click('[data-pv="capture"]');
  await page.waitForFunction(() => document.querySelector('.card.image') !== null);
  await select.focus();
  await until(async () => (await options()).length === 3, 'the capture is listed');
  const [, , capture] = await options();
  assert.match(
    capture ?? '',
    /^Capture, \d{1,2} [A-Z][a-z]{2} \d{2}:\d{2}$/,
    'named as a capture and when it was taken',
  );

  // the folder now holds another version, not committed
  fs.writeFileSync(path.join(repo, proto.dir, 'src/flow.json'), changed());
  await page.click('[data-pv="refresh"]');
  await until(async () => (await rows.count()) === 7, 'the changed version is drawn');
  await until(
    async () => (await options()).includes('Last commit'),
    'the last commit is listed once the folder differs',
  );
  assert.deepStrictEqual(await options(), ['Nothing', 'Before the last build', 'Last commit', capture]);
  const plain = await texts(rows);
  assert.strictEqual(plain[0]?.startsWith('Big purchase'), true, 'with nothing compared the new case stands first');

  // the last commit: one changed path, one new case, and Cases as they were with the new one after
  await select.selectOption({ label: 'Last commit' });
  await panel.waitFor();
  assert.deepStrictEqual(await texts(compared.locator('h2')), ['Compared with “Last commit”']);
  const lines = [
    'Changed the path Manager approves → Finance checks: taken when Amount is over £5,000 (was taken when Amount is over £1,000).',
    'Added the case Big purchase.',
  ];
  assert.deepStrictEqual(await texts(compared.locator('li')), lines);
  assert.strictEqual(await panel.getByRole('button', { name: 'Close' }).count(), 0, 'the panel stays while comparing');
  assert.deepStrictEqual(await caseNames(), [
    'Team lunch',
    'Train to York',
    'Laptop stand',
    'Taxi and hotel',
    'Conference, no receipt',
    'Hotel, Priya away',
    'Big purchase',
  ]);
  assert.strictEqual(await text(rows.nth(6).locator('th')), 'Big purchase new', 'the new case says so');
  assert.strictEqual(await checkOf('Conference, no receipt'), 'Stops at Manager approves: no way on');
  assert.match(await text(rowOf('Conference, no receipt').locator('td').nth(3)), /\(was via Finance checks\)$/);
  assert.strictEqual(await checkOf('Team lunch'), 'Holds, as before');
  assert.strictEqual(await text(frame.locator('thead th').nth(4)), 'Path with changes');
  assert.match(await text(scorecard), /Cases that stop short 0 → 1/, 'the scorecard is against the last commit');
  const lastCommit = await texts(rows);
  await shot('cases-last-commit');
  await shot('cases-new-row', rows.last());

  // the capture was taken of that commit, so it says the same
  await select.selectOption({ label: capture ?? '' });
  await until(async () => (await text(compared.locator('h2'))).includes('Capture,'), 'the capture is compared with');
  assert.deepStrictEqual(await texts(compared.locator('li')), lines);
  assert.deepStrictEqual(await texts(rows), lastCommit, 'Cases read the same as against the last commit');

  // Roles keeps its people where they were, and says nothing is new
  await tab('Roles').dispatchEvent('click');
  await frame.getByRole('heading', { level: 2, name: 'Who does what' }).waitFor();
  assert.deepStrictEqual(
    (await texts(rows.locator('th'))).map(t => t.split(' · ')[0]),
    ['Sam', 'Priya', 'Jo'],
  );
  await tab('Cases').dispatchEvent('click');

  // Nothing takes the comparison away: the panel goes, and Cases are the version in the folder as they were
  await select.selectOption({ label: 'Nothing' });
  await until(async () => (await panel.count()) === 0, 'the panel goes with the comparison');
  assert.strictEqual(await scorecard.count(), 0);
  assert.deepStrictEqual(await texts(rows), plain, 'Cases are as with nothing compared');
  assert.strictEqual(await select.inputValue(), '');

  // committing the change makes the folder the last commit, which is then no use to compare with
  git('add', '-A');
  git('commit', '-qm', 'Big purchases go to Finance over £5,000');
  await select.focus();
  await until(async () => !(await options()).includes('Last commit'), 'the last commit goes from the list');
  assert.deepStrictEqual(await options(), ['Nothing', 'Before the last build', capture]);
  await select.selectOption({ label: capture ?? '' });
  await until(async () => (await panel.count()) === 1, 'the capture is still compared with');
  assert.deepStrictEqual(await texts(compared.locator('li')), lines);

  // a capture shown in the preview turns the dropdown off, and the comparison is there again after it
  const navigated = () => page.waitForEvent('framenavigated', f => f.url().startsWith('fenmyrpreview://'));
  const shownCapture = navigated();
  await page
    .locator('.card.image')
    .first()
    .evaluate(el => {
      const r = el.getBoundingClientRect();
      const at = { bubbles: true, clientX: r.x + 20, clientY: r.y + 20, pointerId: 1 };
      el.dispatchEvent(new PointerEvent('pointerdown', at));
      el.dispatchEvent(new PointerEvent('pointerup', at));
    });
  await page.waitForFunction(() => !document.querySelector('.pv-then')?.hasAttribute('hidden'));
  await shownCapture;
  await frame.getByRole('heading', { level: 1, name: 'Expense approval' }).waitFor();
  assert.strictEqual(await panel.count(), 0, 'the capture is shown on its own, with nothing compared');
  assert.strictEqual(await select.isDisabled(), true, 'off while a capture is in the preview, as Point is');
  assert.strictEqual(await page.locator('[data-pv="point"]').isDisabled(), true);
  assert.strictEqual(await select.inputValue(), '', 'and it compares with nothing');
  const backToLatest = navigated();
  await page.click('[data-pv="latest"]');
  await page.waitForFunction(() => document.querySelector('.pv-then')?.hasAttribute('hidden'));
  await backToLatest;
  assert.strictEqual(await select.isDisabled(), false);
  assert.strictEqual(await select.evaluate((s: HTMLSelectElement) => s.selectedOptions[0]?.textContent), capture);
  await until(async () => (await text(compared.locator('h2'))).includes('Capture,'), 'the frame is told again');

  // Walk: A is the capture, B the process as it is, and every person is where they were whichever is shown
  await tab('Walk through').dispatchEvent('click');
  const version = frame.getByRole('group', { name: 'Version' });
  await version.waitFor();
  assert.deepStrictEqual(await texts(version.getByRole('button')), ['A', 'B']);
  assert.match(await text(version), /B is the process as it is now\.$/);
  await frame.getByRole('combobox', { name: 'Case' }).selectOption({ label: 'Conference, no receipt' });
  const people = ['Sam', 'Priya', 'Jo'];
  const boxes = () => Promise.all(people.map(p => frame.getByRole('article', { name: p, exact: true }).boundingBox()));
  const clock = () => text(frame.getByRole('status'));
  const press = (name: string) => click(frame.getByRole('button', { name, exact: true }));
  const sameBoxes = async (when: string) => {
    await press('B');
    await until(
      async () => (await version.getByRole('button', { name: 'B' }).getAttribute('aria-pressed')) === 'true',
      'B',
    );
    const [onB, clockB] = [await boxes(), await clock()];
    await press('A');
    await until(
      async () => (await version.getByRole('button', { name: 'A' }).getAttribute('aria-pressed')) === 'true',
      'A',
    );
    const [onA, clockA] = [await boxes(), await clock()];
    assert.ok(onA.every(Boolean) && onB.every(Boolean), `every person has a card ${when}`);
    assert.deepStrictEqual(onA, onB, `every person's card is where it was in the other version ${when}`);
    return { clockA, clockB };
  };
  const start = await sameBoxes('as the case begins');
  assert.strictEqual(start.clockA, start.clockB, 'both begin on Monday morning');
  await press('+1 day');
  await press('+1 day');
  const later = await sameBoxes('two days in');
  assert.notStrictEqual(
    later.clockA,
    later.clockB,
    'but two days in the earlier version waits on Jo, and this one has stopped',
  );
  assert.match(later.clockA, /waiting on Jo/);
  assert.match(later.clockB, /stopped/);
  await shot('walk-a');
  await press('B');
  await shot('walk-b');
  // a case only this version has can be walked in it, and is said to be missing in the other
  await frame.getByRole('combobox', { name: 'Case' }).selectOption({ label: 'Big purchase (new)' });
  assert.match(await text(frame.getByRole('status')), /Day 1/);
  await press('A');
  await frame.getByText('Big purchase isn’t in that version.').waitFor();
  assert.strictEqual(await frame.getByRole('article', { name: 'Sam', exact: true }).count(), 0);

  // a version with no process in it is not offered, though a capture of it is on the board
  await page.evaluate(commit => {
    const b = window.__fenmyr.curBoard();
    const card = b?.cards.find(c => c.type === 'image');
    if (!(b && card)) throw new Error('no capture card');
    const old = structuredClone(card);
    Reflect.set(old, 'id', 'old');
    Reflect.set(old, 'capture', { commit, device: 'desktop', width: 1100, at: 1000 });
    b.cards.push(old);
  }, before);
  await select.focus();
  await quiet(page, { motion: false });
  assert.deepStrictEqual(
    await options(),
    ['Nothing', 'Before the last build', capture],
    'a commit with no process is left out',
  );
  await select.selectOption({ label: 'Nothing' });
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PROCESS COMPARE OK');
