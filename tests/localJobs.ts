// Which of Myra's jobs a local model may take, by what the job needs, the model's window and what the trial cleared.
import assert from 'node:assert';
import { LOCAL_FIGURES, type LocalFigures } from '../src/shared/localFigures.ts';
import { LOCAL_JOBS, localVerdict, type MyraJob, noteFor } from '../src/shared/localJobs.ts';
import { checks } from './support/checks.ts';

// figures of the test's own, so a trial that changes the app's changes nothing here
const { rewrite, ask } = LOCAL_FIGURES.jobs;
const figures = (cleared: boolean): LocalFigures => ({
  ...LOCAL_FIGURES,
  jobs: { rewrite: { ...rewrite, window: 4_000, cleared }, ask: { ...ask, window: 8_000, cleared } },
});
const at = (job: MyraJob, cleared = true) =>
  [4_000, 8_000, 32_000, undefined].map(context => localVerdict(job, { context }, figures(cleared)));

const c = checks();
await c.check('a job runs from its smallest window up', () => {
  assert.deepStrictEqual(at('rewrite'), ['runs', 'runs', 'runs', 'runs']);
  assert.deepStrictEqual(
    at('ask'),
    ['window', 'runs', 'runs', 'window'],
    'and a model that doesn’t say is a small one',
  );
  assert.strictEqual(localVerdict('rewrite', { context: 3_999 }, figures(true)), 'window');
});
await c.check('one the trial has not cleared is not offered, whatever the window', () => {
  assert.deepStrictEqual(at('rewrite', false), ['not-cleared', 'not-cleared', 'not-cleared', 'not-cleared']);
  assert.deepStrictEqual(at('ask', false), ['window', 'not-cleared', 'not-cleared', 'window']);
});
await c.check('a job that needs Claude needs it on any model', () => {
  const rest: MyraJob[] = ['drawFill', 'higgsQuote', 'higgsMake', 'protoBuild', 'protoExplain'];
  for (const job of rest) assert.deepStrictEqual(new Set(at(job)), new Set(['needs-claude']), job);
  assert.strictEqual(rest.length + 2, Object.keys(LOCAL_JOBS).length, 'every job is in this test');
});
await c.check('each class of computer is run with a window its jobs can use', () => {
  const { classes, jobs } = LOCAL_FIGURES;
  for (const [memory, { window }] of Object.entries(classes))
    for (const [job, { window: least }] of Object.entries(jobs)) assert.ok(window >= least, `${job} on ${memory}`);
});
await c.check('the menu says what a model is held to, and nothing of one that does it all', () => {
  const least = ask.recommended,
    note = (context: number, params?: number, cleared = true) => {
      const all = figures(true),
        jobs = { ...all.jobs, ask: { ...all.jobs.ask, cleared } };
      return noteFor({ context, params }, { ...all, jobs });
    };
  assert.strictEqual(note(8_000, least), undefined);
  assert.strictEqual(note(8_000), undefined, 'one that doesn’t say its size is judged by its window alone');
  assert.deepStrictEqual(note(8_000, least - 1), { words: 'Below the recommended size', usable: true });
  assert.deepStrictEqual(note(4_000, least), { words: 'Rewrites only', usable: true }, 'too small a window to ask');
  assert.deepStrictEqual(note(8_000, least, false), { words: 'Rewrites only', usable: true }, 'asking not cleared');
  const small = rewrite.recommended - 1;
  assert.deepStrictEqual(note(4_000, small), { words: 'Below the recommended size', usable: true }, 'even to rewrite');
  assert.deepStrictEqual(note(4_000, rewrite.recommended), { words: 'Rewrites only', usable: true });
  assert.deepStrictEqual(note(3_999, least), { words: 'Too small for Myra', usable: false });
});
c.done();
console.log('LOCAL JOBS OK');
