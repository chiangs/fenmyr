// A process prototype's Simulate tab says which of its guesses could change the result, and takes them to the people who
// know as questions on the board. On the AI pilot ideas flow at 1100 px and at a phone's 375: the guesses are tried lower and
// higher once the result is shown and never while it is worked out again, a few runs at a time so the page is held up for a
// small part of them; the panel marks Triage's and the assessment's share of Decline, the biggest first, then the three
// biggest together each way, and the line by the headline names the one that moves the result most. The button puts them and
// the other guesses on the board as one checklist, "Questions about the numbers", marked as questions so a build is sent none
// of it, in one Undo, and a second press makes no second card even when the person has added answers to it. Frames that send
// guesses Fenmyr can't read, too many or too long ones, put nothing on the board and say why in the preview's log, and more
// than 12 put the first 12 and say so. SIM_SHOTS names a folder for screenshots.
import assert from 'node:assert';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { effectLine, jointLine, matterLine } from '../src/kit/process/views/guessWords.ts';
import { aboutOf, buildBriefs } from '../src/web/proto/brief.ts';
import { checks } from './support/checks.ts';
import { guessWorld, TITLE } from './support/guessWorld.ts';
import { quiet } from './support/settled.ts';
import { pilotCards } from './support/simCards.ts';
import { panelOf } from './support/simPanel.ts';
import { pilotsRaw } from './support/simPilots.ts';
import { need, PHONE, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { page, frame, text, texts, tab, click, until, assumes, headline, panel, control } = w;
const c = checks();
const { row } = panelOf(w);
const { current, made, chat, logs, frameSays, setSize, undo, watchTrying, seenTrying } = guessWorld(w);

const MARKED = 'Could change the result';
const GROUP = frame.getByRole('list', { name: 'Guesses that could change the result' });
const HEADING = frame.getByRole('heading', { name: `${MARKED}, biggest first` });
const TRYING = frame.getByText('Trying each guess lower and higher…');
const button = frame.getByRole('button', { name: 'Put the guesses on the board' });
const LINE = 'I’ve put 9 questions about the numbers on the board, the guesses that could change the result first.';
const TIME = 'Idea owner: how long does “Add the missing detail” take? Simulate guesses 2 days.';
const ENDS = 'take at the quickest and the slowest? Simulate guesses';
const SPREADS = [
  ['Idea owner', 'Add the missing detail', '1.1 to 3.7 days'],
  ['Assessment team', 'Assess the pilot', '4.4 to 14.7 hours'],
  ['Security', 'Review its security', '8.7 to 29.3 hours'],
  ['Governance board', 'Decide at the board', '1.1 to 3.7 hours'],
  ['Triage team', 'Triage the idea', '1.1 to 3.7 hours'],
  ['Legal', 'Review it for legal', '13.1 to 44 hours'],
].map(([who, step, span]) => `${who}: how long does “${step}” ${ENDS} ${span}.`);
const spread = (step: string) => SPREADS.find(x => x.includes(`“${step}”`)) ?? '';
const ITEMS = [
  'Triage team: how often does “Triage the idea” lead to “Decline”? Simulate guesses 20%.',
  'Assessment team: how often does “Assess the pilot” lead to “Decline”? Simulate guesses 15%.',
  ...['Decide at the board', 'Triage the idea'].map(spread),
  TIME,
  ...['Add the missing detail', 'Assess the pilot', 'Review its security', 'Review it for legal'].map(spread),
];
const LEFT_OFF = `I’ve put 12 questions about the numbers on the board, the guesses that could change the result first. 3 more guesses aren’t on it, as they move the result least.`;
const NOTE = 'An answer goes on the step’s card or the wire, and the next build reads it.';
const TRIED = 60000; // each way of each guess is tried on up to all 100 of the result's runs: about 6 s here, 10 s at 12 a week

// the engine's own answer for the flow as it is, to say what the page should show
const found = need(guessAll(w.given));
const keys = found.effects.map(e => e.key);

// the board's cards spread out as the flow's steps would be, so the checklist has room to be put clear of them
const cards = pilotCards().map((card, i) => ({ ...card, x: (i % 4) * 300, y: Math.floor(i / 4) * 220 }));
const onSome = (a: { x: number; y: number; w: number; h: number }) =>
  cards.some(z => a.x < z.x + z.w && z.x < a.x + a.w && a.y < z.y + z.h && z.y < a.y + a.h);

try {
  await w.start();
  await w.open(pilotsRaw(), 'AI pilot ideas', cards);
  await w.widthTo(WIDE);
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await watchTrying();
  const before = await current();
  await click(tab('Simulate'));
  await headline.waitFor();
  await GROUP.waitFor({ timeout: TRIED });
  await w.expectPage(w.given, 'pilots');

  await c.check(
    'the engine says triage’s share and the assessment’s could change the result, triage first, and so could the three biggest together',
    () => {
      assert.deepStrictEqual(keys.slice(0, 2), ['choice:triage:Decline', 'choice:assessment:Decline']);
      const matters = found.effects.map(e => e.matters);
      assert.deepStrictEqual(
        matters,
        keys.map((_, i) => i < 2),
      );
      assert.deepStrictEqual(
        found.together.map(j => j.matters),
        [true, true],
      );
    },
  );

  await c.check(
    'the panel marks those guesses and lists them, the biggest first, with what each would do',
    async () => {
      assert.strictEqual(await text(HEADING), `${MARKED}, biggest first`);
      assert.deepStrictEqual(await texts(GROUP.locator('> li')), [
        'Decline, after Triage the idea: 20% At 30%, ideas would no longer pile up in front of Legal or Governance board.',
        'Decline, after Assess the pilot: 15% At 22.5%, ideas would no longer pile up in front of Legal.',
        'The three biggest guesses together, at their slower ends If “Triage the idea” led to “Decline” 10% of the time, “Assess the pilot” led to “Decline” 7.5% of the time and “Decide at the board” took 0.6 to 6.7 hours, a typical idea would take 7.2 weeks longer.',
        'The three biggest guesses together, at their quicker ends If “Triage the idea” led to “Decline” 30% of the time, “Assess the pilot” led to “Decline” 22.5% of the time and “Decide at the board” took 1.5 to 2.7 hours, ideas would no longer pile up in front of Legal or Governance board.',
      ]);
      assert.deepStrictEqual(
        await texts(GROUP.locator('> li > span:last-child')),
        [
          ...found.effects.filter(e => e.matters).map(e => effectLine(w.pilots, e)),
          ...found.together.map(j => jointLine(w.pilots, j)),
        ],
        'and it is what the engine says',
      );
      const marked = assumes.locator('ul[aria-label="Numbers"] > li').filter({ hasText: MARKED });
      assert.deepStrictEqual(
        (await texts(marked)).map(t => t.slice(0, t.indexOf(MARKED) + MARKED.length)),
        [
          'Decline, after Triage the idea Guess Could change the result',
          'Decline, after Assess the pilot Guess Could change the result',
        ],
        'the rows say Guess and then the mark, and no other row has it',
      );
      assert.strictEqual(await row('Pass on, after Triage the idea').filter({ hasText: MARKED }).count(), 0);
      assert.strictEqual(await row('Triage team handles').filter({ hasText: MARKED }).count(), 0);
    },
  );

  await c.check('the line beside the headline names the guess that moves it most, and what it does', async () => {
    const line = matterLine(w.pilots, found);
    assert.strictEqual(
      line,
      'If “Triage the idea” led to “Decline” 30% of the time and not 20%, ideas would no longer pile up in front of Legal or Governance board.',
    );
    assert.strictEqual(await text(panel.getByText(line, { exact: true })), line);
    // the headline is what it was, and the main figures are the engine's
    await w.expectPage(w.given, 'after the guesses were tried');
  });

  await c.check('they were tried once the result was shown, never at the same time as it was worked out', async () => {
    const seen = await seenTrying();
    assert.strictEqual(seen.runs, 1, 'tried once');
    assert.strictEqual(seen.overlap, 0, 'and never while the result was being worked out');
    console.log(
      `guesses on the pilots flow: the result ${Math.round(seen.mainMs)} ms, the guesses ${Math.round(seen.ms)} ms, held up for at most ${Math.round(seen.gap)} ms (${Math.round((100 * seen.gap) / seen.ms)}%)`,
    );
  });

  await c.check(
    'with 12 a week the runs are longer, the button waits for them, and the page is not held up',
    async () => {
      const was = await seenTrying();
      await control({ 'flow.volume.perWeek': 12 });
      await TRYING.waitFor({ timeout: 30000 });
      assert.ok(await button.isDisabled(), 'the button waits while the guesses are tried');
      assert.ok(
        (await text(assumes)).includes('It is ready once the guesses are tried.'),
        'and says it is ready only after',
      );
      await TRYING.waitFor({ state: 'detached', timeout: TRIED });
      await GROUP.waitFor();
      assert.ok(await button.isEnabled(), 'it is ready once they are');
      const seen = await seenTrying();
      assert.strictEqual(seen.runs, was.runs + 1, 'tried again for the new flow, once');
      assert.strictEqual(seen.overlap, 0, 'and not while it was worked out again');
      const ms = seen.ms - was.ms;
      console.log(
        `with 12 a week: the result ${Math.round(seen.mainMs - was.mainMs)} ms, the guesses ${Math.round(ms)} ms, held up for at most ${Math.round(seen.gap)} ms (${Math.round((100 * seen.gap) / ms)}%)`,
      );
      assert.ok(seen.gap < ms / 10, `held up for ${seen.gap} ms of the ${ms} ms they took`);
      await control({ 'flow.volume.perWeek': 6 });
      await w.expectPage(w.given, 'back at six a week');
    },
  );

  await c.check('coming back to the tab shows what was found at once, with no runs', async () => {
    const was = await seenTrying();
    await click(tab('Cases'));
    await click(tab('Simulate'));
    await GROUP.waitFor();
    await quiet(page, { motion: false });
    assert.deepStrictEqual(await seenTrying(), { ...was, gap: was.gap }, 'nothing was tried again');
  });

  await c.check('the button is under the guesses with the words about answers, and is named by its words', async () => {
    assert.strictEqual(await button.count(), 1);
    assert.strictEqual(await button.textContent(), 'Put the guesses on the board');
    assert.ok((await text(assumes)).endsWith(`Put the guesses on the board ${NOTE}`), 'the words are under it');
    assert.strictEqual(await button.isEnabled(), true);
  });

  await w.shot('guesses-1100');

  // looking at the board, with the preview beside it
  const lookAt = async (x: number, y: number) => {
    await page.evaluate(
      ({ x, y }) => {
        const st = document.querySelector('[data-p="canvas"]')?.getBoundingClientRect();
        const z = 0.6;
        Object.assign(window.__fenmyr.view, {
          x: (st?.width ?? 800) / 2 - x * z,
          y: (st?.height ?? 600) / 2 - y * z,
          z,
        });
        window.__fenmyr.applyView();
      },
      { x, y },
    );
    await quiet(page);
  };
  await lookAt(600, 300);

  await c.check(
    'pressed by keyboard it puts one checklist on the board, marked as questions, in order, clear of the steps',
    async () => {
      await button.focus();
      await button.press('Enter');
      await until(async () => (await made()).length === 1, 'the checklist lands');
      const [card] = await made();
      assert.ok(card, 'a card');
      assert.strictEqual(card.title, TITLE);
      assert.deepStrictEqual(card.items, ITEMS, 'a question for each guess, the one that moves the result most first');
      assert.strictEqual(card.asks, true, 'marked as questions, so a build does not read it as steps');
      assert.ok(!onSome(card), `and on no card: ${JSON.stringify(card)}`);
      const now = await current();
      assert.deepStrictEqual(now.ids.toSorted(), [...before.ids, card.id].toSorted(), 'and no other card changed');
      assert.deepStrictEqual(now.wires, before.wires, 'no wire was drawn');
      await until(async () => (await chat()).some(m => m.text === LINE), 'her line says what was put there');
      assert.deepStrictEqual(
        (await chat()).filter(m => m.text === LINE).map(m => m.who),
        ['myra'],
        'in her own words',
      );
    },
  );

  await c.check('one Undo takes it away, and nothing else with it, and a press after it puts it back', async () => {
    await undo();
    await until(async () => (await made()).length === 0, 'it is gone');
    assert.deepStrictEqual((await current()).ids.toSorted(), before.ids.toSorted(), 'and nothing else with it');
    await button.focus();
    await button.press('Enter');
    await until(async () => (await made()).length === 1, 'it is made again');
    assert.deepStrictEqual((await made())[0]?.items, ITEMS);
  });

  // for looking at: the board with the card, in a window wide enough to read it beside the preview
  const [card] = await made();
  assert.ok(card, 'the checklist is on the board');
  if (process.env.SIM_SHOTS) {
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await setSize(2200, 1000);
    await lookAt(card.x + 150, card.y + 120);
    await page.screenshot({ path: `${process.env.SIM_SHOTS}/guesses-board-2200.png` });
    await setSize(1500, 2600);
  }

  await c.check('pressed again, with the same guesses, it makes no second card and goes to the first', async () => {
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await button.focus();
    await button.press('Enter');
    await button.press('Enter');
    await until(async () => (await current()).selected.includes(card.id), 'the first card is selected');
    await quiet(page, { motion: false });
    assert.strictEqual((await made()).length, 1, 'still one');
    assert.deepStrictEqual((await current()).selected, [card.id]);
  });

  await c.check('an answer the person added to a question does not make it a different one', async () => {
    await page.evaluate(id => {
      window.__fenmyr.changeBoard(window.__fenmyr.curBoard().id, b => {
        const x = b.cards.find(y => y.id === id);
        if (x?.type !== 'checklist' || !x.items) return false;
        x.items = x.items.map((item, i) => (i === 0 ? { ...item, t: `${item.t} Answer: about 25%.` } : item));
        return true;
      });
    }, card.id);
    await until(async () => (await made())[0]?.items[0]?.endsWith('Answer: about 25%.') === true, 'the answer is in');
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await button.focus();
    await button.press('Enter');
    await until(async () => (await current()).selected.includes(card.id), 'the first card is selected');
    await quiet(page, { motion: false });
    assert.strictEqual((await made()).length, 1, 'still one');
  });

  await c.check('a build is sent the steps and not the checklist, even when it is selected', async () => {
    const now = await current();
    const others = now.ids.filter(x => x !== card.id).toSorted();
    for (const selected of [[], [card.id]]) {
      const { briefs } = buildBriefs({ cards: now.cards, wires: now.wires }, new Set(selected), false);
      assert.deepStrictEqual(
        briefs.map(b => b.id).toSorted(),
        others,
        `the cards sent, with ${selected.length} selected`,
      );
      for (const item of ITEMS) assert.ok(!briefs.some(b => b.text.includes(item)), `none of its items: ${item}`);
      assert.ok(!briefs.some(b => b.text.includes(TITLE)), 'nor its title');
    }
    assert.ok(!aboutOf({ cards: now.cards }).some(x => x.id === card.id), 'and it is not what a build is about');
  });

  await c.check(
    'guesses a frame sends that Fenmyr can’t read, or that are too many or too long, put nothing on the board',
    async () => {
      const had = (await made()).length;
      const share = { kind: 'share', step: 'Assess the pilot', who: 'Assessment team', choice: 'Decline', share: 0.15 };
      const long = { ...share, step: 'S'.repeat(5000) };
      const set = (guesses: unknown, more = 0) => ({ process: 'P', one: 'idea', many: 'ideas', guesses, more });
      await frameSays({ type: 'guesses', guesses: set(Array.from({ length: 13 }, () => share)) });
      await logs('More than 12 guesses');
      await frameSays({ type: 'guesses', guesses: { nothing: 'of the sort' } });
      await logs('Fenmyr couldn’t read');
      await frameSays({ type: 'guesses', guesses: set([long, long]) });
      await logs('too long');
      await frameSays({ type: 'guesses', guesses: set([{ ...share, share: 1.5 }]) });
      await quiet(page, { motion: false });
      assert.strictEqual((await made()).length, had, 'nothing was put on the board');
    },
  );

  await c.check('12 guesses are put on the board, and she says when there were more that were left off', async () => {
    const step = (i: number) => ({ kind: 'share', step: `Step ${i + 1}`, choice: 'Yes', share: (i + 1) / 20 });
    const steps = Array.from({ length: 12 }, (_, i) => step(i));
    const guesses = { process: 'P', one: 'idea', many: 'ideas', guesses: steps, more: 3 };
    await frameSays({ type: 'guesses', guesses });
    await until(async () => (await made()).length === 2, 'the checklist lands');
    const twelve = (await made()).find(x => x.items.length === 12);
    assert.ok(twelve, 'a checklist of 12');
    assert.strictEqual(twelve?.items[0], 'How often does “Step 1” lead to “Yes”? Simulate guesses 5%.');
    await until(async () => (await chat()).some(m => m.text === LEFT_OFF), 'her line says three were left off');
    await undo();
    await until(async () => (await made()).length === 1, 'Undo takes it away');
  });

  await c.check(
    'at a phone’s width the guesses and the button are all there, and nothing sticks out or lies over another',
    async () => {
      await w.widthTo(PHONE);
      await GROUP.waitFor();
      // the chart is drawn at the width it is given a frame after the page is narrowed
      await until(
        () =>
          w.waiting
            .locator('svg[role="img"]')
            .evaluate(svg => svg.getBoundingClientRect().width <= (svg.parentElement?.clientWidth ?? 0) + 0.5),
        'the chart is drawn at the width of the page',
      );
      assert.strictEqual(await w.sideways(), false, 'no sideways scroll');
      assert.deepStrictEqual(await w.outside(), [], 'nothing sticks out');
      assert.deepStrictEqual(await w.apartOnPage(), [], 'nothing lies over another');
      assert.ok(await button.isVisible(), 'the button');
      assert.strictEqual((await texts(GROUP.locator('> li'))).length, 4);
      await frame.locator('body').evaluate(() => window.scrollTo(0, 0));
      await w.shot('guesses-375-top');
      await button.scrollIntoViewIfNeeded();
      await w.shot('guesses-375');
      await w.widthTo(WIDE);
    },
  );

  await c.check(
    'on a flow where the assessment declines half, it comes first, in the list, the line and the questions',
    async () => {
      const half = pilotsRaw();
      const moves = half.moves;
      assert.ok(Array.isArray(moves));
      const decline = moves.find(m => m.id === 'assess-decline');
      assert.ok(decline);
      decline.share = { of: 0.5, cards: [] };
      await w.open(half, 'AI pilot ideas', cards);
      await w.widthTo(WIDE);
      await click(tab('Simulate'));
      await GROUP.waitFor({ timeout: TRIED });
      assert.deepStrictEqual(
        (await texts(GROUP.locator('> li > span:first-child'))).slice(0, 2).map(t => t.replace(/: \d+%$/, '')),
        ['Decline, after Assess the pilot', 'Decline, after Triage the idea'],
        'the one that moves the result most is first, though the flow has Triage first',
      );
      assert.ok(
        (await text(panel)).includes(
          'If “Assess the pilot” led to “Decline” 25% of the time and not 50%, ideas would pile up in front of Governance board.',
        ),
        'the line names it',
      );
      await button.focus();
      await button.press('Enter');
      await until(async () => (await made()).length === 1, 'the checklist lands on this board');
      assert.deepStrictEqual((await made())[0]?.items.slice(0, 3), [
        'Assessment team: how often does “Assess the pilot” lead to “Decline”? Simulate guesses 50%.',
        'Triage team: how often does “Triage the idea” lead to “Decline”? Simulate guesses 20%.',
        TIME,
      ]);
      assert.deepStrictEqual((await made())[0]?.items.slice(3).toSorted(), SPREADS.toSorted());
    },
  );

  assert.deepStrictEqual(w.l.errors, []);
  c.done();
} finally {
  await w.close();
}
console.log('PROCESS SIMULATE GUESSES OK');
