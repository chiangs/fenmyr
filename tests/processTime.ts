// A process prototype's Time view in the preview: a tab after Cases that opens by mouse and by the arrow keys, and shows where
// one case's time went (the case that takes longest first, a row for each step with its bars, the weekends shaded) and what
// would save the most. Picking another case changes the timeline, a button shows the same facts as a table, a change being
// tried shows what the case took before, and a case that stops short has its timeline and no list. On the client onboarding
// flow in a preview 1100 px wide, then 375 px, where the names go above their bars and the tabs stay in view, and on the
// expense flow, whose shortest step is still a bar.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import { launch } from './support/launch.ts';
import { buildFlow } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-time-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);

const l = await launch();
const { page } = l;
const frame = page.frameLocator('#pr-preview iframe');
const texts = (where: Locator) => where.allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' ').trim()));
const text = async (where: Locator) => (await texts(where))[0] ?? '';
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
const selected = async () => (await texts(frame.locator('[role="tab"][aria-selected="true"]')))[0];
const headline = frame.locator('[role="tabpanel"] h2');
const took = frame.locator('[role="tabpanel"] p', { hasText: /^Took / });
const picker = frame.getByLabel('Case', { exact: true });
const chart = frame.locator('figure');
const bars = chart.locator('[role="img"]');
const rows = frame.locator('tbody tr');
const panel = frame.locator('aside[aria-label="Try a change"]');
const tries = panel.locator('ol > li');
const saving = frame.getByRole('heading', { name: 'What would save the most' });
const WIDE = 1100;

// The preview's frame at a width, dragged from its handle as a person does (see tests/processTry.ts).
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

// a board for a process prototype, opened and given the flow as a build would write it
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
  await buildFlow(page, repo, dir, flow, heading);
};
const fixture = (name: string) => fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8');

// the names beside or above the bars, and the box each row's bars are drawn in
const names = () => texts(chart.locator('> div:not([aria-hidden])')).then(all => all.filter(t => t !== ''));
const layout = () =>
  chart.evaluate(fig => {
    const cells = [...fig.querySelectorAll(':scope > div:not([aria-hidden])')];
    const [name, track] = [cells[0]?.getBoundingClientRect(), cells[1]?.getBoundingClientRect()];
    const page = document.documentElement;
    return {
      nameRight: name?.right ?? 0,
      nameBottom: name?.bottom ?? 0,
      trackLeft: track?.left ?? 0,
      trackTop: track?.top ?? 0,
      trackWidth: track?.width ?? 0,
      sideways: page.scrollWidth > page.clientWidth,
    };
  });
const tabsInView = () =>
  frame.locator('[role="tab"]').evaluateAll(all =>
    all.map(t => {
      const r = t.getBoundingClientRect();
      return r.left >= 0 && r.right <= window.innerWidth + 0.5;
    }),
  );

const tryOff = async (what: string) => {
  await click(panel.getByRole('button', { name: 'Turn a path off' }));
  const off = frame.getByRole('form', { name: 'Turn a path off' });
  await off.getByLabel('Path to turn off').selectOption({ label: what });
  await click(off.getByRole('button', { name: 'Try this' }));
  await off.waitFor({ state: 'detached' });
};

try {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
  }, repo);
  await open('Onboarding', fixture('onboarding'), 'Client onboarding');
  await widthTo(WIDE);
  assert.deepStrictEqual(await texts(frame.getByRole('tab')), [
    'Walk through',
    'Cases',
    'Time',
    'Simulate',
    'Roles',
    'Spec',
  ]);
  assert.strictEqual(await selected(), 'Cases', 'it still opens on Cases');

  // the arrow keys reach Time from Cases, and the mouse from anywhere
  await tab('Cases').press('ArrowRight');
  await headline.waitFor();
  assert.strictEqual(await selected(), 'Time', 'the right arrow opens Time after Cases');
  assert.strictEqual(
    await frame.locator('body').evaluate(() => document.activeElement?.id),
    'tab-time',
    'and holds focus',
  );
  await tab('Time').press('ArrowRight');
  assert.strictEqual(await selected(), 'Simulate', 'the next one is Simulate');
  await tab('Simulate').press('ArrowRight');
  assert.strictEqual(await selected(), 'Roles', 'and then Roles');
  await tab('Roles').press('ArrowLeft');
  assert.strictEqual(await selected(), 'Simulate', 'and the left arrow comes back');
  await tab('Simulate').press('ArrowLeft');
  assert.strictEqual(await selected(), 'Time', 'to Time');
  await click(tab('Cases'));
  await frame.locator('tbody tr').first().waitFor();
  await click(tab('Time'));
  await headline.waitFor();
  assert.strictEqual(await selected(), 'Time', 'a click opens it too');

  // it opens on the case that takes longest: a row for each step in the order first reached, and a bar for each visit
  assert.deepStrictEqual(await picker.locator('option').allTextContents(), ['As documented', 'With stale docs']);
  assert.strictEqual(await picker.inputValue(), 'stale');
  assert.strictEqual(await text(headline), 'Order hardware waits for steps it may not need');
  assert.strictEqual(await text(took), 'Took 15.2 days');
  assert.deepStrictEqual(await names(), [
    'Request onboarding Host manager',
    'Create account IT service desk',
    'Answer missing details Host manager',
    'Send training list Host manager',
    'Training on portal A Client',
    'Find the right training link Host manager',
    'Create account for portal B IT service desk',
    'Training on portal B Client',
    'Order hardware Hardware team',
    'Switch on access IT service desk',
  ]);
  assert.strictEqual(await bars.count(), 12, 'a bar for each of the 12 visits');
  const again = await bars.evaluateAll(
    all => all.filter(b => b.getAttribute('aria-label')?.includes('going round again')).length,
  );
  assert.strictEqual(again, 4, 'four of them are the case going round again');
  const legend = await text(frame.locator('ul', { hasText: 'First time' }));
  assert.strictEqual(legend, 'First time Going round again Weekend');
  const colours = await bars.evaluateAll(all => [...new Set(all.map(b => getComputedStyle(b).backgroundColor))]);
  assert.deepStrictEqual(
    colours.toSorted(),
    ['rgb(194, 65, 12)', 'rgb(37, 99, 235)'],
    'in the two colours that were checked',
  );
  const weekends = await chart.evaluate(fig => {
    const shade = getComputedStyle(fig.parentElement?.querySelector('li:last-child span') ?? fig).backgroundColor;
    const track = fig.querySelectorAll(':scope > div:not([aria-hidden])')[1];
    return [...(track?.children ?? [])].filter(s => getComputedStyle(s).backgroundColor === shade).length;
  });
  assert.strictEqual(weekends, 2, 'the two weekends in the 14 days are shaded in each row');
  assert.strictEqual(
    await bars.first().getAttribute('title'),
    'Request onboarding, Host manager, first time: starts at the start, finishes 4 h in, takes 4 h',
    'a bar has its facts as a tooltip',
  );
  assert.strictEqual(await bars.first().getAttribute('aria-label'), await bars.first().getAttribute('title'));
  assert.deepStrictEqual(await texts(frame.locator('thead th')), [
    'What held it up',
    'What happened',
    'Without it',
    'Try it',
  ]);
  // the order for the hardware, started with the request, would save a day, more than each of the four that save 20 hours
  assert.strictEqual(await rows.count(), 5, 'five hold-ups');
  // the cells of a row are what, what happened, the days saved and the button that tries it
  assert.deepStrictEqual(await texts(rows.first().locator('th, td')).then(all => all.slice(0, 3)), [
    'Order hardware waits for steps it may not need',
    'Order hardware starts after 11.2 days. If it doesn’t need what comes before it, it could start right after Request onboarding.',
    '−1 day',
  ]);
  await frame
    .getByText('Each is worked out by running the case again without it. Savings overlap, so they don’t add up.')
    .waitFor();
  assert.strictEqual(
    await frame.getByText('Showing the process with').count(),
    0,
    'Time lists what is tried in the panel',
  );
  assert.strictEqual(
    await frame.getByRole('button', { name: 'Try a change', exact: true }).count(),
    1,
    'beside the panel',
  );

  // at 1100 px the names are beside the bars, which have the room
  const wide = await layout();
  assert.ok(wide.nameRight <= wide.trackLeft, 'the names are beside the bars');
  assert.ok(wide.trackWidth >= 600, `the bars have ${wide.trackWidth} px`);
  assert.strictEqual(wide.sideways, false, 'and nothing scrolls sideways');

  // another case, another timeline
  await picker.selectOption({ label: 'As documented' });
  await until(
    async () => (await text(headline)) === 'Send training list waits for steps it may not need',
    'the other case is shown',
  );
  assert.strictEqual(await text(took), 'Took 11.2 days');
  assert.strictEqual(await bars.count(), 8);
  assert.strictEqual(await rows.count(), 4, 'four steps could start with the request, each saving the same');
  assert.strictEqual(
    await text(rows.first()),
    'Send training list waits for steps it may not need Send training list starts after 1.2 days. If it doesn’t need what comes before it, it could start right after Request onboarding. −3 days Start it sooner',
  );
  await picker.selectOption({ label: 'With stale docs' });
  await until(async () => (await bars.count()) === 12, 'and back');

  // the same facts as a table
  await click(frame.getByRole('button', { name: 'Show as a table' }));
  await chart.waitFor({ state: 'detached' });
  const facts = frame.locator('table', { has: frame.locator('caption') });
  assert.deepStrictEqual(await texts(facts.locator('thead th')), [
    'Step',
    'Who',
    'Visit',
    'Starts after',
    'Finishes after',
    'Took',
  ]);
  assert.strictEqual(await facts.locator('tbody tr').count(), 12);
  assert.deepStrictEqual(await texts(facts.locator('tbody tr').nth(3).locator('th, td')), [
    'Create account',
    'IT service desk',
    'Going round again',
    '2 days 4 h',
    '3 days 4 h',
    '1 day',
  ]);
  assert.strictEqual(await saving.count(), 1, 'with the hold-ups still under it');
  await click(frame.getByRole('button', { name: 'Show as a chart' }));
  await chart.waitFor();

  // a change being tried is in the panel, and the total says what the case took before
  await click(frame.getByRole('button', { name: 'Try a change', exact: true }));
  await panel.waitFor();
  await tryOff('Create account → Answer missing details, after Details missing');
  await until(async () => (await tries.count()) === 1, 'the path is turned off');
  await until(
    async () => (await text(took)) === 'Took 14.3 days, was 15.2 days',
    'the path off takes the time it cost',
  );
  assert.strictEqual(await bars.count(), 10, 'and the timeline is the process with it: no second go at the account');
  await tryOff('Training on portal A → Find the right training link, after Link is stale');
  await until(async () => (await tries.count()) === 2, 'the other path is turned off');
  await until(async () => (await text(took)) === 'Took 11.2 days, was 15.2 days', 'the total says what it was');
  assert.strictEqual(await text(headline), 'Send training list waits for steps it may not need');
  assert.strictEqual(await bars.count(), 8, 'and no second go at the link');
  assert.strictEqual((await names()).length, 8);
  assert.strictEqual(await frame.getByText('Showing the process with').count(), 0);
  await click(tab('Walk through'));
  await frame.getByText('Showing the process with the 2 changes you’re trying.').waitFor();
  await click(tab('Time'));
  await headline.waitFor();
  // with both cases taking the same, the one first in the list is shown
  await picker.selectOption({ label: 'With stale docs' });
  await until(
    async () => (await text(took)) === 'Took 11.2 days, was 15.2 days',
    'the change is kept as the person moves between the views',
  );
  await click(tries.nth(1).getByRole('button', { name: /^Undo/ }));
  await click(tries.nth(0).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await text(took)) === 'Took 15.2 days', 'undone, the total is as it was');

  // a case that stops short of an end says where, and keeps its timeline without the list
  await tryOff('Request onboarding → Create account');
  await until(async () => (await tries.count()) === 1, 'the first path is turned off');
  await until(
    async () => (await text(headline)) === 'Stops short of an end: nothing leads on from Request onboarding',
    'the case stops',
  );
  assert.deepStrictEqual(await names(), ['Request onboarding Host manager']);
  assert.strictEqual(await bars.count(), 1);
  assert.strictEqual(await saving.count(), 0, 'and there is no list');
  await click(tries.nth(0).getByRole('button', { name: /^Undo/ }));
  await until(async () => (await saving.count()) === 1, 'undone, the list is back');

  // at 375 px every tab is in view and the names go above their bars, which keep the width
  await widthTo(375);
  await headline.waitFor();
  assert.deepStrictEqual(await tabsInView(), [true, true, true, true, true, true], 'all six tabs are in view');
  const narrow = await layout();
  assert.ok(narrow.nameBottom <= narrow.trackTop + 1, 'the names are above their bars');
  assert.ok(narrow.trackWidth >= 280, `the bars have ${narrow.trackWidth} px, not squeezed by the names`);
  assert.strictEqual(narrow.sideways, false, 'and nothing scrolls sideways');
  assert.ok((await bars.first().evaluate(b => b.getBoundingClientRect().width)) >= 3, 'the shortest bar shows');

  // a visit far shorter than a pixel of the chart is still a bar
  await widthTo(WIDE);
  await open('Expense', fixture('expense'), 'Expense approval');
  await widthTo(WIDE);
  await click(tab('Time'));
  await headline.waitFor();
  assert.strictEqual(await text(headline), 'Manager approves took 4 days, not its usual 1 day');
  assert.strictEqual(await picker.inputValue(), 'away', 'the case that takes longest comes first');
  assert.ok((await bars.first().evaluate(b => b.getBoundingClientRect().width)) >= 3, 'the 6 minutes of 6 days show');
  await quiet(page, { motion: false });
  assert.deepStrictEqual(l.errors, []);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PROCESS TIME OK');
