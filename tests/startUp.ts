// Start-up with no app: a step that throws is reported by its name and the steps after it still start, a step listed
// twice is reported and not started again, and the real list in src/web/main.ts names each imported start-up function
// exactly once.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { runSteps, StartUpError, type Step } from '../src/web/app/startUp.ts';
import { checks } from './support/checks.ts';

const c = checks();

const run = (steps: Step[]) => {
  const reported: StartUpError[] = [];
  runSteps(steps, f => reported.push(f));
  return reported;
};

await c.check('a step that throws is reported by its name, and the next one still starts', () => {
  const started: string[] = [];
  const thrown = new Error('no #stage');
  const reported = run([
    ['first', () => started.push('first')],
    [
      'second',
      () => {
        throw thrown;
      },
    ],
    ['third', () => started.push('third')],
  ]);
  assert.deepStrictEqual(started, ['first', 'third']);
  assert.strictEqual(reported.length, 1);
  const [failure] = reported;
  assert.ok(failure instanceof StartUpError);
  assert.strictEqual(failure.step, 'second');
  assert.strictEqual(failure.message, 'second did not start: no #stage');
  assert.strictEqual(failure.cause, thrown);
  assert.strictEqual(failure.stack, thrown.stack, 'the stack is where the step threw');
});

await c.check('a throw that is not an Error is reported with its words', () => {
  const reported = run([
    [
      'odd',
      () => {
        throw 'plain words';
      },
    ],
  ]);
  assert.strictEqual(reported[0]?.message, 'odd did not start: plain words');
});

await c.check('a function or a name listed twice is reported and not started again', () => {
  let count = 0;
  const once = () => {
    count++;
  };
  const reported = run([
    ['once', once],
    ['again', once],
    ['once', () => {}],
  ]);
  assert.strictEqual(count, 1);
  assert.deepStrictEqual(
    reported.map(f => f.message),
    ['again did not start: it is listed twice', 'once did not start: it is listed twice'],
  );
});

await c.check('main.ts lists every start-up function it imports, each once under its own name', () => {
  const main = fs.readFileSync(path.join(import.meta.dirname, '../src/web/main.ts'), 'utf8');
  const list = main.slice(main.indexOf('const STEPS'));
  const entries = [...list.matchAll(/^ {2}\['([^']+)', (\w+)\],$/gm)].map(m => ({ name: m[1], start: m[2] }));
  assert.ok(entries.length > 50, `found ${entries.length} steps; the list's shape changed, so update this test`);
  const twice = (xs: (string | undefined)[]) => xs.filter((x, i) => xs.indexOf(x) !== i);
  assert.deepStrictEqual(twice(entries.map(e => e.name)), [], 'a name is used twice');
  assert.deepStrictEqual(twice(entries.map(e => e.start)), [], 'a function is listed twice');
  // what runs outside the list, and the list's own parts
  const outside = new Set(['initErrorLog', 'initBridge', 'runSteps']);
  const imported = [...main.matchAll(/^import \{ ([^}]+) \} from/gm)]
    .flatMap(m => (m[1] ?? '').split(','))
    .map(s => s.trim())
    .filter(s => s && !s.startsWith('type ') && !outside.has(s));
  const listed = new Set(entries.map(e => e.start));
  assert.deepStrictEqual(
    imported.filter(f => !listed.has(f)),
    [],
    'imported but not in the list',
  );
});

c.done();
