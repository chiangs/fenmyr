// The changes a person tried on a process and puts on the board, with no app. What the preview's frame sends is read where it
// enters: all of it or none (a list of at most 20, at most 20 KB, each change with its words and cards), the words of the
// question that asks Myra for it, with the person's own line apart from what she is told besides, and what a build says of
// the ones it didn't make. The kit's side sends each change that did something, with the cards of the parts it touches as the
// flow was before any change, and the rules it goes against once the person said to change them too.
import assert from 'node:assert';
import { readTries } from '../src/kit/process/engine/readTries.ts';
import type { Try } from '../src/kit/process/engine/tries.ts';
import { boardTries } from '../src/kit/process/views/tryBoard.ts';
import { runAll, type Tried, tryOut } from '../src/kit/process/views/tryRun.ts';
import {
  MAX_TRIED,
  MAX_TRIED_JSON,
  missedWords,
  readMissed,
  readTriedChanges,
  type TriedChange,
  triedCards,
  triedQuestion,
} from '../src/shared/triedChanges.ts';
import { checks } from './support/checks.ts';
import { expenseCards } from './support/expenseCards.ts';
import { readFlow } from './support/readFlow.ts';

const change = (what: string, extra: Partial<TriedChange> = {}): TriedChange => ({
  try: { kind: 'off', move: 'w-reject' },
  what,
  was: '',
  cards: ['a', 'b'],
  withRule: false,
  ...extra,
});
const same = (tries: TriedChange[]) => ({ kind: 'ok', tries });
const refusal = (x: unknown) => {
  const got = readTriedChanges(x);
  assert.strictEqual(got.kind, 'refused', String(JSON.stringify(x)).slice(0, 80));
  return got.kind === 'refused' ? got.why : '';
};

const c = checks();

await c.check('what the frame sends is read whole, with what it left out filled in', () => {
  const full = change('Skip Manager approves', {
    was: 'Was done by Priya',
    cards: ['approve', 'pay'],
    withRule: true,
    rules: [{ text: 'Over £1,000 is paid only after finance approves.', cards: ['rules'] }],
  });
  assert.deepEqual(
    readTriedChanges(JSON.parse(JSON.stringify([full, change('Turn it off')]))),
    same([full, change('Turn it off')]),
  );
  const bare = { try: { kind: 'off', move: 'm' }, what: 'Turn it off', cards: [], withRule: false };
  assert.deepEqual(readTriedChanges([bare]), same([{ ...bare, was: '' }]), 'no was is no words');
  assert.deepEqual(
    readTriedChanges([{ ...change('a'), extra: 1 }]),
    same([change('a')]),
    'nor anything it wasn’t asked for',
  );
});

await c.check(
  'a list that is not one, is empty, is too long or has a change it can’t read is refused whole, with a line',
  () => {
    for (const x of [null, undefined, 'tries', {}, 7, []]) refusal(x);
    assert.match(refusal(Array.from({ length: MAX_TRIED + 1 }, (_, i) => change(`c${i}`))), /More than 20 changes/);
    assert.deepEqual(
      readTriedChanges(Array.from({ length: MAX_TRIED }, (_, i) => change(`c${i}`))).kind,
      'ok',
      '20 are not too many',
    );
    assert.match(refusal([change('x'.repeat(MAX_TRIED_JSON))]), /too long/);
    const bad: unknown[] = [
      null,
      [],
      { ...change('a'), try: 'off' },
      { ...change('a'), try: null },
      { ...change('a'), what: '' },
      { ...change('a'), what: 4 },
      { ...change('a'), cards: 'a' },
      { ...change('a'), cards: ['a', 2] },
      { ...change('a'), withRule: 'yes' },
      { ...change('a'), rules: [{ text: 'r' }] },
      { ...change('a'), rules: [{ text: 'r', cards: [1] }] },
    ];
    for (const one of bad) assert.match(refusal([change('fine'), one]), /couldn’t read/);
  },
);

await c.check('what a build’s event or record lists as not made is read, a bad one dropping alone', () => {
  assert.deepEqual(readMissed([change('a'), { what: 5 }, change('b')]), [change('a'), change('b')]);
  for (const x of [undefined, null, 'a', {}, 3]) assert.deepEqual(readMissed(x), []);
  assert.strictEqual(
    readMissed(Array.from({ length: 50 }, () => change('a'))).length,
    MAX_TRIED,
    'and no more than a list may hold',
  );
});

await c.check('the cards a change came from, and its rules’, are named once each, in the order met', () => {
  const tries = [
    change('a', { cards: ['x', 'y'] }),
    change('b', { cards: ['y', 'z'], withRule: true, rules: [{ text: 'r', cards: ['rules', 'x'] }] }),
  ];
  assert.deepEqual(triedCards(tries), ['x', 'y', 'z', 'rules']);
  assert.deepEqual(triedCards([]), []);
});

await c.check(
  'the question is the person’s line, and what she needs besides: each change, its cards, the rules, how to answer',
  () => {
    const tries = [
      change('Skip Manager approves', { was: 'Was done by Priya', cards: ['approve', 'pay'] }),
      change('Over £5,000 goes to Finance', {
        cards: ['w-big'],
        withRule: true,
        rules: [{ text: 'Over £1,000 is paid only after finance approves.', cards: ['rules'] }],
      }),
    ];
    const { shown, sent } = triedQuestion(tries);
    assert.strictEqual(shown, 'Put these on the board: Skip Manager approves; Over £5,000 goes to Finance');
    assert.ok(sent.startsWith(`${shown}\n`), 'she is asked the same line');
    assert.ok(sent.includes('1. Skip Manager approves (Was done by Priya). From the cards: approve, pay.'), sent);
    assert.ok(
      sent.includes(
        '2. Over £5,000 goes to Finance. From the cards: w-big. The rule goes too: “Over £1,000 is paid only after finance approves.” (cards rules).',
      ),
      sent,
    );
    assert.match(
      sent,
      /"wires": \[\{"a": "card id", "b": "card id", "label": "the new words"\}\]/,
      'a wire’s words go in wires',
    );
    assert.match(sent, /"edit"/);
    assert.match(sent, /set "build" with a request that names each change/);
    assert.ok(!shown.includes('wires') && !shown.includes('From the cards'), 'and the person’s line says none of it');
    assert.ok(
      !sent.includes('The rule goes too: “Over £1,000') || sent.indexOf('2. ') < sent.indexOf('The rule goes too'),
      'the rule belongs to its change',
    );
    assert.ok(!sent.slice(0, sent.indexOf('2. ')).includes('The rule goes too'), 'and a change without it has none');
  },
);

await c.check('a build says how many it didn’t make, and the first ten', () => {
  assert.strictEqual(
    missedWords([change('Skip Manager approves')]),
    'I didn’t make 1 of the changes you tried: Skip Manager approves',
  );
  assert.strictEqual(missedWords([change('A'), change('B')]), 'I didn’t make 2 of the changes you tried: A, B');
  const many = Array.from({ length: 12 }, (_, i) => change(`C${i}`));
  assert.strictEqual(
    missedWords(many),
    `I didn’t make 12 of the changes you tried: ${many
      .slice(0, 10)
      .map(m => m.what)
      .join(', ')}, and 2 more`,
  );
});

// the expense flow with the cards its parts would come from, and a rules card for its rules
const before = runAll(readFlow(expenseCards()));
const list = (...tries: [Try, boolean?][]): Tried[] =>
  tries.map(([t, withRule = false], key) => ({ key, try: t, withRule }));
const number = (id: string, value: number): Try => ({ kind: 'number', part: 'moves', id, field: 'value', value });

await c.check(
  'the kit sends each change with the cards of the parts it touches, as the flow was before any change',
  () => {
    const tries = list(
      [{ kind: 'skip', step: 'approve', as: 'Approve' }],
      [{ kind: 'give', step: 'pay', person: 'priya' }],
      [number('w-small', 5000)],
      [{ kind: 'tell', message: 'paid', person: 'priya' }],
      [{ kind: 'off', move: 'w-reject' }],
    );
    const sent = boardTries(tryOut(before, tries));
    assert.deepEqual(
      sent.map(s => [s.what, s.cards]),
      [
        ['Skip Manager approves as Approve', ['approve', 'submit']],
        ['Pay done by Priya', ['pay']],
        ['Pay £5,000 or less', ['approve', 'pay']],
        ['Also tell Priya: Paid', ['paid']],
        ['No path from Manager approves to Rejected', ['approve', 'rejected']],
      ].map(([what, cards]) => [what, cards]),
    );
    assert.ok(
      sent.every(s => !s.withRule && s.rules === undefined),
      'no rule goes with any',
    );
    assert.deepEqual(
      readTries(JSON.parse(JSON.stringify(sent.map(s => s.try)))),
      sent.map(s => s.try),
      'and each try reads as itself',
    );
    assert.strictEqual(readTriedChanges(JSON.parse(JSON.stringify(sent))).kind, 'ok', 'as the page reads them');
  },
);

await c.check(
  'a step started sooner sends the cards of both steps, the moves into it and the ones that start it',
  () => {
    const sent = boardTries(tryOut(before, list([{ kind: 'sooner', step: 'pay', after: 'submit' }])));
    assert.deepEqual(
      sent.map(s => [s.what, s.cards]),
      [['Start Pay right after Submit expense', ['submit', 'pay', 'approve', 'finance']]],
    );
    assert.deepEqual(readTries(JSON.parse(JSON.stringify(sent.map(s => s.try)))), [sent[0]?.try]);
    assert.strictEqual(readTriedChanges(JSON.parse(JSON.stringify(sent))).kind, 'ok', 'as the page reads them');
  },
);

await c.check(
  'a change left out is not sent, and one that goes against a rule takes the rule when the person said so',
  () => {
    const left = { kind: 'skip', step: 'nowhere' } satisfies Try;
    const [big, small] = [number('w-big', 5000), number('w-small', 5000)];
    const alone = boardTries(tryOut(before, list([left], [big], [small])));
    assert.deepEqual(alone.length, 2, 'the one that names no step is left out');
    assert.ok(
      alone.every(s => s.rules === undefined),
      'and none takes the rule it goes against unless asked',
    );
    const asked = boardTries(tryOut(before, list([left], [big], [small, true])));
    assert.strictEqual(asked[0]?.withRule, false);
    assert.strictEqual(asked[1]?.withRule, true);
    assert.deepEqual(asked[1]?.rules, [{ text: 'Over £1,000 is paid only after finance approves.', cards: ['rules'] }]);
    const more = tryOut(before, list([big, true], [small, true]));
    const rules = boardTries(more).flatMap(s => s.rules ?? []);
    assert.deepEqual(
      rules.map(r => r.text),
      ['Over £1,000 is paid only after finance approves.'],
      'a rule is the one try’s that brought it',
    );
  },
);

c.done();
console.log('TRIED CHANGES OK');
