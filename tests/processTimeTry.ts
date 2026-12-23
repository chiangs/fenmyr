// What would save the most, tried from the Time tab of a process prototype's preview: each row has a button that makes the
// very change its days were worked out with, so the total falls by the days shown and the row goes. On the client onboarding
// flow with the cards its parts would come from, and a stand-in Myra. The order for the hardware, started with the request,
// saves the most, so Start it sooner on Order hardware (15.2 days to 14.2) comes first, and then Turn this path
// off on Details missing (10.2) take the rows away, move focus to the headline and say the new total once;
// Undo brings each row back and says nothing. The Start a step sooner form is used by the keyboard alone and says what it
// will do. On a phone the button sits under the words, and no column is squeezed. Put these on the board sends Myra what to
// draw, and her answer takes a wire off and draws two; one Undo puts them back.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Locator } from 'playwright';
import { buildStandIn } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { flowCards } from './support/flowCards.ts';
import { launch } from './support/launch.ts';
import { buildFlow, freshRepo } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-time-try-');
const data = path.join(work, 'data');
fs.mkdirSync(path.join(data, 'fenmyr'), { recursive: true });
fs.writeFileSync(
  path.join(data, 'fenmyr', 'folders.json'),
  JSON.stringify({
    projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
    folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
    order: {},
  }),
);
const l = await launch({ claude: true, data });
const standIn = buildStandIn(l);
const { page } = l;
const frame = page.frameLocator('#pr-preview iframe');
const c = checks();

const texts = (where: Locator) => where.allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' ').trim()));
const text = async (where: Locator) => (await texts(where))[0] ?? '';
const click = (where: Locator) => where.dispatchEvent('click');
const until = async (check: () => Promise<boolean>, what: string) => {
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    await quiet(page, { motion: false });
  }
  assert.fail(what);
};
const tab = (name: string) => frame.getByRole('tab', { name, exact: true });
const headline = frame.locator('[role="tabpanel"] h2');
const took = frame.locator('[role="tabpanel"] p', { hasText: /^Took / });
const told = frame.locator('[role="tabpanel"] [role="status"]');
const rows = frame.locator('tbody tr');
const panel = frame.locator('aside[aria-label="Try a change"]');
const tries = panel.locator('ol > li');
const picker = frame.getByLabel('Case', { exact: true });
const HARDWARE = 'Start it sooner: Order hardware';
const DETAILS = 'Turn this path off: Create account to Answer missing details';
const buttonFor = (name: string) => frame.getByRole('button', { name, exact: true });
const focusedIsHeadline = () => headline.evaluate(h => h === document.activeElement);
// the buttons a person can see: a row has one beside its days and one under its words, and only one of them shows at a width
const names = async () =>
  (await rows.locator('button:visible').evaluateAll(all => all.map(b => b.ariaLabel ?? ''))).filter(Boolean);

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
  await until(
    async () => Math.abs((await frame.locator('body').evaluate(() => window.innerWidth)) - target) <= 1,
    `the page inside the preview is not ${target} px wide`,
  );
};

const { json, cards, wires } = flowCards('onboarding');
const wiresNow = () =>
  page.evaluate(() =>
    window.__fenmyr
      .curBoard()
      .wires.map(w => `${w.a}>${w.b}${w.kind ? `:${w.kind}` : ''}${w.label ? ` “${w.label}”` : ''}`)
      .toSorted(),
  );
const asWires = (list: typeof wires) =>
  list.map(w => `${w.a}>${w.b}${w.kind ? `:${w.kind}` : ''}${w.label ? ` “${w.label}”` : ''}`).toSorted();

try {
  const dir = await page.evaluate(
    async ({ repo, cards, wires }) => {
      const proto = await window.Fenmyr.protoCreate({
        root: repo,
        name: 'Onboarding',
        stack: 'react',
        kind: 'process',
      });
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Onboarding',
        folder: 'pf',
        kind: 'prototype',
        proto: { ...proto, device: 'desktop' },
        cards,
        wires,
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('pb');
      return proto.dir;
    },
    { repo, cards, wires },
  );
  await buildFlow(page, repo, dir, json, 'Client onboarding');
  await widthTo(1100);
  await click(tab('Time'));
  await headline.waitFor();
  await picker.selectOption({ label: 'With stale docs' });
  await until(async () => (await text(took)) === 'Took 15.2 days', 'the longest case is shown');

  await c.check('each row of what would save the most has a button that says which path or step', async () => {
    assert.deepStrictEqual(
      await names(),
      [
        HARDWARE,
        DETAILS,
        'Start it sooner: Send training list',
        'Turn this path off: Training on portal A to Find the right training link',
        'Start it sooner: Create account for portal B',
      ],
      'the order for the hardware first, which saves a day, and then the four that save 20 hours each',
    );
    assert.deepStrictEqual(await texts(rows.locator('button:visible')), [
      'Start it sooner',
      'Turn this path off',
      'Start it sooner',
      'Turn this path off',
      'Start it sooner',
    ]);
    assert.strictEqual(await told.count(), 1, 'one place for the new total to be said');
    assert.strictEqual(await text(told), '', 'and it says nothing before anything is tried');
  });

  await c.check('Start it sooner tries the step and the case takes the days the row said less', async () => {
    await click(buttonFor(HARDWARE));
    await until(async () => (await text(took)) === 'Took 14.2 days, was 15.2 days', 'the new total is shown');
    assert.deepStrictEqual(await texts(tries.locator('b')), ['Start Order hardware right after Request onboarding']);
    assert.ok(!(await names()).includes(HARDWARE), 'its row has gone');
    assert.deepStrictEqual(
      await names(),
      [
        DETAILS,
        'Turn this path off: Training on portal A to Find the right training link',
        'Start it sooner: Send training list',
        'Start it sooner: Create account for portal B',
        'Start it sooner: Training on portal B',
      ],
      'and the next savings are there, worked out on what was tried, a button of each kind',
    );
    assert.deepStrictEqual(await texts(rows.locator('button:visible')), [
      'Turn this path off',
      'Turn this path off',
      'Start it sooner',
      'Start it sooner',
      'Start it sooner',
    ]);
    assert.strictEqual(await text(rows.first().locator('td').nth(1)), '−4 days');
  });

  await c.check('focus goes to the headline and the new total is said once', async () => {
    assert.ok(await focusedIsHeadline(), 'the button went with its row, so focus is on the headline');
    assert.strictEqual(await text(told), 'Took 14.2 days, was 15.2 days');
    assert.strictEqual(await told.getAttribute('aria-live'), null, 'a status, which a reader says once and politely');
  });

  await c.check('Turn this path off takes Details missing off and the case falls to 10.2 days', async () => {
    await click(buttonFor(DETAILS));
    await until(async () => (await text(took)) === 'Took 10.2 days, was 15.2 days', 'the next total is shown');
    assert.deepStrictEqual(await texts(tries.locator('b')), [
      'Start Order hardware right after Request onboarding',
      'No path from Create account to Answer missing details',
    ]);
    assert.ok(await focusedIsHeadline());
    assert.strictEqual(await text(told), 'Took 10.2 days, was 15.2 days');
    assert.ok(!(await names()).includes(DETAILS));
  });

  await c.check('Undo brings the row back and the total with it, and says nothing', async () => {
    await click(tries.nth(1).getByRole('button', { name: /^Undo/ }));
    await until(async () => (await text(took)) === 'Took 14.2 days, was 15.2 days', 'the total is back to 14.2 days');
    assert.strictEqual((await names())[0], DETAILS, 'its row is first again');
    assert.strictEqual(await text(told), '', 'undoing is not announced');
    await click(tries.nth(0).getByRole('button', { name: /^Undo/ }));
    await until(async () => (await text(took)) === 'Took 15.2 days', 'and the whole case is as it was');
    assert.deepStrictEqual(await names(), [
      HARDWARE,
      DETAILS,
      'Start it sooner: Send training list',
      'Turn this path off: Training on portal A to Find the right training link',
      'Start it sooner: Create account for portal B',
    ]);
    assert.strictEqual(await tries.count(), 0);
  });

  await c.check('the form is used by the keyboard alone, and says what will happen', async () => {
    const opener = frame.getByRole('button', { name: 'Try a change', exact: true });
    await opener.focus();
    await page.keyboard.press('Enter');
    await panel.waitFor();
    assert.ok(await panel.evaluate(p => p.contains(document.activeElement)), 'the keyboard is in the panel it opened');
    const kind = panel.getByRole('button', { name: 'Start a step sooner' });
    for (let i = 0; i < 12 && !(await kind.evaluate(b => b === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    assert.ok(await kind.evaluate(b => b === document.activeElement), 'Tab reaches Start a step sooner');
    await page.keyboard.press('Enter');
    const form = frame.getByRole('form', { name: 'Start a step sooner' });
    await form.waitFor();
    const step = form.getByLabel('Step to start sooner');
    const after = form.getByLabel('Right after');
    // Tab on from the button until the first field has it: the buttons for the other changes come between
    for (let i = 0; i < 12 && !(await step.evaluate(s => s === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    assert.ok(await step.evaluate(s => s === document.activeElement), 'Tab reaches the step');
    assert.deepStrictEqual(await texts(step.locator('option')), [
      'Send training list · Host manager',
      'Create account for portal B · IT service desk',
      'Training on portal B · Client',
      'Order hardware · Hardware team',
      'Answer missing details · Host manager',
      'Find the right training link · Host manager',
      'Switch on access · IT service desk',
    ]);
    await page.keyboard.type('Order');
    assert.strictEqual(await step.inputValue(), 'hardware', 'typing a name picks it');
    assert.deepStrictEqual(await after.locator('option').evaluateAll(all => all.map(o => o.getAttribute('value'))), [
      'request',
      'account',
      'list',
      'portal-a',
      'account-b',
    ]);
    const words = form.locator('p');
    await until(
      async () => (await text(words)) === 'It runs alongside Create account. Switch on access waits for both.',
      'it says what runs beside what, and what waits for both',
    );
    await page.keyboard.press('Tab');
    assert.ok(await after.evaluate(s => s === document.activeElement), 'Tab goes on to Right after');
    await page.keyboard.press('Tab');
    assert.strictEqual(
      await form.evaluate(() => document.activeElement?.textContent ?? ''),
      'Try this',
      'and then to the button',
    );
    await page.keyboard.press('Enter');
    await form.waitFor({ state: 'detached' });
    await until(
      async () => (await text(took)) === 'Took 14.2 days, was 15.2 days',
      'the same change as the button made',
    );
    assert.strictEqual(await text(told), '', 'a form is not announced: the person made it');
  });

  await c.check('on a phone the button goes under the words and no column is squeezed', async () => {
    await widthTo(375);
    const where = await rows.first().evaluate(row => {
      const [cell, cells] = [row.querySelector('th'), [...row.querySelectorAll('td')]];
      const button = row.querySelector('button:not(td button)') ?? row.querySelector('div button');
      const happened = cells[0]?.getBoundingClientRect();
      const b = button?.getBoundingClientRect();
      const page = document.documentElement;
      return {
        shown: !!b && b.width > 0,
        under: !!b && !!happened && b.top >= happened.top + 20,
        inside: !!b && !!happened && b.left >= happened.left - 1 && b.right <= happened.right + 1,
        sideways: page.scrollWidth > page.clientWidth,
        heads: [...document.querySelectorAll('thead th')].filter(h => h.getBoundingClientRect().width > 0).length,
        wide: cell?.getBoundingClientRect().width ?? 0,
      };
    });
    assert.ok(where.shown, 'the button is there');
    assert.ok(where.under && where.inside, `it sits under the words, inside their column: ${JSON.stringify(where)}`);
    assert.strictEqual(where.heads, 3, 'three columns, not a fourth');
    assert.ok(!where.sideways, 'nothing makes the page wider than the phone');
    await click(buttonFor(DETAILS));
    await until(async () => (await text(took)) === 'Took 10.2 days, was 15.2 days', 'a phone presses it too');
    assert.ok(await focusedIsHeadline());
    assert.strictEqual(await text(told), 'Took 10.2 days, was 15.2 days');
    await widthTo(1100);
  });

  await c.check('Put these on the board sends Myra what to draw, and one Undo takes her answer back', async () => {
    const was = await wiresNow();
    assert.deepStrictEqual(was, asWires(wires));
    standIn.answer({
      say: 'I’ve drawn them.',
      disconnect: [
        ['portal-b', 'hardware'],
        ['account', 'details'],
      ],
      connect: [
        { a: 'request', b: 'hardware', kind: 'flow' },
        { a: 'portal-b', b: 'access', kind: 'flow' },
      ],
    });
    await click(panel.getByRole('button', { name: 'Put these on the board' }));
    await until(async () => standIn.asks().length === 1, 'she is asked');
    const [prompt = ''] = standIn.asks();
    assert.match(
      prompt,
      /The person asked you: Put these on the board: Start Order hardware right after Request onboarding; /,
    );
    assert.match(
      prompt,
      /1\. Start Order hardware right after Request onboarding \(Started after Training on portal B\)\. From the cards: request, hardware, portal-b, account, access\. Draw it: a Flow wire from Request onboarding \(card request\) to Order hardware \(card hardware\); take off the wire from Training on portal B \(card portal-b\) to Order hardware \(card hardware\) and draw a Flow wire from Training on portal B \(card portal-b\) to Switch on access \(card access\) in its place; Switch on access then waits for Order hardware and Training on portal B\./,
    );
    assert.match(
      prompt,
      /2\. No path from Create account to Answer missing details \(Was taken on Details missing\)\. From the cards: account, details\. Draw it: take off the wire from Create account \(card account\) to Answer missing details \(card details\); nothing else reaches Answer missing details \(card details\), so take that card off too \(removing a card waits for their yes\)\./,
    );
    assert.match(
      prompt,
      /taken off with "disconnect": \[\["card id it starts at", "card id it ends at"\]\], which leaves both cards/,
    );
    assert.match(
      prompt,
      /"disconnect": \[\["card id the wire starts at", "card id it ends at: takes off that wire/,
      'her reply format has it',
    );
    await until(async () => (await wiresNow()).includes('request>hardware:flow'), 'her answer lands');
    const now = await wiresNow();
    assert.ok(!now.includes('portal-b>hardware:flow'), 'the wire to Order hardware is off');
    assert.ok(!now.some(w => w.startsWith('account>details')), 'and the one to Answer missing details');
    assert.ok(now.includes('details>account:flow'), 'but not the one back, which goes with its card, after a yes');
    assert.ok(now.includes('portal-b>access:flow'), 'and the two she drew are there');
    assert.strictEqual(now.length, was.length, 'two off and two on');
    const said = page.locator('#mcList .mc-msg', { hasText: 'I’ve drawn them.' }).locator('.m-summary li');
    assert.deepStrictEqual(await texts(said), ['+ 2 wires', '− 2 wires taken off'], 'and her line says what she did');
    const cardsNow = await page.evaluate(() => window.__fenmyr.curBoard().cards.length);
    assert.strictEqual(cardsNow, cards.length, 'no card went with a wire');
    const reply = page.locator('#mcList .mc-msg', { hasText: 'I’ve drawn them.' });
    await reply.locator('.m-acts button', { hasText: 'Undo' }).click();
    await until(async () => (await wiresNow()).join('|') === was.join('|'), 'one Undo puts every wire back');
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('PROCESS TIME TRY OK');
