// What the trial of local models makes of its answers, from made-up runs whose figures can be worked out by hand: how often a
// model is right and how long it takes, whether that reaches the bar, and which model is then recommended.
import assert from 'node:assert';
import { readModels, stage1 } from '../tools/local-trial/matrix.ts';
import { decide, differ, fits, memoryClass, shortOf } from '../tools/local-trial/passMark.ts';
import type { About, Run } from '../tools/local-trial/raw.ts';
import { rowsOf, summaryOf } from '../tools/local-trial/summary.ts';
import { EDITS, REWRITES, type Want } from '../tools/local-trial/tasks.ts';
import { checks } from './support/checks.ts';

const c = checks();
const GB = 1e9;
// a right answer to each task but the ones that change a card's words
function rightTo(want: Want): object | undefined {
  switch (want.do) {
    case 'add':
      return { add: ['Tent', 'Hall', 'Games'].map(title => ({ title })) };
    case 'remove':
      return { remove: want.ids };
    case 'cannot':
      return { cannot: want.why };
    case 'move':
      return { move: want.ids.map((id, i) => ({ id, x: 2_550, y: i * 170 })) };
    default:
      return undefined;
  }
}
const SAID = {
  ask: EDITS.flatMap(({ id, want }) => {
    const answer = rightTo(want),
      wrong = want.do === 'cannot' && want.why === 'unclear' ? 'needs-claude' : 'unclear';
    return answer ? [{ task: id, right: JSON.stringify(answer), wrong: JSON.stringify({ cannot: wrong }) }] : [];
  }),
  // the words as they were, but for a list that is to be one no longer
  rewrite: REWRITES.map(({ id, text }) => ({
    task: id,
    right: text.replaceAll(/^- /gm, ''),
    wrong: 'Something else, of about this length.',
  })),
};
const TEMPERATURE = { rewrite: 0.5, ask: 0.2 };
type Answered = Extract<Run['outcome'], { kind: 'answered' }>;
type How = { job?: keyof typeof SAID; nth?: number; gb?: number; answer?: Partial<Answered> } & Partial<Run>;
function runOf(
  tag: string,
  run: number,
  right: boolean,
  { job = 'ask', nth = 0, gb = 8, answer = {}, ...rest }: How = {},
): Run {
  const said = SAID[job][nth] ?? assert.fail(`${job} ${nth}`);
  return {
    tag,
    window: 16_000,
    prompt: 'short',
    think: false,
    temperature: TEMPERATURE[job],
    job,
    task: said.task,
    run,
    at: '',
    chars: 4_000,
    loaded: { ms: 5_000, bytes: gb * GB, onCard: gb * GB },
    outcome: {
      kind: 'answered',
      text: right ? said.right : said.wrong,
      cut: false,
      read: 1_000,
      cached: 0,
      wrote: 100,
      ms: { load: 100, first: 500, total: 2_500 },
      spent: { reading: 400, writing: 2_000 },
      ...answer,
    },
    ...rest,
  };
}
/** Runs of ten edits each, or of the six rewrites, with as many right in each run as the list says. */
const runsOf = (tag: string, rightIn: readonly number[], how: How = {}) =>
  rightIn.flatMap((n, run) =>
    SAID[how.job ?? 'ask'].slice(0, 10).map((_, nth) => runOf(tag, run + 1, nth < n, { ...how, nth })),
  );
const rowOf = (runs: readonly Run[]) => {
  const rows = rowsOf(runs);
  assert.strictEqual(rows.length, 1);
  return rows[0] ?? assert.fail();
};
const models = readModels([
  { tag: 'small', family: 'a', class: '4b', quant: '4bit' },
  { tag: 'small:q8', family: 'a', class: '4b', quant: '8bit', of: 'small' },
  { tag: 'other', family: 'b', class: '4b', quant: '4bit' },
  { tag: 'other:q8', family: 'b', class: '4b', quant: '8bit', of: 'other' },
  { tag: 'middle', family: 'a', class: '8b', quant: '4bit' },
  { tag: 'big', family: 'b', class: '32b', quant: '4bit' },
]);
const about: About = {
  v: 1,
  stage: 'stage-1',
  starts: [{ at: '', commit: '', machine: { card: '', processor: '', memoryGB: 1, system: '', server: '' } }],
};
const sumOf = (...runs: Run[][]) => summaryOf([about], runs.flat(), models, []);

await c.check('a rate has the lowest and the highest of its runs beside it', () => {
  const { calls, right, usable, misses } = rowOf(runsOf('small', [10, 8, 9]));
  assert.strictEqual(calls, 30);
  assert.deepStrictEqual(right, { rate: 0.9, low: 0.8, high: 1 });
  assert.deepStrictEqual(usable, { rate: 1, low: 1, high: 1 });
  assert.deepStrictEqual(misses, {
    'decline/medium': { 'said unclear': 1 },
    'unclear/medium': { 'said needs-claude': 2 },
  });
});

await c.check('times are the middle ones, and none is of a prompt the server still had', () => {
  const times = [1_000, 2_000, 9_000].map((first, i) =>
    runOf('small', i, true, { answer: { ms: { load: 0, first, total: first + 1_000 } } }),
  );
  const kept = [1, 2, 3, 4].map(i =>
    runOf('small', i, true, { answer: { cached: 600, ms: { load: 0, first: 10, total: 1_010 } } }),
  );
  const row = rowOf([...times, ...kept]);
  const reloaded = runOf('small', 9, true, { answer: { ms: { load: 9_000, first: 9_500, total: 11_500 } } });
  const two = rowOf([runOf('small', 1, true), reloaded]);
  assert.deepStrictEqual(
    [two.done, two.first, two.calls, two.right.rate],
    [2_500, 500, 2, 1],
    'nor one it was loaded in',
  );
  const partly = [1, 2].map(i => runOf('small', i, true, { answer: { cached: 300 } }));
  assert.strictEqual(rowOf(partly).first, 500, 'a few words that every prompt begins with are no matter');
  assert.strictEqual(row.first, 2_000);
  assert.strictEqual(row.done, 3_000);
  // 1,000 tokens read in 400 ms; 100 written in 2 s
  assert.deepStrictEqual([row.reads, row.writes], [2_500, 50]);
  assert.deepStrictEqual(rowOf(kept).short, ['done', 'first'], 'and with no other it has no time');
  assert.strictEqual(row.load, 5_000);
});

await c.check('a model takes the memory the card says, where the card was asked', () => {
  const loaded = { ms: 5_000, bytes: GB, onCard: GB };
  const { gb, memory } = rowOf([runOf('small', 1, true, { loaded: { ...loaded, card: 12 * GB } })]);
  assert.deepStrictEqual([gb, memory], [12, '24gb']);
  assert.strictEqual(rowOf([runOf('small', 1, true, { loaded })]).gb, 1);
  const grew = [undefined, 9 * GB, 11 * GB, 10 * GB].map((card, i) =>
    runOf('small', i, true, { loaded: card ? { ...loaded, card } : loaded }),
  );
  assert.strictEqual(rowOf(grew).gb, 11, 'the most it took');
});

await c.check('a call that failed or was too long counts against the model, and has no time', () => {
  const refused = runOf('small', 1, true, { outcome: { kind: 'refused', by: 'app' } }),
    failed = runOf('small', 1, true, { outcome: { kind: 'failed', code: 'timeout', why: '' } });
  const row = rowOf([runOf('small', 1, true), refused, failed, runOf('small', 1, true)]);
  assert.deepStrictEqual([row.right.rate, row.usable.rate, row.refused, row.done], [0.5, 0.5, 1, 2_500]);
  assert.deepStrictEqual(rowOf([failed]).short, ['usable', 'right', 'done', 'first']);
});

await c.check('each way a model is run has a row of its own', () => {
  const ways = [{}, { window: 8_000 }, { prompt: 'full' as const }, { think: true }, { temperature: 0 }];
  assert.strictEqual(rowsOf(ways.flatMap(way => runsOf('small', [10], way))).length, ways.length);
});

await c.check('the bar is what the issue says, at a third of the time on this card', () => {
  const rate = (r: number) => ({ rate: r, low: r, high: r });
  const edit = { usable: rate(0.95), right: rate(0.85), done: 10_000, first: 1_666 };
  assert.deepStrictEqual(shortOf('ask', edit), []);
  assert.deepStrictEqual(shortOf('ask', { ...edit, usable: rate(0.94) }), ['usable']);
  assert.deepStrictEqual(shortOf('ask', { ...edit, right: rate(0.84) }), ['right']);
  assert.deepStrictEqual(shortOf('ask', { ...edit, done: 10_001 }), ['done']);
  assert.deepStrictEqual(shortOf('ask', { ...edit, first: 1_667 }), ['first']);
  const rewrite = { usable: rate(0), right: rate(0.95), done: 3_333, first: 1_666 };
  assert.deepStrictEqual(shortOf('rewrite', rewrite), []);
  assert.deepStrictEqual(shortOf('rewrite', { ...rewrite, first: 1_667 }), ['first']);
  assert.deepStrictEqual(shortOf('rewrite', { ...rewrite, right: rate(0.94), done: 3_334 }), ['right', 'done']);
});

await c.check('edits ship when a model for 12 GB reaches the bar, and say so when only one for 24 GB does', () => {
  assert.deepStrictEqual([10, 10.1, 21, 21.1].map(memoryClass), ['12gb', '24gb', '24gb', 'over']);
  const in12 = { memory: '12gb' as const, short: [] },
    in24 = { memory: '24gb' as const, short: [] };
  assert.strictEqual(decide([in24, in12]), 'ship');
  assert.strictEqual(decide([in24, { ...in12, short: ['right'] }]), 'ship-for-24gb');
  assert.strictEqual(decide([{ memory: 'over', short: [] }]), 'rewriting-only');
  assert.strictEqual(decide([]), 'rewriting-only');
});

await c.check('a gap inside the spread of the runs is no difference, and the smaller model is then recommended', () => {
  const wide = { rate: 0.9, low: 0.8, high: 1 },
    full = { rate: 1, low: 1, high: 1 };
  assert.ok(!differ(wide, full) && !differ(full, wide));
  assert.ok(differ({ rate: 0.9, low: 0.9, high: 0.9 }, { rate: 1, low: 1, high: 1 }));
  const middle = runsOf('middle', [10, 10], { gb: 9 });
  const near = sumOf(runsOf('small', [8, 10], { gb: 4 }), middle),
    far = sumOf(runsOf('small', [9, 9], { gb: 4 }), middle);
  assert.deepStrictEqual(near.picks.ask['12gb'], { smallest: 'small', recommended: 'small' });
  assert.deepStrictEqual(far.picks.ask['12gb'], { smallest: 'small', recommended: 'middle' });
});

await c.check('a computer with 24 GB can run what one with 12 can, and is offered it when it does as well', () => {
  assert.ok(fits('12gb', '12gb') && fits('12gb', '24gb') && fits('24gb', '24gb'));
  assert.ok(!fits('24gb', '12gb') && !fits('over', '24gb') && !fits(undefined, '24gb'));
  const big = runsOf('big', [10, 10], { gb: 20 }),
    sum = sumOf(big, runsOf('small', [10, 10], { gb: 4 }));
  assert.deepStrictEqual(sum.picks.ask['24gb'], { smallest: 'small', recommended: 'small' });
  const better = sumOf(big, runsOf('small', [9, 9], { gb: 4 }));
  assert.deepStrictEqual(better.picks.ask['24gb'], { smallest: 'small', recommended: 'big' });
});

await c.check('the edits written later have a share of their own', () => {
  const at = (task: string, right: boolean) => ({
      ...runOf('small', 1, right),
      task,
      outcome: { ...runOf('small', 1, right).outcome, text: right ? adds : '{}' },
    }),
    adds = JSON.stringify({ add: ['Hall', 'Tent'].map(title => ({ title })) }),
    later = [
      at('add/cottage-2', true),
      { ...at('add/cottage-2', false), run: 2 },
      { ...at('add/cottage-2', false), run: 3 },
    ];
  assert.strictEqual(rowOf([...later, runOf('small', 1, true), runOf('small', 2, true)]).later, 1 / 3);
  assert.strictEqual(rowOf([runOf('small', 1, true)]).later, undefined);
});

await c.check('what today’s prompt for Claude scored is no part of a summary, since it asks for another answer', () => {
  const rows = sumOf(runsOf('small', [10]), runsOf('small', [0], { prompt: 'full' })).rows;
  assert.deepStrictEqual(
    rows.map(r => r.way.prompt),
    ['short'],
  );
});

await c.check('nothing is decided from a stage that isn’t finished, or from a call that is there twice', () => {
  const list = models.slice(0, 1),
    all = stage1(list).map(call => ({ ...runOf('small', 1, true), ...call }));
  assert.strictEqual(summaryOf([about], all, list).rows.length, 2, 'and none for the lines in Myra’s voice');
  assert.throws(() => summaryOf([about], all.slice(0, -3), list), /isn't finished.*small \(3\)/);
  assert.throws(() => summaryOf([about], all, models), /other \(205\)/, 'a model that was never run');
  assert.throws(() => summaryOf([about], [...all, ...all.slice(0, 1)], list), /more than one of these folders/);
});

await c.check('a model partly off the graphics card says so, and Claude takes no memory', () => {
  const half = rowOf([runOf('big', 1, true, { loaded: { ms: 1, bytes: 9 * GB, onCard: 4.5 * GB } })]);
  assert.deepStrictEqual([half.gb, half.onCard, half.memory], [9, 0.5, '12gb']);
  const claude = rowOf([runOf('sonnet', 1, true, { loaded: undefined })]);
  assert.deepStrictEqual([claude.gb, claude.onCard, claude.memory], [undefined, undefined, undefined]);
});

await c.check('an answer with a change that can’t be made is counted', () => {
  const text = '{"add":[{"title":"A"},{"title":"B"},{"title":"C"}],"remove":["zzzzzzzz"]}';
  const row = rowOf([runOf('small', 1, true, { answer: { text } }), runOf('small', 2, true)]);
  assert.deepStrictEqual([row.skipped, row.right.rate], [1, 0.5]);
});

await c.check('only a model that reaches the bar is picked, for its own memory and job', () => {
  const sum = sumOf(
    runsOf('small', [5, 5], { gb: 4 }),
    runsOf('big', [10, 10], { gb: 20 }),
    runsOf('small', [10, 10], { gb: 4, job: 'rewrite' }),
  );
  assert.strictEqual(sum.edits, 'ship-for-24gb');
  assert.strictEqual(sum.picks.ask['12gb'], undefined);
  assert.deepStrictEqual(sum.picks.ask['24gb'], { smallest: 'big', recommended: 'big' });
  assert.deepStrictEqual(sum.picks.rewrite['12gb'], { smallest: 'small', recommended: 'small' });
});

await c.check('the picks rest on the base case in 4 bits, and not on a variation, 8 bits or Claude', () => {
  const perfect = [10, 10];
  const sum = sumOf(
    runsOf('small', perfect, { think: true }),
    runsOf('small', perfect, { window: 8_000 }),
    runsOf('small:q8', perfect),
    runsOf('sonnet', perfect, { loaded: undefined }),
  );
  assert.strictEqual(sum.edits, 'rewriting-only');
  assert.deepStrictEqual(sum.best, []);
  assert.strictEqual(sum.rows.length, 4, 'and they are still in the figures');
});

await c.check('stage 2 is given the best of each size', () => {
  const sum = sumOf(runsOf('small', [7]), runsOf('other', [8]), runsOf('middle', [10]), runsOf('big', [10]));
  assert.deepStrictEqual(sum.best, ['other', 'middle', 'big']);
  const both = sumOf(
    runsOf('small', [7]),
    runsOf('small', [10], { job: 'rewrite' }),
    runsOf('other', [8]),
    runsOf('other', [1], { job: 'rewrite' }),
  );
  assert.deepStrictEqual(both.best, ['small'], 'over both jobs');
});

await c.check('how long a token is comes from what the servers read, for each family', () => {
  const sum = sumOf(
    runsOf('small', [1], { answer: { read: 1_000 } }),
    runsOf('middle', [1], { answer: { read: 1_000 } }),
    runsOf('big', [1], { answer: { read: 1_600 } }),
    [runOf('big', 2, true, { outcome: { kind: 'refused', by: 'server' } })],
  );
  assert.deepStrictEqual(sum.charsPerToken, { a: 4, b: 2.5 });
});

c.done();
console.log('TRIAL SUMMARY OK');
