// A person's own case in a process prototype's preview, on the AI pilot ideas flow: added under the builder's cases in
// Cases with the end they expect, it shows as expected and is kept in the prototype's checks/cases.json. A build that
// misreads a wire (Decline at Assess the pilot carries on to the security review) makes it not as expected, with where it
// ended, and Simulate says so above its figures with the way to it. Send to Myra puts the case in her chat with her line,
// and the case is still there after the board is opened again. At 1100 px and a phone's 375; screenshots go in the folder
// SIM_SHOTS names.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import type { Raw } from './support/simFlow.ts';
import { flowText } from './support/simPanel.ts';
import { pilotsRaw } from './support/simPilots.ts';
import { PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, text, texts, tab, click, until, panel } = w;
const c = checks();

const NAME = 'Declined at assessment';
const yours = frame.locator('section[aria-labelledby="own-cases"]');
const items = yours.locator('ul > li');
const editor = yours.locator('section[aria-label^="Change "]');
const verdict = () => text(items.first().locator('div > span'));
const doubt = panel.locator('p.bg-red-50');
const chat = () => page.inputValue('#mcInput');
// the prototype's file of the person's own cases, beside its flow
const keptIn = (flowFile: string): Raw[] => {
  const file = path.join(path.dirname(flowFile), '..', 'checks', 'cases.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).cases : [];
};

// the pilots flow as a build that read Decline at Assess the pilot as a wire on to the security review writes it
function misread(): Raw {
  const flow = pilotsRaw();
  const moves = flow.moves;
  assert.ok(Array.isArray(moves));
  flow.moves = moves.map((m: Raw) => (m.id === 'assess-decline' ? { ...m, to: ['security'] } : m));
  return flow;
}

try {
  await w.start();
  const board = await w.open(pilotsRaw(), 'AI pilot ideas');
  await w.widthTo(WIDE);
  await click(tab('Cases'));

  await c.check('an own case is added with the end the person expects, shows as expected and is kept', async () => {
    assert.deepStrictEqual(await texts(yours.locator('h2')), ['Your own cases']);
    assert.strictEqual(await items.count(), 0, 'none before one is added');
    await click(yours.getByRole('button', { name: 'Add your own case' }));
    await editor.waitFor();
    assert.strictEqual(await verdict(), 'Choose the end you expect it to reach.');
    await editor.getByLabel('Name').fill(NAME);
    await editor.getByLabel('Triage the idea', { exact: true }).selectOption('Pass on');
    await editor.getByLabel('Assess the pilot', { exact: true }).selectOption('Decline');
    await editor.getByLabel('The end you expect').selectOption({ label: 'Idea declined' });
    await until(async () => (await verdict()) === 'As expected: ended at Idea declined.', 'it shows as expected');
    assert.strictEqual(await text(items.first().locator('button').first()), NAME);
    assert.strictEqual(await text(items.first().locator('> span').first()), 'Path: Triage the idea → Assess the pilot');
    assert.strictEqual(await items.first().getByRole('button', { name: 'Send to Myra' }).count(), 0);
    await until(async () => keptIn(board.flowFile)[0]?.name === NAME, 'the case is kept in checks/cases.json');
    assert.deepStrictEqual(keptIn(board.flowFile), [
      {
        id: 'own-1',
        name: NAME,
        values: {},
        choices: { triage: ['Pass on'], assessment: ['Decline'] },
        takes: {},
        cards: [],
        expect: { end: 'declined', name: 'Idea declined' },
        keepsRules: false,
      },
    ]);
    await w.shot('own-cases-editor-1100');
    await click(editor.getByRole('button', { name: 'Done' }));
    await editor.waitFor({ state: 'detached' });
    await w.shot('own-cases-as-expected-1100');
    await w.widthTo(PHONE);
    assert.strictEqual(await w.sideways(), false, 'nothing is wider than a phone');
    await w.shot('own-cases-as-expected-375');
    await w.widthTo(WIDE);
  });

  await c.check('a build that misreads a wire makes it not as expected, and Simulate says so', async () => {
    fs.writeFileSync(board.flowFile, flowText(misread()));
    await w.rebuild('AI pilot ideas');
    await click(tab('Cases'));
    await until(
      async () => (await verdict()) === 'Not as expected: ended at Pilot approved, you expected Idea declined.',
      'it shows not as expected',
    );
    assert.strictEqual(
      await text(items.first().locator('> span').first()),
      'Path: Triage the idea → Assess the pilot → Review its security → Review it for legal → Decide at the board',
    );
    assert.deepStrictEqual(keptIn(board.flowFile)[0]?.expect, { end: 'declined', name: 'Idea declined' }, 'as it was');
    await w.shot('own-cases-not-as-expected-1100');
    await w.widthTo(PHONE);
    assert.strictEqual(await w.sideways(), false);
    await w.shot('own-cases-not-as-expected-375');
    await w.widthTo(WIDE);

    await click(tab('Simulate'));
    await doubt.waitFor({ timeout: 30000 });
    assert.strictEqual(
      await text(doubt),
      'Your own case doesn’t go as you expect, so the board may have been misread. See your cases',
    );
    await w.headline.first().waitFor({ timeout: 30000 });
    await w.busy.waitFor({ state: 'detached', timeout: 30000 });
    await w.shot('own-cases-simulate-1100');
    await w.widthTo(PHONE);
    assert.strictEqual(await w.sideways(), false);
    await w.shot('own-cases-simulate-375');
    await w.widthTo(WIDE);
    await click(doubt.getByRole('button', { name: 'See your cases' }));
    await until(
      async () => (await tab('Cases').getAttribute('aria-selected')) === 'true',
      'See your cases opens Cases',
    );
    await until(
      () => frame.locator('#own-cases').evaluate(el => el === document.activeElement),
      'with the keyboard on the own cases',
    );
  });

  await c.check('Send to Myra puts the case in her chat, with her line', async () => {
    await page.fill('#mcInput', 'Also:');
    await click(items.first().getByRole('button', { name: 'Send to Myra' }));
    const note =
      'Also: My case ‘Declined at assessment’ (Triage team: Pass on; Assessment team: Decline) ends at Pilot approved, but I expect it to end at Idea declined. It goes Triage the idea → Assess the pilot → Review its security → Review it for legal → Decide at the board.';
    await until(async () => (await chat()) === note, 'the case is in Myra’s chat after what was typed');
    const said = await page.evaluate(() => window.__fenmyr.said().map(m => m.text));
    assert.ok(said.includes('Send it, and I’ll look again at how I read the cards this case passes.'), 'with her line');
    assert.strictEqual(await text(items.first().locator('.text-xs')), 'In Myra’s chat, for you to send.');
    await page.fill('#mcInput', '');
  });

  await c.check('the case is still there when the board is opened again', async () => {
    await w.open(raw('expense'), 'Expense approval');
    await w.reopen(board.board, 'AI pilot ideas');
    await click(tab('Cases'));
    await until(async () => (await items.count()) === 1, 'the case comes from the file');
    assert.strictEqual(await text(items.first().locator('button').first()), NAME);
    assert.strictEqual(await verdict(), 'Not as expected: ended at Pilot approved, you expected Idea declined.');
  });
} finally {
  await w.close();
}
c.done();
console.log('PROCESS OWN CASES OK');
