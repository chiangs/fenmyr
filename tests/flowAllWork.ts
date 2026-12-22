// A step that says all of it is someone's work (`allWork`, flow.ts), with no app. It is the whole-step guess said by a card, the
// request or a control: the engine holds one of the role's people for the hours they work in the step's time, exactly as the
// guess does, so the runs are the same, and it is no guess, so it is not asked, not tried and not counted. It reads from
// flow.json beside `work` and never with it, and a flow written before it reads as it did. A control says it as "all" in the
// control for the step's work, which a number replaces and null takes away; a build's `allWork` that no card or request gave
// is taken off, and the builder is told to write it.
import assert from 'node:assert';
import fs from 'node:fs';
import { assumptions, keyOf } from '../src/kit/process/engine/assumptions.ts';
import type { BoardBrief } from '../src/kit/process/engine/board.ts';
import type { Flow } from '../src/kit/process/engine/flow.ts';
import { guessesOf } from '../src/kit/process/engine/guesses.ts';
import { numberLines } from '../src/kit/process/engine/numberWords.ts';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { withTweaks } from '../src/kit/process/engine/tweaks.ts';
import { unasked } from '../src/kit/process/engine/unasked.ts';
import { workIn } from '../src/kit/process/engine/work.ts';
import { workFlow } from '../src/kit/process/engine/workTry.ts';
import { changeLines } from '../src/kit/process/views/compareWords.ts';
import { assumedOf } from '../src/kit/process/views/simAssume.ts';
import { doneAll } from '../src/kit/process/views/simDone.ts';
import { defaultEnd, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { type Say, sayOf } from '../src/kit/process/views/simWords.ts';
import { workAskOf } from '../src/kit/process/views/workAsk.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';
import { contractsRaw } from './support/simContracts.ts';
import type { Raw } from './support/simFlow.ts';

const c = checks();

const ALL: Raw = { allWork: true, workSaid: { cards: ['w'] } };
const contracts = (review: Raw = {}): Flow => readFlow(contractsRaw(2, review));
const GUESSED = ' All of “Legal review” counts as Legal’s work, which is a guess.';
const withoutGuess = (say: Say): Say => ({ ...say, line: say.line.replace(GUESSED, '') });
const review = (flow: Flow) => flow.steps.find(s => s.id === 'review');
const rowOf = (flow: Flow) => {
  const row = assumptions(flow).find(a => a.kind === 'work' && a.id === 'review');
  return row?.kind === 'work' ? row : undefined;
};
const errors = (review: Raw): string[] => {
  const p = parseFlow(contractsRaw(2, review));
  return p.kind === 'bad' ? p.errors : [];
};
const run = (flow: Flow) => {
  const done = doneAll(flow);
  assert.ok(done, 'runs are made');
  return done;
};

await c.check('a flow written before allWork reads as it did, with no step that says it', () => {
  const dir = 'tests/fixtures/flow';
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.flow.json'));
  assert.ok(files.length >= 6, 'the fixtures are there');
  for (const file of files) {
    const raw: unknown = JSON.parse(fs.readFileSync(`${dir}/${file}`, 'utf8'));
    const read = parseFlow(raw);
    assert.strictEqual(read.kind, 'ok', `${file} reads`);
    if (read.kind !== 'ok') continue;
    for (const step of read.flow.steps) assert.ok(!('allWork' in step), `${file}: ${step.id} says nothing of it`);
    assert.ok(!JSON.stringify(read.flow).includes('allWork'), `${file} has no allWork anywhere`);
  }
});

await c.check('allWork reads with who said it, as work does, and a flow that gives none says nothing', () => {
  assert.deepStrictEqual([review(contracts(ALL))?.allWork, review(contracts(ALL))?.workSaid], [true, { cards: ['w'] }]);
  const request = review(contracts({ allWork: true, workSaid: { cards: [], source: 'request' } }));
  assert.deepStrictEqual(request?.workSaid, { cards: [], source: 'request' });
  const unsaid = review(contracts({ allWork: true }));
  assert.deepStrictEqual([unsaid?.allWork, 'workSaid' in (unsaid ?? {})], [true, false]);
  assert.ok(!('allWork' in (review(contracts()) ?? {})), 'absent when not said');
});

await c.check('allWork is refused beside work, when it is not true, and a control may not be its source', () => {
  assert.deepStrictEqual(errors({ ...ALL, work: 4 }), [
    'steps.review: allWork and work are both set: allWork says all of the step is work and work says how much, so keep one',
  ]);
  for (const bad of [false, 'yes', 1, null])
    assert.deepStrictEqual(errors({ allWork: bad }), [
      'steps.review: allWork must be true, when all of the step is work, or left out',
    ]);
  assert.strictEqual(errors({ allWork: true, workSaid: { cards: [], source: 'control' } }).length, 1);
  assert.deepStrictEqual(errors({ workSaid: { cards: ['w'] } }), [
    'steps.review: workSaid says who gave the work, and the step has no "work": give it one, or take workSaid off',
  ]);
});

await c.check('what is said of all of a step is no guess, and is not tried or counted among the guesses', () => {
  const [guess, said] = [contracts(), contracts(ALL)];
  const [was, now] = [rowOf(guess), rowOf(said)];
  assert.deepStrictEqual(was && [was.whole, was.guess, was.cards], [true, true, []]);
  assert.deepStrictEqual(now && [now.value, now.whole, now.guess, now.cards], [48, true, false, ['w']]);
  const request = rowOf(contracts({ allWork: true, workSaid: { cards: [], source: 'request' } }));
  assert.deepStrictEqual(request && [request.guess, request.source], [false, 'request']);
  assert.strictEqual(rowOf(contracts({ allWork: true }))?.guess, true, 'with nobody to say it, it is the guess');
  const guesses = (f: Flow) => assumptions(f).filter(a => a.guess).length;
  assert.strictEqual(guesses(guess) - guesses(said), 1, 'one guess fewer');
  const tried = (f: Flow) => guessesOf(f).map(t => t.key);
  assert.ok(tried(guess).includes('work:review'), 'the guess is tried');
  assert.ok(!tried(said).includes('work:review'), 'what is said is not');
  const key = now && keyOf(now);
  assert.strictEqual(key, 'work:review', 'the same row as the guess');
  const step = review(said);
  assert.deepStrictEqual(step && workIn(said, step, step.takes), { hours: 16, guess: false });
});

await c.check('a step said to be all work runs exactly as the guess does, with the same middle and range', () => {
  const [guess, said] = [run(contracts()), run(contracts(ALL))];
  assert.deepStrictEqual(said.results, guess.results, 'the same runs');
  const cards = (d: ReturnType<typeof run>) =>
    figuresOf(d, defaultEnd(d))?.cards.map(({ id, label, range, middle, dots }) => ({
      id,
      label,
      range,
      middle,
      dots,
    }));
  assert.deepStrictEqual(cards(said), cards(guess), 'the same middle and range');
  // the headline's line says the guess is one, which a step said to be all work is not: the same words but for that sentence
  const [saidWords, guessWords] = [sayOf(said), sayOf(guess)];
  assert.ok(guessWords.line.endsWith(GUESSED), 'the guess says it is one');
  assert.deepStrictEqual(saidWords, withoutGuess(guessWords), 'the same words');
  // all that is left of the guess is that it is one: the work card says so for the guess alone
  const note = (d: ReturnType<typeof run>) => figuresOf(d, defaultEnd(d))?.cards.find(x => x.id === 'working')?.note;
  assert.match(note(guess) ?? '', /Some of that work is a guess/);
  assert.doesNotMatch(note(said) ?? '', /guess/);
  for (const people of [1, 3]) {
    const [g, s] = [doneAll(readFlow(contractsRaw(people, {}))), doneAll(readFlow(contractsRaw(people, ALL)))];
    assert.deepStrictEqual(s?.results, g?.results, `${people} people`);
    assert.deepStrictEqual(s && sayOf(s), g && withoutGuess(sayOf(g)), `${people} people, in words`);
  }
});

await c.check('a control says all of it with "all", a number or null takes its place, and none undoes another', () => {
  const key = 'flow.steps.review.work';
  const all = withTweaks(contracts(), { [key]: 'all' });
  assert.deepStrictEqual(all.ignored, []);
  const step = review(all.flow);
  assert.deepStrictEqual(
    [step?.allWork, step?.work, step?.workSaid],
    [true, undefined, { cards: [], source: 'control' }],
  );
  assert.deepStrictEqual(rowOf(all.flow) && [rowOf(all.flow)?.guess, rowOf(all.flow)?.source], [false, 'control']);
  // it keeps the cards that said the work before, and takes the hours away
  const had = withTweaks(contracts({ work: 4, workSaid: { cards: ['w'] } }), { [key]: 'all' }).flow;
  assert.deepStrictEqual(
    [review(had)?.allWork, review(had)?.work, review(had)?.workSaid],
    [true, undefined, { cards: ['w'], source: 'control' }],
  );
  // a flow that says it already is left as it is, whose cards said it
  const same = withTweaks(contracts(ALL), { [key]: 'all' });
  assert.deepStrictEqual(same.flow, contracts(ALL));
  // hours replace it, and null takes either away
  const hours = withTweaks(contracts(ALL), { [key]: 4 }).flow;
  assert.deepStrictEqual(
    [review(hours)?.allWork, review(hours)?.work, review(hours)?.workSaid],
    [undefined, 4, { cards: ['w'], source: 'control' }],
  );
  const none = withTweaks(contracts(ALL), { [key]: null }).flow;
  assert.ok(!('allWork' in (review(none) ?? {})) && !('workSaid' in (review(none) ?? {})), 'nothing is said');
  assert.strictEqual(rowOf(none)?.guess, true, 'the guess again');
  // an allWork nobody said is still the guess, which is asked about: all of it says it, and the question goes
  for (const unsaid of [{ allWork: true }, { allWork: true, workSaid: { cards: [] } }]) {
    const guess = contracts(unsaid);
    assert.strictEqual(workAskOf(guess).length, 1, 'it is asked');
    const said = withTweaks(guess, { [key]: 'all' }).flow;
    assert.deepStrictEqual([review(said)?.allWork, review(said)?.workSaid], [true, { cards: [], source: 'control' }]);
    assert.deepStrictEqual(workAskOf(said), [], 'and no longer asked');
    assert.strictEqual(rowOf(said)?.guess, false, 'it is no guess');
  }
  const odd = withTweaks(contracts(), { [key]: 'lots' });
  assert.deepStrictEqual(odd.ignored, [
    `${key}: needs a number of hours, "all" for all of it, or null to take it away`,
  ]);
  assert.strictEqual(withTweaks(contracts(), { [key]: 49 }).ignored.length, 1, 'more than the step takes');
});

await c.check('Simulate’s row for all of a step reads as said, and a control says what it was', () => {
  const flow = contracts();
  const written = assumedOf(flow).rows.find(r => r.key === 'work:review');
  assert.strictEqual(written?.guess, true);
  const set = withTweaks(flow, { 'flow.steps.review.work': 'all' }).flow;
  const row = assumedOf(set, { written: flow }).rows.find(r => r.key === 'work:review');
  assert.deepStrictEqual(row && [row.guess, row.where], [false, 'You set this']);
  const cards = assumedOf(contracts(ALL)).rows.find(r => r.key === 'work:review');
  assert.strictEqual(cards?.guess, false);
  // all of it said to the guess of all of it has no "Was": it was all of it, and the row would only repeat the answer
  assert.strictEqual(row?.was, undefined);
  // after hours it does say what they were
  const hours = contracts({ work: 4, workSaid: { cards: ['w'] } });
  const back = assumedOf(withTweaks(hours, { 'flow.steps.review.work': 'all' }).flow, { written: hours });
  const was = back.rows.find(r => r.key === 'work:review')?.was;
  assert.match(was ?? '', /^Was 4 hours\b/);
});

await c.check('a try of the step’s work or its wait never leaves allWork beside the work it writes', () => {
  const said = contracts(ALL);
  for (const kind of ['work', 'wait'] as const) {
    const made = workFlow(said, { kind, step: 'review', hours: 4 });
    assert.ok(typeof made !== 'string', `the ${kind} try is made`);
    const step = typeof made === 'string' ? undefined : review(made);
    assert.deepStrictEqual([step?.allWork, step?.work !== undefined], [undefined, true], kind);
  }
});

await c.check('the board and the comparison say it in words: Review is all work', () => {
  assert.ok(numberLines(contracts(ALL)).includes('Legal review is all work.'));
  assert.ok(numberLines(contracts({ allWork: true })).includes('Legal review is all work (a guess).'));
  assert.ok(numberLines(contracts()).includes('Legal review is 2 days of work (a guess).'), 'the guess as before');
  const hours = contracts({ work: 4, workSaid: { cards: ['w'] } });
  assert.deepStrictEqual(changeLines(hours, contracts(ALL)), [
    'Changed the step Legal review: is all work (was 4 h of work).',
  ]);
  assert.deepStrictEqual(changeLines(contracts(), contracts(ALL)), [
    'Changed the step Legal review: is all work (was has no set work).',
  ]);
});

// the contracts of a change build, with the cards its notes say
const note = (id: string, title: string) => ({ id, type: 'note' as const, title });
const BOARD: BoardBrief = {
  v: 1,
  cards: ['start', 'rev', 'c', 'vol', 'w', 'more'].map(id => note(id, `Card ${id}`)),
};
const moved = (ids: string[]): BoardBrief => ({
  v: 1,
  cards: BOARD.cards.map(x => (ids.includes(x.id) ? { ...x, title: `${x.title}, reworded` } : x)),
});
const build = (was: Raw, now: Raw, request = '', board: BoardBrief = BOARD) => {
  const r = unasked({ board: BOARD, flow: contractsRaw(2, was) }, { board, flow: contractsRaw(2, now) }, request);
  assert.strictEqual(r.unread, false);
  return r;
};
const stepOf = (flow: unknown, id: string): Raw => {
  const steps = typeof flow === 'object' && flow !== null && 'steps' in flow ? flow.steps : undefined;
  const found = Array.isArray(steps) ? steps.find(s => s.id === id) : undefined;
  assert.ok(found, `step ${id}`);
  return found;
};

await c.check('an allWork no card or request gave is made up and comes off, and one a card gave stays', () => {
  const made = build({}, { allWork: true });
  assert.deepStrictEqual(
    made.parts.map(p => [p.part, p.id, p.kind, p.words]),
    [['steps', 'review', 'made up', 'a number no card or request gave: how much of Legal review is work, all of it']],
  );
  assert.deepStrictEqual(made.flow, contractsRaw(2, {}), 'the file is as it was');
  assert.deepStrictEqual(build({}, { allWork: true, workSaid: { cards: ['w'] } }).parts, [], 'a card gave it');
  const claimed = { allWork: true, workSaid: { cards: [], source: 'request' } };
  assert.strictEqual(build({}, claimed, 'Change the review').parts.length, 1, 'the request names no such thing');
  assert.strictEqual(build({}, claimed, 'Legal is busy all of it').parts.length, 1, 'nor the step');
  assert.deepStrictEqual(build({}, claimed, 'Legal review is all work').parts, [], 'the request says it');
  assert.deepStrictEqual(build({}, claimed, 'The Legal review takes all of their time').parts, []);
  assert.deepStrictEqual(build({}, claimed, 'Legal review takes the whole two days').parts, []);
  assert.deepStrictEqual(build({}, claimed, 'Legal review is busy all of its two days').parts, []);
  // a request that names the step and says "all" or "whole" of something else says nothing of how much of it is work
  for (const other of ['Rename Legal review and tidy all of the cards', 'Move Legal review to the whole board'])
    assert.strictEqual(build({}, claimed, other).parts.length, 1, other);
});

await c.check('an allWork the build changed or took away, whose cards did not, goes back, in either way round', () => {
  const had = { allWork: true, workSaid: { cards: ['w'] } };
  const gone = build(had, {});
  assert.deepStrictEqual(
    gone.parts.map(p => [p.id, p.kind]),
    [['review', 'removed']],
  );
  assert.deepStrictEqual(stepOf(gone.flow, 'review').allWork, true);
  assert.deepStrictEqual(stepOf(gone.flow, 'review').workSaid, { cards: ['w'] });
  assert.deepStrictEqual(build(had, {}, '', moved(['w'])).parts, [], 'the card that said it changed');
  // all of it turned into hours, or hours into all of it
  const hours = { work: 4, workSaid: { cards: ['w'] } };
  const toHours = build(had, hours);
  assert.strictEqual(toHours.parts.length, 1);
  assert.deepStrictEqual(
    [stepOf(toHours.flow, 'review').allWork, stepOf(toHours.flow, 'review').work],
    [true, undefined],
  );
  const toAll = build(hours, had);
  assert.strictEqual(toAll.parts.length, 1);
  assert.deepStrictEqual([stepOf(toAll.flow, 'review').allWork, stepOf(toAll.flow, 'review').work], [undefined, 4]);
});

c.done();
console.log('FLOW ALL WORK OK');
