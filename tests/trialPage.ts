// The page on local models and the check on the app's figures, from a made-up trial: the page says what was found, and a
// figure that isn't what was found is named.
import assert from 'node:assert';
import { LOCAL_FIGURES, type LocalFigures } from '../src/shared/localFigures.ts';
import { readModels } from '../tools/local-trial/matrix.ts';
import { disagreements, pageOf, readSummary, type Trialled } from '../tools/local-trial/page.ts';
import { checks } from './support/checks.ts';

const c = checks();
const models = readModels([
  { tag: 'tiny:4b', family: 'fam', class: '4b', quant: '4bit', params: 7.5 },
  { tag: 'large:27b', family: 'fam', class: '32b', quant: '4bit', params: 27.3 },
]);
const { rewrite, ask } = LOCAL_FIGURES.jobs;
const row = (
  tag: string,
  job: 'rewrite' | 'ask',
  rate: number,
  window = 16_000,
  think = false,
  short: string[] = [],
) => ({
  tag,
  job,
  way: { window, think, temperature: LOCAL_FIGURES.jobs[job].temperature },
  calls: 5,
  right: { rate },
  done: 1_240,
  gb: tag === 'tiny:4b' ? 5.5 : 19.3,
  short,
});
const trial = (more: Partial<Trialled> = {}): Trialled =>
  readSummary({
    runs: [{ starts: [{ at: '2027-03-04T10:00:00Z', machine: { card: 'Card 9', server: 'Ollama 9' } }] }],
    picks: {
      rewrite: { '12gb': { smallest: 'tiny:4b', recommended: 'tiny:4b' } },
      ask: { '24gb': { smallest: 'large:27b', recommended: 'large:27b' } },
    },
    charsPerToken: { fam: 3 },
    rows: [
      row('tiny:4b', 'ask', 0.5, 16_000, false, ['right']),
      row('large:27b', 'ask', 0.96),
      row('large:27b', 'ask', 0.98, 16_000, true),
      row('large:27b', 'ask', 0.91, 8_000),
      row('tiny:4b', 'rewrite', 1, 8_000),
      row('tiny:4b', 'rewrite', 0.99),
      row('large:27b', 'rewrite', 1),
    ],
    ...more,
  });
const figures = (jobs: { rewrite?: object; ask?: object }, more: Partial<LocalFigures> = {}): LocalFigures => ({
  ...LOCAL_FIGURES,
  jobs: {
    rewrite: { ...rewrite, recommended: 7, ...jobs.rewrite },
    ask: { ...ask, recommended: 27, ...jobs.ask },
  },
  ...more,
});
const wrong = (jobs: Parameters<typeof figures>[0], of = trial(), more: Partial<LocalFigures> = {}) =>
  disagreements(figures(jobs, more), of, models).join('\n');

await c.check('figures that are what the trial found are left alone', () => assert.strictEqual(wrong({}), ''));

await c.check('a size that is not the recommended model’s is named', () => {
  assert.match(wrong({ rewrite: { recommended: 8 } }), /^jobs\.rewrite\.recommended is 8, and tiny:4b has 7$/);
  assert.match(wrong({ ask: { recommended: 14 } }), /^jobs\.ask\.recommended is 14, and large:27b has 27$/);
});

await c.check('a job no model does well enough can’t be offered', () => {
  const none = trial({ picks: { rewrite: trial().picks.rewrite, ask: {} } });
  assert.strictEqual(wrong({}, none), '');
  assert.match(wrong({ ask: { cleared: true } }, none), /jobs\.ask\.cleared is true, and no model reached the bar/);
});

await c.check('the recommended model has to do well as the app runs it', () => {
  const { classes } = LOCAL_FIGURES,
    window = { classes: { ...classes, '24gb': { ...classes['24gb'], window: 32_000 } } };
  assert.match(wrong({}, trial(), window), /large:27b wasn't tried at ask as the app runs it: 32000/);
  assert.match(wrong({ ask: { temperature: 0.9 } }), /large:27b wasn't tried at ask as the app runs it/);
  const rows = trial().rows.map(r => (r.tag === 'large:27b' ? { ...r, short: ['first'] } : r));
  assert.match(wrong({}, trial({ rows })), /large:27b falls short at ask/);
});

await c.check('the memory and the length of a token are the trial’s', () => {
  const { classes } = LOCAL_FIGURES;
  assert.match(
    wrong({}, trial(), { classes: { ...classes, '12gb': { ...classes['12gb'], most: 12 } } }),
    /classes\.12gb/,
  );
  assert.match(
    wrong({}, trial(), { classes: { ...classes, '24gb': { ...classes['24gb'], most: 20 } } }),
    /classes\.24gb/,
  );
  assert.match(wrong({}, trial({ charsPerToken: { fam: 2.5 } })), /charsPerToken is 3, and fam models had 2\.5/);
});

await c.check('the page has each model, what it is for and how it did', () => {
  const page = pageOf(trial(), figures({}), models);
  assert.match(page, /^\| Rewriting words in a doc \| `tiny:4b` \| 5\.5 GB \| 12 GB \|$/m);
  assert.match(page, /^\| Small changes to a board.* \| `large:27b` \| 19\.3 GB \| 24 GB \|$/m);
  assert.match(page, /^\| `tiny:4b` \| 5\.5 GB \| 50% \| 1\.2 s \| 99% \| 1\.2 s \|$/m);
  assert.match(page, /^\| `large:27b` \| 91% \| 96% \| not tried \| 98%, in 1\.2 s \|$/m);
  assert.ok(page.indexOf('\n| `large:27b` | 19.3') < page.indexOf('\n| `tiny:4b` | 5.5'), 'the best at changes first');
  assert.match(page, /On 4 March 2027, with Ollama 9 as it comes, on an Card 9/);
});

await c.check('the page says whether a board can be changed this way yet, and when no model is good enough', () => {
  const page = (cleared: boolean, of = trial()) => pageOf(of, figures({ ask: { cleared } }), models);
  assert.match(page(false), /She can't change a board with one yet/);
  assert.match(page(false), /\(not in the app yet\)/);
  assert.match(page(true), /make small changes to a board/);
  assert.doesNotMatch(page(true), /yet/);
  const none = trial({ picks: { rewrite: trial().picks.rewrite, ask: {} } });
  assert.match(page(false, none), /none does it well enough/);
});

c.done();
console.log('TRIAL PAGE OK');
