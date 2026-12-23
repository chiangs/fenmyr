// A process prototype's Simulate tab in the preview, between Time and Roles, on the AI pilot ideas flow at 1100 px and at a
// phone's 375: what it says (headline, line, count, figures, what the model leaves out, how busy its roles are, bars) is what the engine gives for
// the same 100 runs, the arrow keys reach the tab, the weeks of the chart are read by keyboard and as a table, the end the
// figures are for can be chosen, nothing is wider than the page or lies over another, and the line about guesses takes the
// keyboard to what it assumes. With more than 12 guesses the list says only the 12 biggest were tried on all the runs.
// A flow with no volume says what is missing. (tests/processSimulateRuns.ts has the runs: a control changed while they go, the
// tab left, how long the page is held up and a change being tried.) Screenshots go in the folder SIM_SHOTS names.
import assert from 'node:assert';
import type { Locator } from 'playwright';
import { leftOutLine, leftOutOf } from '../src/kit/process/engine/leftOut.ts';
import { guessLine } from '../src/kit/process/views/guessLine.ts';
import { guessAll } from '../src/kit/process/views/guessRuns.ts';
import { capLine } from '../src/kit/process/views/guessWords.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { barsOf } from '../src/kit/process/views/simBars.ts';
import { busyOf } from '../src/kit/process/views/simBusy.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { endOptions, figuresOf, reachLine } from '../src/kit/process/views/simFigures.ts';
import { reading } from '../src/kit/process/views/simLines.ts';
import { middleOf, ruleRows, shownCase } from '../src/kit/process/views/simRules.ts';
import { emptyOf } from '../src/kit/process/views/simWords.ts';
import { checks } from './support/checks.ts';
import { runWithGuess } from './support/prototype.ts';
import { readFlow } from './support/readFlow.ts';
import { busyExpense } from './support/simPilots.ts';
import { need, PHONE, raw, simWorld, WIDE } from './support/simWorld.ts';

const w = await simWorld();
const { frame, text, texts, tab, click, until, given, pilots, said, figures, bars, lines, end } = w;
const { panel, headline, prose, cards, cardTexts, waiting, how, assumes } = w;
const c = checks();

const chart = waiting.locator('[role="application"]');
const readout = waiting.locator('p.min-h-4');
const heard = waiting.locator('p[role="status"]');
const column = how.locator('[role="img"]');
const asTable = waiting.getByRole('button', { name: 'Show as a table' });
const asChart = waiting.getByRole('button', { name: 'Show as a chart' });
const choose = frame.getByLabel('Figures for');
const guessed = frame.getByRole('button', { name: 'See what it assumes' });
// SVG text has no innerText
const svgTexts = (where: Locator) => where.evaluateAll(all => all.map(el => el.textContent?.trim() ?? ''));
const ends = endOptions(given).map(o => o.name);
const busy = need(busyOf(given));
const EVERY = 'Every idea that reaches an end';

try {
  await w.start();
  await w.open(raw('pilots'), 'AI pilot ideas');
  await w.widthTo(WIDE);

  await c.check(
    'Simulate is a tab between Time and Roles that the arrow keys reach, and it is said once when done',
    async () => {
      assert.deepStrictEqual(await texts(frame.getByRole('tab')), [
        'Walk through',
        'Cases',
        'Time',
        'Simulate',
        'Roles',
        'Spec',
      ]);
      await w.watch();
      await click(tab('Time'));
      await headline.first().waitFor();
      await tab('Time').press('ArrowRight');
      assert.strictEqual(await text(frame.locator('[aria-selected="true"]')), 'Simulate');
      await w.expectPage(given, 'pilots');
      assert.strictEqual(await text(headline), 'Ideas pile up in front of Legal, then Governance board');
      const focused = await frame.locator('[aria-selected="true"]').evaluate(el => el === document.activeElement);
      assert.ok(focused, 'the focus stays on the tab');
      const seen = await w.seenNow();
      assert.deepStrictEqual(seen.status, [`${said.headline}. ${said.count}`], 'it is said once, when it is done');
      assert.deepStrictEqual(seen.counts, [said.count], 'and the count line is written once');
      assert.strictEqual(await w.loading.count(), 0);
    },
  );

  await c.check(
    'the words on the page are what the engine gives, and the end is the one that takes longest',
    async () => {
      // the line that counts the guesses names one that could change the result once they are tried
      await frame.getByText('Trying each guess lower and higher…').waitFor({ state: 'detached', timeout: 60000 });
      assert.deepStrictEqual(await texts(prose), [
        said.line,
        said.count,
        `${guessLine(pilots, need(guessAll(given)))} See what it assumes`,
        leftOutLine(leftOutOf([pilots])),
        ...busy.named,
        busy.line,
        'Point at the chart, or use the arrow keys, to read a week.',
        `The middle one of the ${given.results.length} runs, by how long its ideas take. The first 6 weeks, shaded, are left out of the figures while the queues fill.`,
        bars.said,
      ]);
      assert.strictEqual(
        await text(frame.locator('span', { hasText: /^\d+ of (about )?\d+ ideas end at/ })),
        reachLine(given, end),
      );
      assert.deepStrictEqual(await texts(choose.locator('option')), [...ends, EVERY]);
      assert.strictEqual(await choose.inputValue(), end ?? '');
    },
  );

  await c.check(
    'the figures say in words when over the target and are red, and the bars match the engine',
    async () => {
      assert.deepStrictEqual(await cardTexts(), w.figureTexts(figures));
      const red = await cards.evaluateAll(all => all.map(li => li.className.includes('bg-red-50')));
      assert.deepStrictEqual(
        red,
        figures.cards.map(card => card.red),
      );
      assert.ok(figures.cards.some(card => card.red && /^(Over the target of|Fewer than half meet)/.test(card.note)));
      const words = await column.evaluateAll(all => all.map(b => b.getAttribute('aria-label')));
      assert.deepStrictEqual(
        words,
        bars.bars.map(b => b.words),
      );
      const aim = await how.locator('.border-dashed').evaluate(el => {
        const plot = el.parentElement?.getBoundingClientRect();
        return plot ? (el.getBoundingClientRect().left - plot.left) / plot.width : -1;
      });
      const wanted = (bars.aim?.at ?? 0) / bars.end;
      assert.ok(Math.abs(aim - wanted) < 0.01, `the dashed target line is at ${wanted}, not ${aim}`);
      assert.strictEqual(await text(how.locator('div[aria-hidden] > span.bg-white')), bars.aim?.label);
    },
  );

  await c.check(
    'the chart ends each line with its name and number, and nothing lies over another or is too wide',
    async () => {
      const names = await svgTexts(waiting.locator('svg text.font-semibold'));
      assert.deepStrictEqual(
        names,
        lines.map(line => `${line.name} ${line.values.at(-1)}`),
      );
      assert.deepStrictEqual(await w.apartOnPage(), []);
      assert.deepStrictEqual(await w.overlapping(await w.boxes(waiting.locator('svg text'))), []);
      assert.strictEqual(await w.sideways(), false);
      assert.deepStrictEqual(await w.outside(), []);
      const main = await panel.boundingBox();
      const side = await assumes.boundingBox();
      assert.ok(main && side, 'the tab and what it assumes are there');
      assert.ok(
        side.x >= main.x + main.width - 1 && Math.abs(side.y - main.y) < 2,
        'what it assumes is beside the tab',
      );
      await w.shot('wide');
    },
  );

  await c.check('the line about guesses takes the keyboard to what it assumes, which lists every row', async () => {
    await guessed.focus();
    await guessed.press('Enter');
    assert.strictEqual(await frame.locator('body').evaluate(() => document.activeElement?.id), 'assumes');
    // no card of the flow is on this board, so each number says its card is no longer on it
    const held = assumedOf(pilots, { names: {} });
    assert.strictEqual(await text(assumes.locator('p').first()), held.top);
    const rows = assumes.locator('ul[aria-label="Numbers"] > li');
    const shown = await rows.evaluateAll(all =>
      all.map(li => ({
        words: li.textContent ?? '',
        boxes: [...li.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')].map(b => b.value),
      })),
    );
    assert.strictEqual(shown.length, held.rows.length);
    held.rows.forEach((r, i) => {
      const guess = r.guess ? 'Guess' : '';
      const away = r.edit?.kind === 'handles' || r.edit?.kind === 'meets' ? 'Take away' : '';
      assert.ok(shown[i]?.words.startsWith(`${r.label}${guess}`), `row ${i} starts with ${r.label}`);
      assert.ok(shown[i]?.words.endsWith(`${r.where}${away}`), `row ${i} ends with ${r.where}`);
    });
    assert.deepStrictEqual(
      shown.map(r => r.boxes),
      [
        ['6', '26'],
        // when they come in has no box: a card says it
        [],
        ['2', 'hours'],
        ['1.1', '3.7'],
        ['35'],
        ['20'],
        ['45'],
        ['3', 'day'],
        ['2', 'days'],
        ['1.1', '3.7'],
        ['8', 'hours'],
        ['4.4', '14.7'],
        ['15'],
        ['85'],
        ['8', 'week'],
        ['16', 'hours'],
        ['8.7', '29.3'],
        ['6', 'week'],
        ['24', 'hours'],
        ['13.1', '44'],
        ['3', 'week'],
        ['2', 'hours'],
        ['1.1', '3.7'],
        ['4', '10'],
        ['09:00', '17:00'],
      ],
      'each number is in a box, as the flow has it: how long each step takes and how far it varies, and the hours people work, and when they come in has none',
    );
    assert.strictEqual(held.rows[0]?.where, 'From a card no longer on the board');
    assert.strictEqual(await text(assumes.locator('p').last()), held.nolimit);
    assert.strictEqual(
      await assumes.getByText('Guess', { exact: true }).count(),
      held.rows.filter(r => r.guess).length,
    );
  });

  await c.check('the chart is read a week at a time by the arrow keys, and as a table', async () => {
    await chart.focus();
    assert.strictEqual(await text(readout), reading(lines, 26), 'it starts at the last week');
    await chart.press('ArrowLeft');
    assert.strictEqual(await text(readout), reading(lines, 25));
    assert.strictEqual(await text(heard), reading(lines, 25), 'and says it');
    await chart.press('Home');
    assert.strictEqual(await text(readout), reading(lines, 0));
    await chart.press('ArrowRight');
    assert.strictEqual(await text(heard), reading(lines, 1));
    await chart.press('End');
    await chart.press('ArrowRight');
    assert.strictEqual(await text(readout), reading(lines, 26), 'and stops at the last');
    await asTable.focus();
    await asTable.press('Enter');
    const table = waiting.locator('table');
    assert.strictEqual(
      await table.locator('caption').evaluate(el => el.textContent),
      'Ideas waiting, week by week: how many wait at the end of each week',
    );
    assert.deepStrictEqual(await texts(table.locator('thead th')), ['Week', ...lines.map(line => line.name)]);
    assert.strictEqual(await table.locator('tbody tr').count(), 27);
    assert.deepStrictEqual(await texts(table.locator('tbody tr').nth(26).locator('th, td')), [
      'Week 26',
      ...lines.map(line => String(line.values[26])),
    ]);
    await asChart.press('Enter');
    await chart.waitFor();
  });

  await c.check('Figures for picks the end, and every case that reaches an end', async () => {
    const other = ends.find(name => name !== ends[0]);
    assert.ok(other, 'the pilots flow has two ends');
    const id = need(endOptions(given).find(o => o.name === other)).id;
    const picked = need(figuresOf(given, id));
    await choose.selectOption({ label: other });
    await until(async () => (await cardTexts())[0] === w.figureTexts(picked)[0], 'the figures follow the end picked');
    assert.deepStrictEqual(await cardTexts(), w.figureTexts(picked));
    assert.strictEqual(await text(how.locator('p').last()), need(barsOf(given, id, picked.unit)).said);
    const every = need(figuresOf(given, null));
    await choose.selectOption({ label: EVERY });
    await until(async () => (await cardTexts())[0] === w.figureTexts(every)[0], 'and every end');
    assert.deepStrictEqual(await cardTexts(), w.figureTexts(every));
    await choose.selectOption({ label: ends[0] });
    await until(async () => (await cardTexts())[0] === w.figureTexts(figures)[0], 'and back');
  });

  await c.check(
    'on a phone it is one column with what it assumes under it, and nothing is wider than the page',
    async () => {
      await w.widthTo(PHONE);
      await w.expectPage(given, 'phone');
      assert.strictEqual(await w.sideways(), false);
      assert.deepStrictEqual(await w.outside(), []);
      assert.deepStrictEqual(await w.apartOnPage(), []);
      const main = await panel.boundingBox();
      const side = await assumes.boundingBox();
      assert.ok(main && side && side.y >= main.y + main.height - 1, 'what it assumes is under the tab');
      assert.ok(side.width <= PHONE, 'and no wider than the page');
      assert.deepStrictEqual(
        await texts(waiting.locator('ul li')),
        lines.map(line => line.name),
        'the names are in a legend when they do not fit at the ends of the lines',
      );
      assert.deepStrictEqual(await w.overlapping(await w.boxes(waiting.locator('svg text'))), []);
      await chart.focus();
      await chart.press('End');
      assert.strictEqual(await text(readout), reading(lines, 26));
      await w.shot('phone');
      await w.widthTo(WIDE);
    },
  );

  await c.check('on a phone, the labels along the bottom of a chart of 12 weeks each have room', async () => {
    await w.open(raw('repairs'), 'Home repairs');
    await click(tab('Simulate'));
    await runWithGuess(frame);
    await w.widthTo(PHONE);
    const repairs = frame.locator('section[aria-label="Repairs waiting, week by week"]');
    await repairs.locator('svg text', { hasText: 'Week 12' }).waitFor({ timeout: 30000 });
    const boxes = await w.boxes(repairs.locator('svg text'));
    assert.deepStrictEqual(w.overlapping(boxes), []);
    // the labels along the bottom are the lowest, and a space's width apart at least
    const low = Math.max(...boxes.map(b => b.top));
    const along = boxes.filter(b => b.top > low - 1).toSorted((a, b) => a.left - b.left);
    const gaps = along
      .slice(1)
      .map((b, i) => `${along[i]?.id} ${b.id}: ${Math.round(b.left - (along[i]?.right ?? 0))}`);
    assert.ok(along.length >= 4, `the weeks along the bottom: ${gaps}`);
    assert.ok(
      along.slice(1).every((b, i) => b.left - (along[i]?.right ?? 0) >= 4),
      `room between the weeks along the bottom: ${gaps}`,
    );
    await w.shot('phone-weeks');
    await w.widthTo(WIDE);
  });

  await c.check('with more than 12 guesses, the list says only the 12 biggest were tried on all the runs', async () => {
    const flow = { ...raw('expense'), volume: { perWeek: 5, weeks: 26, cards: ['x'] } };
    await w.open(flow, 'Expense approval');
    await click(tab('Simulate'));
    const words = capLine(need(guessAll(need(doneAll(readFlow(flow))))));
    assert.strictEqual(
      words,
      'Only the 12 guesses that moved the result most in the first 20 runs were tried on all 100.',
    );
    await assumes.getByText(words, { exact: true }).waitFor({ timeout: 60000 });
  });

  await c.check(
    'a rule broken is a line with how many cases, and Show one opens a case that broke it, in place',
    async () => {
      const flow = busyExpense();
      await w.open(flow, 'Expense approval');
      await click(tab('Simulate'));
      const done = need(doneAll(readFlow(flow)));
      const rules = ruleRows(done);
      assert.ok(rules.length > 0, 'the busy expense flow breaks a rule');
      const rows = frame.locator('section[aria-label="Rules"] > ul > li');
      await rows.first().waitFor({ timeout: 30000 });
      assert.deepStrictEqual(
        await texts(rows.locator('span.mr-auto')),
        rules.map(r => r.words),
      );
      const first = rows.first();
      const open = first.getByRole('button', { name: 'Show one' });
      assert.strictEqual(await open.getAttribute('aria-expanded'), 'false');
      await click(open);
      const shown = shownCase(done.flow, middleOf(done), need(rules[0]).first);
      assert.strictEqual(await first.getByRole('button', { name: 'Hide it' }).getAttribute('aria-expanded'), 'true');
      assert.deepStrictEqual(await texts(first.locator('p')), [shown.title, shown.facts]);
      assert.deepStrictEqual(
        await texts(first.locator('ol > li')),
        shown.steps.map(step => (step.when ? `${step.text}, ${step.when}` : step.text)),
      );
      const broke = await first.locator('ol > li.font-semibold').count();
      assert.strictEqual(broke, shown.steps.filter(step => step.broke).length, 'where the rule broke is marked');
      assert.strictEqual(await w.sideways(), false);
      await w.shot('rules');
      await click(first.getByRole('button', { name: 'Hide it' }));
      assert.strictEqual(await first.locator('ol').count(), 0, 'Hide it puts it away');
    },
  );

  await c.check('a flow with no volume says what is missing, and nothing is made', async () => {
    await w.open(raw('expense'), 'Expense approval');
    await click(tab('Simulate'));
    const empty = need(emptyOf(readFlow(raw('expense'))));
    await headline.filter({ hasText: empty.headline }).waitFor();
    assert.strictEqual(await text(headline), 'Simulate needs to know how many come in');
    assert.deepStrictEqual(await texts(prose), [empty.line]);
    assert.strictEqual(await cards.count(), 0);
    assert.strictEqual(
      await text(assumes.locator('p').first()),
      'There is nothing to assume until it knows how many come in.',
    );
    await w.shot('none');
  });

  assert.deepStrictEqual(w.l.errors, []);
} finally {
  await w.close();
}
c.done();
