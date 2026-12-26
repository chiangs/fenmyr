// A send-back that a later step's own day takes back, and what Myra and Time say of it, with no app. In a hand-made flow Ana
// checks a claim (8 hours), a missing receipt sends it to Find the receipt (4 hours) and back, and Bank pays it on Mondays only.
// A case that misses its receipt once reaches the payment 44 hours later than one that doesn't, and Bank pays it on the same
// Monday morning all the same, so being sent back cost nothing and is no row of the table of hold-ups. Time says so in a line
// under the table (alone when there is no table), the step the case was sent back to is told to Myra as one that ran again
// because of that choice, and so is the reason Roles gives. A send-back that saves time, or that no later step's day takes
// back, has no line. The page is drawn as the preview draws it.
import assert from 'node:assert';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { holdups, sentBack, takenBack } from '../src/kit/process/engine/time.ts';
import { whyBack } from '../src/kit/process/views/backWords.ts';
import { type GapFacts, gapFacts } from '../src/kit/process/views/gapFacts.ts';
import { caseTime } from '../src/kit/process/views/timeWords.ts';
import { runAll } from '../src/kit/process/views/tryRun.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { first } from './support/tinyFlow.ts';

const c = checks();

// Ana checks, finds the receipt and checks again, and Bank pays on the days it is given (any day when none)
const claims = (days: string[], receipt = 4, more: Record<string, unknown> = {}): Flow =>
  readFlow({
    v: 1,
    name: 'Claims',
    actual: { from: 400, to: 500, cards: [] },
    people: [
      { id: 'ana', name: 'Ana' },
      { id: 'bank', name: 'Bank' },
    ],
    fields: [],
    steps: [
      { id: 'check', name: 'Check the claim', by: 'ana', takes: 8, days: [] },
      { id: 'receipt', name: 'Find the receipt', by: 'ana', takes: receipt, days: [] },
      { id: 'pay', name: 'Pay', by: 'bank', takes: 1, days },
    ],
    moves: [
      { id: 'missing', from: 'check', to: 'receipt', choice: 'Missing receipt' },
      { id: 'found', from: 'receipt', to: 'check' },
      { id: 'fine', from: 'check', to: 'pay', choice: 'Fine' },
      { id: 'paid', from: 'pay', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Paid' }],
    cases: [{ id: 'k', name: 'Missing a receipt', choices: { check: ['Missing receipt', 'Fine'] } }],
    ...more,
  });
const mondays = claims(['mon']);
const LINE =
  'Being sent back to Check the claim costs nothing here: without it, Pay is reached 1.8 days sooner and waits until Monday all the same.';
const timeOf = (flow: Flow) => caseTime(flow, first(flow), runCase(flow, first(flow)));
const factsFor = (flow: Flow): GapFacts => gapFacts(runAll(flow), flow) ?? assert.fail('a gap');

// Time and Savings as the preview draws them, bundled with the page's own React as a prototype's bundler would. The kit's
// stores listen for the host's messages as they load, and the page asks whether it is in Fenmyr's preview (a window whose
// parent is another) as it is drawn, so the window here hears nothing and is not in one.
Object.assign(globalThis, { addEventListener: () => undefined, window: globalThis, parent: globalThis });
const bundle = await build({
  stdin: {
    contents: `import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Savings } from './src/kit/process/views/Savings.tsx';
import { Time } from './src/kit/process/views/Time.tsx';
export const drawTime = props => renderToStaticMarkup(createElement(Time, props));
export const drawSavings = props => renderToStaticMarkup(createElement(Savings, props));`,
    resolveDir: process.cwd(),
    loader: 'js',
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  jsx: 'automatic',
  nodePaths: [path.join(process.cwd(), 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'silent',
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-time-taken-'));
const file = path.join(dir, 'views.cjs');
fs.writeFileSync(file, bundle.outputFiles[0]?.text ?? '');
const views: {
  drawTime: (props: { flow: Flow; runs: ReturnType<typeof runCase>[]; onTry: () => void }) => string;
  drawSavings: (props: {
    savings: { what: string; happened: string; saves: string }[];
    taken: string[];
    onTry: () => void;
  }) => string;
} = createRequire(import.meta.url)(file);
const drawn = (flow: Flow): string =>
  views.drawTime({ flow, runs: flow.cases.map(k => runCase(flow, k)), onTry: () => undefined });

await c.check(
  'a send-back a later step waits for its day all the same is no hold-up, and Time says so in a line',
  () => {
    const k = first(mondays);
    assert.deepEqual(holdups(mondays, k), []);
    // 169 hours with it. Without it Pay is reached at 17:00 on Monday, 44 hours before it is, and starts on the next Monday at 09:00
    // all the same
    assert.deepEqual(takenBack(mondays, k), [{ move: 'missing', step: 'pay', sooner: 44, at: 168, reached: 8 }]);
    const time = timeOf(mondays);
    assert.deepEqual(time.savings, []);
    assert.deepEqual(time.taken, [LINE]);
  },
);

await c.check('the line is drawn alone when the case has no hold-up, and under the table when it has', () => {
  const page = drawn(mondays);
  assert.ok(page.includes(`<p class="m-0 text-xs text-slate-600">${LINE}</p>`), 'the line is on the page');
  assert.ok(!page.includes('What would save the most'), 'with no table under no heading');
  assert.ok(!page.includes('Each is worked out'), 'and no line on how the savings are worked out');
  const saving = { what: 'Order hardware waits', happened: 'It could start sooner.', saves: '−1 day' };
  const both = views.drawSavings({ savings: [saving], taken: [LINE], onTry: () => undefined });
  const [table, line, note] = [both.indexOf('</table>'), both.indexOf(LINE), both.indexOf('Each is worked out')];
  assert.ok(table > 0 && line > table && note > line, `the line comes after the table and before the note: ${both}`);
});

await c.check('a step that would start later the same day waits for its person’s day to begin', () => {
  // the desk works round the clock: the preparation ends at 23:00, the check and finding the receipt take an hour each, and
  // Bank, who works 09:00 to 17:00, starts the payment at 09:00 on Tuesday whether it is reached at 00:00 or at 02:00
  const night = readFlow({
    v: 1,
    name: 'Night',
    people: [
      { id: 'desk', name: 'Desk', system: true },
      { id: 'bank', name: 'Bank' },
    ],
    fields: [],
    steps: [
      { id: 'prep', name: 'Prepare the claim', by: 'desk', takes: 14, days: [] },
      { id: 'check', name: 'Check the claim', by: 'desk', takes: 1, days: [] },
      { id: 'receipt', name: 'Find the receipt', by: 'desk', takes: 1, days: [] },
      { id: 'pay', name: 'Pay', by: 'bank', takes: 1, days: [] },
    ],
    moves: [
      { id: 'first', from: 'prep', to: 'check' },
      { id: 'missing', from: 'check', to: 'receipt', choice: 'Missing receipt' },
      { id: 'found', from: 'receipt', to: 'check' },
      { id: 'fine', from: 'check', to: 'pay', choice: 'Fine' },
      { id: 'paid', from: 'pay', to: 'done' },
    ],
    ends: [{ id: 'done', name: 'Paid' }],
    cases: [{ id: 'k', name: 'Missing a receipt', choices: { check: ['Missing receipt', 'Fine'] } }],
  });
  assert.deepEqual(holdups(night, first(night)), []);
  assert.deepEqual(takenBack(night, first(night)), [{ move: 'missing', step: 'pay', sooner: 2, at: 24, reached: 15 }]);
  assert.deepEqual(timeOf(night).taken, [
    'Being sent back to Check the claim costs nothing here: without it, Pay is reached 2 hours sooner and waits for Bank’s day to begin all the same.',
  ]);
});

await c.check('a send-back that saves time, or that no later step waits for, has no line', () => {
  // with Pay on any day being sent back costs 28 hours, which is a row of the table
  const anyDay = claims([]);
  assert.deepEqual(
    holdups(anyDay, first(anyDay)).map(h => [h.kind, h.saves]),
    [['back', 28]],
  );
  assert.deepEqual(takenBack(anyDay, first(anyDay)), []);
  assert.deepEqual(timeOf(anyDay).taken, []);
  // when the payment waits for its Monday all the same but the goods ship 28 hours later for being sent back, it does cost time
  const shipping = claims(['mon'], 4, {
    steps: [
      { id: 'check', name: 'Check the claim', by: 'ana', takes: 8, days: [] },
      { id: 'receipt', name: 'Find the receipt', by: 'ana', takes: 4, days: [] },
      { id: 'pay', name: 'Pay', by: 'bank', takes: 1, days: ['mon'] },
      { id: 'ship', name: 'Ship the goods', by: 'ana', takes: 200, days: [] },
    ],
    moves: [
      { id: 'missing', from: 'check', to: 'receipt', choice: 'Missing receipt' },
      { id: 'found', from: 'receipt', to: 'check' },
      { id: 'fine', from: 'check', to: ['pay', 'ship'], choice: 'Fine' },
      { id: 'paid', from: 'pay', to: 'done' },
      { id: 'shipped', from: 'ship', to: 'done' },
    ],
  });
  assert.deepEqual(
    holdups(shipping, first(shipping)).map(h => [h.kind, h.saves]),
    [['back', 28]],
  );
  assert.deepEqual(takenBack(shipping, first(shipping)), []);
  // the payment waits for its Monday whether or not the case is sent back, since it is reached on Monday evening at the same hour
  // by a branch of its own, so being sent back moves nothing it could take back
  const beside = claims(['mon'], 4, {
    steps: [
      { id: 'open', name: 'Open the claim', by: 'ana', takes: 9, days: [] },
      { id: 'check', name: 'Check the claim', by: 'ana', takes: 8, days: [] },
      { id: 'receipt', name: 'Find the receipt', by: 'ana', takes: 4, days: [] },
      { id: 'pay', name: 'Pay', by: 'bank', takes: 1, days: ['mon'] },
    ],
    moves: [
      { id: 'start', from: 'open', to: ['pay', 'check'] },
      { id: 'missing', from: 'check', to: 'receipt', choice: 'Missing receipt' },
      { id: 'found', from: 'receipt', to: 'check' },
      { id: 'fine', from: 'check', to: 'done', choice: 'Fine' },
      { id: 'paid', from: 'pay', to: 'done' },
    ],
  });
  assert.deepEqual(sentBack(beside, runCase(beside, first(beside))), ['missing']);
  assert.deepEqual(holdups(beside, first(beside)), []);
  assert.deepEqual(takenBack(beside, first(beside)), []);
  // a case that is not sent back has nothing to take back
  const fine = claims(['mon'], 4, { cases: [{ id: 'k', name: 'Fine', choices: { check: ['Fine'] } }] });
  assert.deepEqual(sentBack(fine, runCase(fine, first(fine))), []);
  assert.deepEqual(takenBack(fine, first(fine)), []);
  // nothing waits for a day when Bank is a system, so the step is reached sooner and starts sooner
  const always = claims([], 4, {
    people: [
      { id: 'ana', name: 'Ana', system: true },
      { id: 'bank', name: 'Bank', system: true },
    ],
  });
  assert.deepEqual(takenBack(always, first(always)), []);
});

await c.check('Myra is told what sent the case back though the send-back saved nothing', () => {
  const facts = factsFor(mondays);
  assert.deepEqual(
    facts.steps.map(s => [s.name, s.again, s.back]),
    [
      ['Check the claim', true, { by: 'Check the claim', choice: 'Missing receipt' }],
      ['Find the receipt', false, undefined],
      ['Pay', false, undefined],
    ],
  );
});

await c.check('Time gives the reason Roles gives for a send-back that saved nothing', () => {
  const unseen = claims(['mon'], 4, {
    fields: [{ id: 'receipt', label: 'Receipt', type: 'yesno' }],
    steps: [
      { id: 'check', name: 'Check the claim', by: 'ana', takes: 8, days: [], uses: ['receipt'] },
      { id: 'receipt', name: 'Find the receipt', by: 'ana', takes: 4, days: [] },
      { id: 'pay', name: 'Pay', by: 'bank', takes: 1, days: ['mon'] },
    ],
  });
  const k = first(unseen);
  assert.deepEqual(holdups(unseen, k), []);
  assert.equal(
    whyBack(unseen, sentBack(unseen, runCase(unseen, k))),
    'Ana can’t see Receipt, which Check the claim uses. Roles lists this too.',
  );
});

c.done();
console.log('TIME DAY TAKEN OK');
