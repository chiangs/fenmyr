// The calls the trial of local models makes: how many, that stage 2 changes one thing at a time, and that no two in a row
// begin with the same board, which a server would read from memory.
import assert from 'node:assert';
import fs from 'node:fs';
import { LOCAL_FIGURES, TRIALLED } from '../src/shared/localFigures.ts';
import { FIGURES } from '../tools/local-trial/figures.ts';
import { type Call, keyOf, pilot, readModels, reference, stage1, stage2 } from '../tools/local-trial/matrix.ts';
import { editOf, figuresFor, sentFor } from '../tools/local-trial/sent.ts';
import { EDITS } from '../tools/local-trial/tasks.ts';
import { checks } from './support/checks.ts';

const c = checks();
const CLASSES = ['4b', '8b', '14b', '32b'] as const;
const models = readModels([
  ...Array.from({ length: 10 }, (_, i) => ({
    tag: `m${i}:q4`,
    family: `f${i % 3}`,
    class: CLASSES[i % 4],
    quant: '4bit',
  })),
  ...CLASSES.map((k, i) => ({ tag: `m${i}:q8`, family: `f${i % 3}`, class: k, quant: '8bit', of: `m${i}:q4` })),
]);
const best = ['m0:q4', 'm1:q4', 'm2:q4', 'm3:q4'];
const one = stage1(models),
  two = stage2(models, best, new Set(['m0:q4', 'm3:q4']));
const at = 'm0:q4';
const wayOf = ({ tag, window, prompt, think, temperature }: Call) => [tag, window, prompt, think, temperature];
const count = (calls: readonly Call[], is: (c: Call) => boolean) => calls.filter(is).length;

await c.check('stage 1 is every model in 4 bits on every task, five times, one way, and a few lines once', () => {
  assert.strictEqual(
    count(one, c => c.job !== 'line'),
    2_000,
  );
  assert.strictEqual(
    count(one, c => c.job === 'line'),
    50,
  );
  assert.strictEqual(new Set(one.map(keyOf)).size, 2_050, 'and none twice');
  assert.deepStrictEqual(
    [...new Set(one.filter(c => c.tag === at).map(c => JSON.stringify([c.job, ...wayOf(c)])))].sort(),
    [
      JSON.stringify(['ask', at, 16_000, 'short', false, 0.2]),
      JSON.stringify(['line', at, 16_000, 'short', false, 0.5]),
      JSON.stringify(['rewrite', at, 16_000, 'short', false, 0.5]),
    ],
  );
  assert.ok(!one.some(c => c.tag.endsWith('q8')));
});

await c.check('stage 2 runs each variation on the best of each class, and thinking only where there is any', () => {
  const mine = two.filter(c => c.tag === at || c.tag === 'm0:q8');
  const sizes = {
    temperature: count(mine, c => c.temperature === 0 || (c.job === 'rewrite' && c.temperature === 0.2)),
    thinking: count(mine, c => c.think),
    rewritesAt4k: count(mine, c => c.window === 4_000),
    at8k: count(mine, c => c.window === 8_000),
    at32k: count(mine, c => c.window === 32_000 && c.prompt === 'short'),
    full: count(mine, c => c.prompt === 'full'),
    in8bits: count(mine, c => c.tag === 'm0:q8'),
  };
  assert.deepStrictEqual(sizes, {
    temperature: 200,
    thinking: 200,
    rewritesAt4k: 30,
    at8k: 200,
    at32k: 200,
    full: 170,
    in8bits: 200,
  });
  assert.strictEqual(mine.length, 1_200);
  assert.strictEqual(two.length, 2 * 1_200 + 2 * 1_000);
  assert.strictEqual(
    new Set([...one, ...two].map(keyOf)).size,
    one.length + two.length,
    'and nothing of stage 1 again',
  );
  assert.ok(two.every(c => c.window !== 4_000 || c.job === 'rewrite'));
});

await c.check('a variation differs from the base case in one thing', () => {
  for (const c of two) {
    // today's prompt needs the largest window, so it is set beside the short one there
    const beside = c.prompt === 'full' ? 32_000 : 16_000,
      usual = c.job === 'ask' ? 0.2 : 0.5;
    const other = [
      c.tag.endsWith('q8'),
      c.window !== beside,
      c.prompt === 'full',
      c.think,
      c.temperature !== usual,
    ].filter(Boolean).length;
    assert.strictEqual(other, 1, keyOf(c));
  }
});

await c.check('no two calls in a row begin with the same board', () => {
  const boardOf = (c: Call) => c.task.split('/')[1];
  for (const calls of [one, two, one.filter(c => c.tag === 'm1:q4')])
    for (const [i, c] of calls.entries()) {
      const before = calls[i - 1];
      if (!before || JSON.stringify(wayOf(before)) !== JSON.stringify(wayOf(c)) || !boardOf(c)) continue;
      assert.notStrictEqual(boardOf(before), boardOf(c), `${i}: ${before.task}, ${c.task}`);
    }
});

await c.check('a model is loaded once for each window', () => {
  const loads = two.filter((c, i) => c.tag !== two[i - 1]?.tag || c.window !== two[i - 1]?.window);
  assert.strictEqual(loads.length, 4 * 5);
});

await c.check('the pilot is one model of each class on five tasks, and the reference every task once', () => {
  const few = pilot(models);
  assert.strictEqual(few.length, 20);
  assert.deepStrictEqual([...new Set(few.map(c => c.tag))], best);
  assert.strictEqual(reference('sonnet').length, 40);
});

await c.check('a model that thinks for too long does so for one round', () => {
  const thinking = (once: string[]) => count(stage2(models, [at], new Set([at]), new Set(once)), c => c.think);
  assert.deepStrictEqual([thinking([]), thinking([at]), thinking(['m3:q4'])], [200, 40, 200]);
});

await c.check('a model that isn’t listed is named, and one with no 8 bits beside it is run without', () => {
  const in4 = models.filter(m => m.quant === '4bit'),
    calls = stage2(in4, ['m1:q4'], new Set());
  assert.ok(calls.length && calls.every(c => c.tag === 'm1:q4'));
  assert.throws(() => stage2(models, ['m0:q8'], new Set()), /m0:q8 isn't one/);
  assert.throws(() => readModels([{ tag: 'a', family: 'b', class: '70b', quant: '4bit' }]));
});

await c.check('a call about selected cards names each of them beside the question', () => {
  const base = { window: 16_000, prompt: 'short', think: false, temperature: 0.2 } as const;
  for (const { id, selected } of EDITS) {
    const call: Call = { ...base, tag: 'm0:q4', job: 'ask', task: id, run: 1 },
      prompt = sentFor(call, { persona: '', full: () => '' })?.prompt ?? '',
      // in the board's order, since the task's own is one subject after another
      place = (card: string) => prompt.indexOf(`"id":"${card}"`),
      line = [...selected].sort((a, b) => place(a) - place(b)).join(', '),
      near = prompt.slice(prompt.lastIndexOf('>>>\n\n', prompt.indexOf('What they ask:')));
    assert.deepStrictEqual(
      [selected.every(card => near.includes(card)) && near.includes(line), /have selected/.test(near)],
      [true, selected.length > 0],
      id,
    );
  }
});

await c.check('the list of models is one that both stages can be run on', () => {
  const json: unknown = JSON.parse(
      fs.readFileSync(new URL('../tools/local-trial/models.json', import.meta.url), 'utf8'),
    ),
    list = readModels(json),
    in4 = list.filter(m => m.quant === '4bit');
  assert.strictEqual(new Set(list.map(m => m.tag)).size, list.length);
  // two or three of each size, of different families
  for (const k of CLASSES) {
    const families = in4.filter(m => m.class === k).map(m => m.family);
    assert.ok(families.length >= 2 && new Set(families).size === families.length, k);
  }
  // whichever does best
  for (const m of in4) assert.ok(stage2(list, [m.tag], new Set()).length, m.tag);
});

await c.check('each call sends the app’s prompt, and one that thinks is given room to', () => {
  const words = { persona: 'MYRA', full: (board: string, ask: string) => `FULL ${ask} ${board}` };
  for (const c of [...one.filter(c => c.tag === at && c.run === 1), ...two.filter(c => c.tag === at && c.run === 1)]) {
    const sent = sentFor(c, words);
    assert.ok(sent, `${c.task} at ${c.window} is sent`);
    assert.strictEqual(sent.format !== undefined, c.job === 'ask');
    assert.strictEqual(sent.prompt.startsWith('FULL '), c.prompt === 'full');
    if (c.job === 'line') {
      assert.ok(sent.prompt.startsWith('MYRA'));
      continue;
    }
    // a card the request calls "this" is always shown
    if (c.job === 'ask')
      for (const id of editOf(c).selected) assert.ok(sent.prompt.includes(id), `${c.task} at ${c.window}`);
    assert.strictEqual(sent.cap, figuresFor({ think: false }).jobs[c.job].answer + (c.think ? 4_000 : 0));
    assert.ok(sent.estimate + sent.cap <= c.window, `${c.task} at ${c.window}`);
  }
});

// until its result is in, and then the app's figures are the trial's and not the other way round
if (!TRIALLED)
  await c.check('the trial is run with the figures the app has', () => assert.deepStrictEqual(FIGURES, LOCAL_FIGURES));

c.done();
console.log('TRIAL MATRIX OK');
