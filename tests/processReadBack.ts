// Before a process prototype's first simulation, its Simulate tab reads back how the board was read: on the AI pilot ideas
// flow at 1100 px and at a phone's 375, the order of the main path, who does each step and each decision in the words the
// kit makes of the flow, with the cards it came from, and nothing run yet. Yes to each is kept in the prototype's
// checks/read-back.json, and once all have one Simulate runs. A build that changes one decision asks again for that one
// only. Not right puts the reading in Myra's chat with her line, and Run anyway runs it with a mark that says how many it
// ran without, whose Check them asks again. A flow with no volume asks nothing and says what it lacks. Screenshots go in
// the folder SIM_SHOTS names.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { readBackOf, uncheckedLine } from '../src/kit/process/views/readBack.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { fromWords } from '../src/kit/process/views/simFrom.ts';
import { emptyOf, sayOf } from '../src/kit/process/views/simWords.ts';
import { cardNamesOf, flowCardIds } from '../src/shared/flowCards.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { pilotCards } from './support/simCards.ts';
import type { Raw } from './support/simFlow.ts';
import { flowText } from './support/simPanel.ts';
import { pilotsRaw } from './support/simPilots.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, text, texts, tab, click, until, panel, headline } = w;
const c = checks();

const TITLE = 'Check how the board was read';
const asked = panel.locator('section li');
const askedWords = () => texts(asked.locator('p:first-child'));
const yes = (i: number) => asked.nth(i).getByRole('button', { name: 'Yes' });
const notRight = (i: number) => asked.nth(i).getByRole('button', { name: 'Not right' });
const unchecked = panel.locator('p.bg-amber-50');
// the prototype's file of readings said to be right, beside its flow
const keptIn = (flowFile: string): string[] => {
  const file = path.join(path.dirname(flowFile), '..', 'checks', 'read-back.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).yes : [];
};
const chat = () => page.inputValue('#mcInput');

// the pilots flow with how often a choice at a step is made changed, as a build that changes one decision writes it; the
// shares used keep the path's order, since one that ends a typical idea sooner (25% declined at the assessment) changes that
// reading too
function withShare(step: string, choice: string, of: number): Raw {
  const flow = pilotsRaw();
  const moves = flow.moves;
  assert.ok(Array.isArray(moves));
  flow.moves = moves.map((m: Raw) => (m.from === step && m.choice === choice ? { ...m, share: { of } } : m));
  return flow;
}
const keysOf = (flow: Flow) => readBackOf(flow).map(r => r.key);
// the words of the decision a flow has after a step
const decisionAfter = (flow: Flow, step: string): string =>
  readBackOf(flow).find(r => r.kind === 'decision' && r.words.startsWith(`After “${step}”,`))?.words ?? '';

try {
  await w.start();
  const pilots = readFlow(pilotsRaw());
  const readings = readBackOf(pilots);
  const cards = pilotCards();
  const board = await w.open(pilotsRaw(), 'AI pilot ideas', cards, true);
  await w.widthTo(WIDE);
  await w.watch();
  await click(tab('Simulate'));

  await c.check(
    'a first Simulate reads back each decision, with where it came from, and runs nothing yet',
    async () => {
      await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
      assert.deepStrictEqual(
        await askedWords(),
        readings.map(r => r.words),
      );
      const names = cardNamesOf(cards, flowCardIds(pilotsRaw()));
      assert.deepStrictEqual(
        await texts(asked.locator('span')),
        readings.map(r => fromWords(pilots, r.cards, names)),
      );
      assert.deepStrictEqual(await texts(headline), [TITLE], 'no figures');
      assert.strictEqual((await w.seenNow()).loading, 0, 'and no runs are worked out');
      assert.deepStrictEqual(await texts(panel.locator('section h3')), ['Order', 'Who does what', 'Decisions']);
      assert.strictEqual(await text(panel.locator('span.mr-auto').last()), '0 of 9 said to be right.');
      assert.deepStrictEqual(keptIn(board.flowFile), [], 'nothing is kept before a yes');
      await w.shot('read-back-1100');
      await w.widthTo(PHONE);
      assert.strictEqual(await w.sideways(), false, 'nothing is wider than a phone');
      assert.deepStrictEqual(await w.outside(), []);
      await w.shot('read-back-375');
      await w.widthTo(WIDE);
    },
  );

  await c.check('a yes to each is kept in the prototype’s file, and once all have one Simulate runs', async () => {
    await click(yes(0));
    await until(async () => keptIn(board.flowFile).length === 1, 'the first yes is kept');
    assert.deepStrictEqual(keptIn(board.flowFile), [readings[0]?.key]);
    assert.strictEqual(await yes(0).getAttribute('aria-pressed'), 'true');
    assert.strictEqual(await text(panel.locator('span.mr-auto').last()), '1 of 9 said to be right.');
    assert.strictEqual(await text(headline), TITLE, 'it still asks');
    for (let i = 1; i < readings.length; i++) await click(yes(i));
    await w.expectPage(w.given, 'yes to all');
    await until(async () => keptIn(board.flowFile).length === readings.length, 'every yes is kept');
    assert.deepStrictEqual(keptIn(board.flowFile), keysOf(pilots).toSorted());
    assert.strictEqual(await unchecked.count(), 0, 'and it is not marked unchecked');
  });

  const assess = withShare('assessment', 'Decline', 0.2);
  await c.check('a build that changes one decision asks again for that one only', async () => {
    fs.writeFileSync(board.flowFile, flowText(assess));
    await w.rebuild('AI pilot ideas');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
    const changed = decisionAfter(readFlow(assess), 'Assess the pilot');
    // the yes kept for the other readings reaches the page as it starts
    await until(async () => (await askedWords()).length === 1, 'only one is asked');
    assert.deepStrictEqual(await askedWords(), [changed], 'only Assess the pilot, whose share changed');
    assert.match(changed, /Decline \(20% of ideas, a guess\)/);
    assert.strictEqual(
      await text(panel.locator('h2 + p')),
      'Myra read these from the board when she built the process. The other 8 read as they did when you said they were right, so they aren’t asked again. Simulate runs once you’ve said each one is right.',
    );
    await click(yes(0));
    await w.expectPage(need(doneAll(readFlow(assess))), 'yes to the changed one');
    assert.deepStrictEqual(keptIn(board.flowFile), keysOf(readFlow(assess)).toSorted(), 'the old key goes');
  });

  await c.check('Not right puts the reading in Myra’s chat, with her line, and keeps no yes', async () => {
    const both = withShare('assessment', 'Decline', 0.2);
    const moves = both.moves;
    assert.ok(Array.isArray(moves));
    both.moves = moves.map((m: Raw) =>
      m.from === 'triage' && m.choice === 'Decline' ? { ...m, share: { of: 0.22 } } : m,
    );
    fs.writeFileSync(board.flowFile, flowText(both));
    await w.rebuild('AI pilot ideas');
    await click(tab('Simulate'));
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
    const triage = decisionAfter(readFlow(both), 'Triage the idea');
    await until(async () => (await askedWords()).length === 1, 'only the changed one is asked');
    assert.deepStrictEqual(await askedWords(), [triage]);
    const before = keptIn(board.flowFile);
    await click(notRight(0));
    const note = `This reading of the board isn’t right: ‘${triage}’ It should be `;
    await until(async () => (await chat()) === note, 'the reading is in Myra’s chat for the person to finish');
    const said = await page.evaluate(() => window.__fenmyr.said().map(m => m.text));
    assert.ok(said.includes('Tell me what it should be, and I’ll change it in the next build.'), 'with her line');
    assert.strictEqual(await notRight(0).getAttribute('aria-pressed'), 'true');
    assert.strictEqual(await yes(0).getAttribute('aria-pressed'), 'false');
    assert.strictEqual(await text(asked.locator('p').last()), 'In Myra’s chat, for you to say what it should be.');
    assert.deepStrictEqual(keptIn(board.flowFile), before, 'no yes is kept for it');
    await w.shot('read-back-not-right-1100');
    await page.fill('#mcInput', '');
  });

  await c.check('Run anyway runs it, marked with how many it ran without, and Check them asks again', async () => {
    await click(frame.getByRole('button', { name: 'Run anyway' }));
    const done = need(doneAll(readFlow(JSON.parse(fs.readFileSync(board.flowFile, 'utf8')))));
    await headline.filter({ hasText: sayOf(done).headline }).waitFor({ timeout: 30000 });
    assert.strictEqual(await text(unchecked), `${uncheckedLine(1, 9)} Check them`);
    await w.shot('read-back-unchecked-1100');
    await click(unchecked.getByRole('button', { name: 'Check them' }));
    await frame.getByRole('heading', { level: 2, name: TITLE }).waitFor();
    assert.strictEqual((await askedWords()).length, 1, 'the one still without a yes');
  });

  await c.check('a flow with no volume asks nothing, and says what it lacks', async () => {
    await w.open(raw('expense'), 'Expense approval', [], true);
    await click(tab('Simulate'));
    const empty = need(emptyOf(readFlow(raw('expense'))));
    await headline.filter({ hasText: empty.headline }).waitFor();
    assert.strictEqual(await asked.count(), 0);
  });
} finally {
  await w.close();
}
c.done();
console.log('PROCESS READ BACK OK');
