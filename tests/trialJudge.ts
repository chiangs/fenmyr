// The judge of the trial of local models, with a stand-in for Claude: what it is told and what it is not, a judge that is
// stopped and started again, and what its scores come to.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atOnce } from '../tools/local-trial/atOnce.ts';
import { agreementOf, pickFor, readMarks, sampleText } from '../tools/local-trial/handMarks.ts';
import {
  answerOf,
  answersOf,
  batchesOf,
  plantedFor,
  readScores,
  runJudge,
  type Verdict,
  verdictsIn,
} from '../tools/local-trial/judge.ts';
import type { Run } from '../tools/local-trial/raw.ts';
import { rewriteOf } from '../tools/local-trial/sent.ts';
import { BOARDS } from '../tools/local-trial/tasks.ts';
import { judgedFigures, lengthPull, scoresOf } from '../tools/local-trial/verdicts.ts';
import { checks } from './support/checks.ts';

const c = checks();
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-trial-judge-'));

const TAGS = { rewrite: ['secret-a:4b', 'secret-b:27b'], ask: ['secret-b:27b'] };
function runOf(tag: string, task: string, run: number, text: string, more: Partial<Run> = {}): Run {
  const job = task.includes('/') ? 'ask' : 'rewrite';
  return {
    tag,
    window: 16_000,
    prompt: 'short',
    think: false,
    temperature: job === 'ask' ? 0.2 : 0.5,
    job,
    task,
    run,
    at: '',
    chars: 0,
    outcome: {
      kind: 'answered',
      text,
      cut: false,
      read: 1,
      cached: 0,
      wrote: 1,
      ms: { load: 0, first: 1, total: 1 },
      spent: { reading: 0, writing: 0 },
    },
    ...more,
  };
}
const words = rewriteOf({ task: 'grammar' }).text;
const said = (more: string) => `${words} ${more}`;
const notes = (...titles: string[]) =>
  JSON.stringify({ add: titles.map(title => ({ title, body: `About ${title}.` })) });
const RUNS = [
  runOf('secret-a:4b', 'grammar', 1, said('Good.')),
  runOf('secret-a:4b', 'grammar', 2, said('Bad.')),
  // the same as the other model's
  runOf('secret-b:27b', 'grammar', 1, said('Good.')),
  // it lost the names, so it is wrong by rule
  runOf(
    'secret-b:27b',
    'grammar',
    2,
    'We were at the sea, and it was windy there. We ate lunch and walked back to the car again after that.',
  ),
  runOf('secret-b:27b', 'add/small', 1, notes('Tarpaulin', 'School hall', 'Umbrellas')),
  // not judged: another model, another kind of edit, and another way of running it
  runOf('other:8b', 'grammar', 1, said('Other.')),
  runOf('secret-b:27b', 'decline/medium', 1, '{"cannot":"needs-claude"}'),
  runOf('secret-b:27b', 'grammar', 1, said('Eight.'), { window: 8_000 }),
];
const ANSWERS = answersOf(RUNS, TAGS);

// a Claude that keeps what has "Good" or "Tarpaulin" in it
type Reply = (scores: { label: string; why: string; score: number }[]) => string;
function judging(reply: Reply = scores => JSON.stringify(scores)) {
  const prompts: string[] = [],
    asked: unknown[] = [];
  const runClaude = async (prompt: string, offer: unknown, _timeout: number, options: { model?: unknown }) => {
    prompts.push(prompt);
    asked.push({ offer, model: options.model });
    const given = [...prompt.matchAll(/<answer label="(\w+)">\n([\s\S]*?)\n<\/answer>/g)];
    return reply(
      given.map(([, label = '', text = '']) => ({ label, why: 'So.', score: /Good|Tarpaulin/.test(text) ? 5 : 2 })),
    );
  };
  return { host: { runClaude, NONE: { builtin: [], grants: [] } }, prompts, asked };
}
let folders = 0;
const fresh = () => path.join(work, `judge-${++folders}`);
const judge = (dir: string, { host }: ReturnType<typeof judging>, answers = ANSWERS) =>
  runJudge(answers, { host, dir, signal: new AbortController().signal, say: () => {} });
const labelsIn = (prompts: readonly string[]): string[] => prompts.join().match(/(?<=<answer label=")\w+/g) ?? [];

await c.check('each different right answer is judged once, beside one that should fail', () => {
  const texts = (task: string) => ANSWERS.filter(a => a.task === task).map(a => a.text);
  assert.deepStrictEqual(texts('grammar'), [said('Good.'), said('Bad.'), words]);
  assert.strictEqual(texts('add/small').length, 2);
  assert.strictEqual(ANSWERS.length, 5);
});

await c.check('the judge is never told which model wrote an answer, or that one was planted', async () => {
  const claude = judging(),
    dir = fresh();
  await judge(dir, claude);
  const all = claude.prompts.join('\n');
  for (const word of ['secret', '4b', '27b', 'model', 'planted', 'gemma', 'qwen']) assert.ok(!all.includes(word), word);
  assert.ok(!fs.readFileSync(path.join(dir, 'judged.jsonl'), 'utf8').includes('secret'));
});

await c.check('it has no tools, and is asked as Opus', async () => {
  const claude = judging();
  await judge(fresh(), claude);
  for (const how of claude.asked)
    assert.deepStrictEqual(how, { offer: { builtin: [], grants: [] }, model: { provider: 'claude-code', id: 'opus' } });
});

await c.check('the labels differ from one judging to the next', async () => {
  const [one, two] = [judging(), judging()];
  await judge(fresh(), one);
  await judge(fresh(), two);
  assert.strictEqual(labelsIn(one.prompts).length, 10);
  const shared = labelsIn(one.prompts).filter(l => labelsIn(two.prompts).includes(l));
  assert.ok(shared.length < 3, `shared: ${shared.join()}`);
});

await c.check('nothing in a label says that its answer was planted', async () => {
  const claude = judging();
  for (let i = 0; i < 12; i++)
    await judge(
      fresh(),
      claude,
      ANSWERS.filter(a => a.task === 'grammar'),
    );
  const of = (text: string) =>
    claude.prompts
      .flatMap(p => p.match(/<answer label="\w+">\n[\s\S]*?\n<\/answer>/g) ?? [])
      .filter(a => a.endsWith(`\n${text}\n</answer>`))
      .map(a => a.slice(15, 19));
  const planted = of(words);
  assert.strictEqual(planted.length, 24);
  for (const at of [0, 1, 2, 3]) assert.ok(new Set(planted.map(l => l[at])).size > 4, `${at}: ${planted.join()}`);
});

await c.check('many answers to one task are split, and none is left out or asked twice', () => {
  const many = Array.from({ length: 30 }, (_, i) => runOf('secret-a:4b', 'grammar', i, said(`Good ${i}.`))),
    batches = batchesOf(answersOf(many, TAGS), []),
    ids = (round: number) => batches.filter(b => b.round === round).flatMap(b => b.answers.map(a => a.id));
  assert.ok(batches.every(b => b.answers.length <= 12 && b.answers.length > 8));
  for (const round of [1, 2]) assert.deepStrictEqual([ids(round).length, new Set(ids(round)).size], [31, 31]);
  assert.notDeepStrictEqual(ids(1), ids(2), 'other company in the second round');
});

await c.check('a judge that is stopped goes on with what is left', async () => {
  const dir = fresh(),
    only = (task: string) => ANSWERS.filter(a => a.task === task);
  await judge(dir, judging(), only('grammar'));
  const claude = judging();
  await judge(dir, claude);
  assert.strictEqual(claude.prompts.length, 2);
  assert.ok(claude.prompts.every(p => p.includes('Tarpaulin')));
  const again = judging();
  await judge(dir, again);
  assert.strictEqual(again.prompts.length, 0);
});

await c.check('a score given on other terms is left out', async () => {
  const dir = fresh(),
    file = path.join(dir, 'judged.jsonl');
  await judge(dir, judging());
  assert.strictEqual(verdictsIn(dir).length, 10);
  const [first = '', ...rest] = fs.readFileSync(file, 'utf8').split('\n');
  fs.writeFileSync(file, [first.replace(/"asked":"\w+"/, '"asked":"old"'), ...rest].join('\n'));
  assert.strictEqual(verdictsIn(dir).length, 9);
});

await c.check('a reply without a score for each label is asked for once more, and then ends it', async () => {
  let calls = 0;
  const once = judging(scores => JSON.stringify(calls++ ? scores : scores.slice(1)));
  await judge(
    fresh(),
    once,
    ANSWERS.filter(a => a.task === 'add/small'),
  );
  assert.strictEqual(once.prompts.length, 3);
  const dir = fresh();
  await assert.rejects(
    judge(
      dir,
      judging(() => 'I would rather not.'),
    ),
    /gave no score for each answer/,
  );
  assert.deepStrictEqual(verdictsIn(dir), []);
});

await c.check('nothing more is asked once a call has failed', async () => {
  let begun = 0;
  await assert.rejects(
    atOnce(2, [1, 2, 3, 4, 5, 6], async n => {
      begun++;
      await Promise.resolve();
      if (n === 1) throw new Error('no plan left');
    }),
    /no plan left/,
  );
  assert.ok(begun < 5, `${begun} begun`);
});

await c.check('a reply is read only when it is whole', () => {
  const score = (label: string, n: number) => ({ label, why: 'It [really] is.', score: n });
  const read = (list: unknown) => readScores(`Here:\n${JSON.stringify(list)}\n`, ['AB', 'CD'])?.length;
  assert.strictEqual(read([score('AB', 1), score('CD', 5)]), 2);
  for (const bad of [
    [score('AB', 1)],
    [score('AB', 1), score('AB', 2)],
    [score('AB', 1), score('XX', 2)],
    [score('AB', 1), score('CD', 6)],
    [score('AB', 1), score('CD', 2.5)],
    [score('AB', 1), score('CD', 2), score('CD', 3)],
  ])
    assert.strictEqual(read(bad), undefined, JSON.stringify(bad));
});

const verdict = (round: number, run: Run, score: number, why = ''): Verdict => {
  const a = answerOf(run) ?? assert.fail('not judged');
  return { round, answer: a.id, job: a.job, task: a.task, text: a.text, asked: '', label: '', score, why, at: '' };
};
const good = RUNS[0] ?? assert.fail(),
  bad = RUNS[1] ?? assert.fail();

await c.check('a model’s figure counts what is wrong by rule and what the judge would not keep', async () => {
  const dir = fresh();
  await judge(dir, judging());
  const { rows, planted, steady, lengthPull } = judgedFigures(RUNS, TAGS, verdictsIn(dir));
  assert.deepStrictEqual(
    rows.map(r => [r.tag, r.job, r.calls, r.kept.rate, r.kept.low, r.kept.high, r.score, Object.keys(r.short)]),
    [
      ['secret-a:4b', 'rewrite', 2, 0.5, 0, 1, 3.5, ['grammar']],
      ['secret-b:27b', 'rewrite', 2, 0.5, 0, 1, 5, []],
      ['secret-b:27b', 'ask', 1, 1, 1, 1, 5, []],
    ],
  );
  assert.deepStrictEqual([planted, steady], [{ answers: 2, passed: 0 }, 1]);
  // the longer of its two is the better, and the planted ones would blur that
  assert.strictEqual(Number(lengthPull.rewrite.toFixed(6)), 1);
});

await c.check('what the judge can’t be believed on is counted', () => {
  const planted = (task: string, score: number) => {
      const a = plantedFor(task.includes('/') ? 'ask' : 'rewrite', task);
      return [1, 2].map(round => ({ ...verdict(round, good, score), ...a, answer: a.id }));
    },
    runs = [good, bad],
    of = (one: number, two: number) =>
      judgedFigures(runs, { rewrite: ['secret-a:4b'], ask: [] }, [
        ...[1, 2].map(round => verdict(round, good, 5)),
        verdict(1, bad, one),
        verdict(2, bad, two),
        ...planted('grammar', one),
      ]);
  const split = of(4, 3);
  assert.deepStrictEqual([split.steady, split.planted], [0.5, { answers: 1, passed: 1 }]);
  // 3 and 4 make 3.5, which isn't kept
  assert.deepStrictEqual(
    [split.rows[0]?.kept.rate, of(4, 4).rows[0]?.kept.rate, of(3, 3).rows[0]?.kept.rate],
    [0.5, 1, 0.5],
  );
});

await c.check('a model with nothing right has no score, and not one that can’t be read', () => {
  const { rows, steady } = judgedFigures(
    [runOf('secret-a:4b', 'grammar', 1, 'No.')],
    { rewrite: ['secret-a:4b'], ask: [] },
    [],
  );
  assert.deepStrictEqual([rows[0]?.kept.rate, rows[0]?.score, steady], [0, undefined, undefined]);
});

await c.check('the reason given is of the worst answer to that task', () => {
  const other = runOf('secret-a:4b', 'grammar', 3, said('Worse.')),
    { rows } = judgedFigures([good, bad, other], { rewrite: ['secret-a:4b'], ask: [] }, [
      ...[1, 2].flatMap(round => [
        verdict(round, good, 5, 'fine'),
        verdict(round, bad, 3, 'dull'),
        verdict(round, other, 1, 'wrong'),
      ]),
      ...[1, 2].map(round => ({ ...verdict(round, good, 1), answer: plantedFor('rewrite', 'grammar').id })),
    ]);
  assert.deepStrictEqual(rows[0]?.short, { grammar: { answers: 2, why: 'wrong' } });
});

await c.check('the judge is told whether the notes are to say something new', async () => {
  const told = async (task: string, text: string) => {
    const claude = judging();
    await judge(fresh(), claude, answersOf([runOf('secret-b:27b', task, 1, text)], TAGS));
    return claude.prompts.join();
  };
  const ideas = await told('add/small', notes('Tarpaulin', 'School hall', 'Umbrellas')),
    known = await told('add/medium', notes('Cake', 'Till', 'Ramp'));
  assert.ok(
    ideas.includes('something the board does not say yet') && !ideas.includes('a note that repeats it is right'),
  );
  assert.ok(
    known.includes('a note that repeats it is right') && !known.includes('something the board does not say yet'),
  );
});

await c.check('a note says its group by name, to the judge and to the person', () => {
  const beds = BOARDS.grouped.cards?.find(x => x.type === 'collection') ?? assert.fail(),
    add = ['Peas', 'Pumpkins', 'Leeks'].map(title => ({ title, in: beds.id })),
    a = answerOf(runOf('secret-b:27b', 'add/grouped', 1, JSON.stringify({ add })));
  assert.match(a?.text ?? '', /In the group: Beds/);
  assert.ok(!a?.text.includes(beds.id));
});

await c.check('an answer the two rounds disagree on is kept only when they make 4 between them', () => {
  const answers = [good, bad].map(r => answerOf(r) ?? assert.fail()),
    scores = scoresOf(answers, [verdict(1, good, 5), verdict(2, good, 3), verdict(1, bad, 4), verdict(2, bad, 3)]);
  assert.deepStrictEqual([...scores.values()], [4, 3.5]);
  assert.throws(() => scoresOf(answers, [verdict(1, good, 5), verdict(2, good, 3)]), /1 answers aren't judged yet/);
  assert.throws(() => scoresOf(answers.slice(0, 1), [verdict(1, good, 5), verdict(1, good, 5)]), /aren't judged yet/);
});

await c.check('a judge that likes length shows it, and one that does not shows none', () => {
  const of = (lengths: number[]) =>
      lengths.map((n, i) => ({ id: `${i}`, job: 'rewrite' as const, task: 't', text: 'x'.repeat(n) })),
    pull = (...scores: number[]) => lengthPull(of([10, 20, 30]), new Map(scores.map((s, i) => [`${i}`, s])));
  assert.deepStrictEqual([pull(1, 2, 3), pull(3, 2, 1), pull(4, 4, 4)].map(Math.round), [1, -1, 0]);
});

await c.check('the marks made by hand are counted, and the file says nothing of the judge', () => {
  const verdicts = [1, 2].flatMap(round => [verdict(round, good, 5, 'Fine work'), verdict(round, bad, 2, 'Poor work')]),
    text = sampleText(pickFor(verdicts, 40));
  assert.ok(text.includes(said('Good.')) && text.includes(said('Bad.')));
  for (const told of ['secret', 'Fine', 'Poor', 'score']) assert.ok(!text.includes(told), told);
  assert.strictEqual(readMarks(text, verdicts).size, 0);
  const marks = readMarks(text.replaceAll(/^(Keep \w+\?).*$/gm, '$1 Yes'), verdicts);
  assert.deepStrictEqual(agreementOf(marks, verdicts), { marked: 2, agreed: 1, judgeMilder: 0, judgeStricter: 1 });
  assert.throws(() => readMarks(text.replace(/^(Keep \w+\?).*$/m, '$1 perhaps'), verdicts), /Write y or n/);
  assert.throws(() => readMarks('Keep zzzzzz? y', verdicts), /no answer zzzzzz/);
});

await c.check('a planted answer is never in the sample, and half of it is what the judge would not keep', () => {
  const many = Array.from({ length: 20 }, (_, i) => runOf('secret-a:4b', 'grammar', i, said(`Number ${i}.`))),
    planted = plantedFor('rewrite', 'grammar'),
    verdicts = [1, 2].flatMap(round => [
      ...many.map((r, i) => verdict(round, r, i < 8 ? 2 : 5)),
      { ...verdict(round, good, 1), answer: planted.id, text: planted.text },
    ]),
    picked = pickFor(verdicts, 10);
  assert.deepStrictEqual(
    picked.map(v => v.answer),
    picked.map(v => v.answer).sort(),
    'the order says nothing',
  );
  assert.ok(!picked.some(v => v.answer === planted.id));
  assert.deepStrictEqual([picked.length, picked.filter(v => v.score === 2).length], [10, 5]);
  assert.strictEqual(pickFor(verdicts, 40).length, 20);
});

await c.check('notes are marked with their board beside them, and left out where nobody could read it', () => {
  const of = (task: string) => runOf('secret-b:27b', task, 1, notes('Tarpaulin', 'School hall', 'Umbrellas')),
    picked = pickFor(
      [1, 2].flatMap(round => [verdict(round, of('add/small'), 5), verdict(round, of('add/large'), 5)]),
      40,
    );
  assert.deepStrictEqual(
    picked.map(v => v.task),
    ['add/small'],
  );
  assert.match(sampleText(picked), /^- Bouncy castle/im);
});

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('TRIAL JUDGE OK');
