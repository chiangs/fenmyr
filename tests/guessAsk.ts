// The guesses Simulate sends to be put on the board as questions, with no app. Fenmyr reads them where they enter, all of it or
// none: not guesses, none or more than 12, too long, a share past 100% or a word that is no text is refused with a line for the
// preview's log, and a name is clipped to one line. The words are Fenmyr's own for each kind of guess, a step's time and no
// limit among them,
// with who to ask where a step or a person names one and what Simulate guesses, one item for each in the order they came, and
// say when there were more than went on the board. A checklist of these questions already on the board is found when each question is the start of an item, since
// the person adds what they hear to it, and it must be marked as questions with this title.
import assert from 'node:assert';
import {
  askedFor,
  GUESS_TITLE,
  type Guess,
  guessCard,
  guessItem,
  MAX_GUESS_JSON,
  MAX_GUESSES,
  readGuesses,
} from '../src/shared/guessAsk.ts';
import type { Card } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';

const share: Guess = {
  kind: 'share',
  step: 'Assess the pilot',
  who: 'Assessment team',
  choice: 'Decline',
  share: 0.15,
};
const facts = (guesses: unknown, more: unknown = 0, rest: Record<string, unknown> = {}) => ({
  process: 'AI pilot ideas',
  one: 'idea',
  many: 'ideas',
  guesses,
  more,
  ...rest,
});
const refused = (x: unknown) => {
  const got = readGuesses(x);
  assert.strictEqual(got.kind, 'refused', JSON.stringify(x).slice(0, 80));
  return got.kind === 'refused' ? got.why : '';
};

const c = checks();

await c.check('facts that are what the preview sends are read, with each kind of guess', () => {
  const all: Guess[] = [
    { kind: 'volume', perWeek: 6, weeks: 26 },
    { kind: 'takes', step: 'Add the missing detail', who: 'Idea owner', hours: 48 },
    { kind: 'takes', step: 'Start', hours: 0 },
    share,
    { kind: 'share', step: 'Triage the idea', choice: 'Decline', share: 0.2 },
    { kind: 'handles', who: 'Legal', cases: 3, per: 'week' },
    { kind: 'meets', who: 'Governance board', everyWeeks: 4, upTo: 10 },
    { kind: 'nolimit', who: 'Legal', steps: ['Review it for legal', 'Sign it off'] },
    { kind: 'field', label: 'Risk' },
  ];
  const got = readGuesses(facts(all, 3));
  assert.deepStrictEqual(got, {
    kind: 'ok',
    set: { process: 'AI pilot ideas', one: 'idea', many: 'ideas', guesses: all, more: 3 },
  });
});

await c.check('facts that aren’t guesses about a process are refused as a whole, with a line to say why', () => {
  const words = 'The preview sent guesses that Fenmyr couldn’t read, so none were put on the board.';
  for (const bad of [
    null,
    'guesses',
    [],
    {},
    facts([]),
    facts('none'),
    facts([share], -1),
    facts([share], 1.5),
    facts([share], '0'),
    facts([share], 0, { process: '  ' }),
    facts([share], 0, { one: 3 }),
    facts([share], 0, { many: undefined }),
    // one that doesn't read spoils all, since half of them on the board would read as all
    facts([share, { kind: 'share', step: 'Assess', choice: 'Decline', share: 1.5 }]),
    facts([share, { kind: 'share', step: 'Assess', choice: 'Decline', share: -0.1 }]),
    facts([share, { kind: 'share', step: '', choice: 'Decline', share: 0.1 }]),
    facts([share, { kind: 'share', step: 'Assess', who: 4, choice: 'Decline', share: 0.1 }]),
    facts([share, { kind: 'volume', perWeek: 0, weeks: 26 }]),
    facts([share, { kind: 'volume', perWeek: 6, weeks: 2.5 }]),
    facts([share, { kind: 'volume', perWeek: 6, weeks: 105 }]),
    facts([share, { kind: 'handles', who: 'Legal', cases: -3, per: 'week' }]),
    facts([share, { kind: 'handles', who: 'Legal', cases: 3, per: 'month' }]),
    facts([share, { kind: 'handles', who: '', cases: 3, per: 'day' }]),
    facts([share, { kind: 'meets', who: 'Board', everyWeeks: 0, upTo: 10 }]),
    facts([share, { kind: 'meets', who: 'Board', everyWeeks: 4, upTo: 1.5 }]),
    facts([share, { kind: 'field', label: 4 }]),
    facts([share, { kind: 'takes', step: 'Detail', hours: -1 }]),
    facts([share, { kind: 'takes', step: 'Detail', hours: '48' }]),
    facts([share, { kind: 'takes', step: '', hours: 48 }]),
    facts([share, { kind: 'takes', step: 'Detail', who: 4, hours: 48 }]),
    facts([share, { kind: 'nolimit', who: 'Legal', steps: [] }]),
    facts([share, { kind: 'nolimit', who: 'Legal', steps: ['Review', ''] }]),
    facts([share, { kind: 'nolimit', who: 'Legal', steps: 'Review' }]),
    facts([share, { kind: 'nolimit', who: 'Legal', steps: Array(13).fill('Review') }]),
    facts([share, { kind: 'nolimit', steps: ['Review'] }]),
    facts([share, { kind: 'cake' }]),
    facts([share, 7]),
    facts([share, null]),
  ])
    assert.strictEqual(refused(bad), words);
});

await c.check('more than 12 guesses, and facts that are too long, are refused with a line of their own', () => {
  assert.ok(MAX_GUESSES === 12);
  const twelve = Array.from({ length: MAX_GUESSES }, () => share);
  assert.strictEqual(readGuesses(facts(twelve)).kind, 'ok', '12 are taken');
  assert.strictEqual(
    refused(facts([...twelve, share])),
    'More than 12 guesses can’t be put on the board at once, so none were.',
  );
  const long = { ...share, step: 'S'.repeat(5000) };
  assert.ok(JSON.stringify(facts([long, long])).length > MAX_GUESS_JSON);
  assert.strictEqual(refused(facts([long, long])), 'Those guesses are too long to put on the board, so none were.');
});

await c.check('a name is clipped to one line, with no line break in it', () => {
  const got = readGuesses(
    facts([{ ...share, step: `Assess\nthe\r\n  pilot${'x'.repeat(200)}`, who: '  Assessment \n team  ' }]),
  );
  assert.strictEqual(got.kind, 'ok');
  const [first] = got.kind === 'ok' ? got.set.guesses : [];
  assert.ok(first?.kind === 'share');
  assert.ok(first.who === 'Assessment team');
  assert.ok(
    !/[\r\n]/.test(first.step) && first.step.startsWith('Assess the pilot') && first.step.length === 120,
    first.step,
  );
});

await c.check('each question says who to ask where one is named, what to ask and what Simulate guesses', () => {
  const set = { process: 'AI pilot ideas', one: 'idea', many: 'ideas', guesses: [], more: 0 };
  const said = (g: Guess) => guessItem(set, g);
  assert.strictEqual(
    said(share),
    'Assessment team: how often does “Assess the pilot” lead to “Decline”? Simulate guesses 15%.',
  );
  assert.strictEqual(
    said({ ...share, share: 0.075 }),
    'Assessment team: how often does “Assess the pilot” lead to “Decline”? Simulate guesses 7.5%.',
  );
  const { who: _nobody, ...unnamed } = share;
  assert.strictEqual(said(unnamed), 'How often does “Assess the pilot” lead to “Decline”? Simulate guesses 15%.');
  assert.strictEqual(
    said({ kind: 'volume', perWeek: 6, weeks: 26 }),
    'How many ideas come in each week, and for how many weeks? Simulate guesses 6 ideas a week for 26 weeks.',
  );
  assert.strictEqual(
    said({ kind: 'volume', perWeek: 1, weeks: 1 }),
    'How many ideas come in each week, and for how many weeks? Simulate guesses 1 idea a week for 1 week.',
  );
  assert.strictEqual(
    said({ kind: 'handles', who: 'Legal', cases: 3, per: 'week' }),
    'Legal: how many ideas can be taken on in a week? Simulate guesses 3.',
  );
  assert.strictEqual(
    said({ kind: 'handles', who: 'Triage team', cases: 3, per: 'day' }),
    'Triage team: how many ideas can be taken on in a day? Simulate guesses 3.',
  );
  assert.strictEqual(
    said({ kind: 'meets', who: 'Governance board', everyWeeks: 4, upTo: 10 }),
    'Governance board: how often are meetings held, and how many ideas can be taken at one? Simulate guesses every 4 weeks, up to 10.',
  );
  assert.strictEqual(
    said({ kind: 'meets', who: 'Board', everyWeeks: 1, upTo: 1 }),
    'Board: how often are meetings held, and how many ideas can be taken at one? Simulate guesses every week, up to 1.',
  );
  assert.strictEqual(
    said({ kind: 'takes', step: 'Add the missing detail', who: 'Idea owner', hours: 48 }),
    'Idea owner: how long does “Add the missing detail” take? Simulate guesses 2 days.',
  );
  assert.strictEqual(
    said({ kind: 'takes', step: 'Triage', hours: 1 }),
    'How long does “Triage” take? Simulate guesses 1 hour.',
  );
  assert.strictEqual(
    said({ kind: 'field', label: 'Risk' }),
    'How does “Risk” vary from one idea to the next? Simulate uses the example cases.',
  );
  assert.strictEqual(
    said({ kind: 'nolimit', who: 'Legal', steps: ['Review it for legal'] }),
    'Legal: how many ideas can be taken on in a week, or how many people do “Review it for legal”? Simulate guesses no limit.',
  );
  assert.strictEqual(
    said({ kind: 'nolimit', who: 'Legal', steps: ['Review', 'Redraft', 'Sign'] }),
    'Legal: how many ideas can be taken on in a week, or how many people do “Review”, “Redraft” and “Sign”? Simulate guesses no limit.',
  );
});

await c.check('when cases come in is asked of the hours they follow, or of the working day', () => {
  const set = { process: 'Claims', one: 'claim', many: 'claims', guesses: [], more: 0 };
  const said = (g: Guess) => guessItem(set, g);
  assert.strictEqual(
    said({ kind: 'arrive', at: 'office', who: 'Clerk', hours: '07:00 to 19:00, Monday to Friday' }),
    'When do claims come in: only in Clerk’s hours, or at any hour? Simulate guesses in Clerk’s hours, 07:00 to 19:00, Monday to Friday.',
  );
  assert.strictEqual(
    said({ kind: 'arrive', at: 'office' }),
    'When do claims come in: only in the working day, or at any hour? Simulate guesses in the working day, Monday to Friday.',
  );
  assert.strictEqual(
    said({ kind: 'arrive', at: 'always' }),
    'When do claims come in: only in the working day, or at any hour? Simulate guesses at any hour of any day.',
  );
  // read where it enters, whose hours and which together or neither, and as a line of plain words
  const own = { kind: 'arrive', at: 'office', who: ' Clerk\n', hours: '07:00 to 19:00, Monday to Friday' };
  const got = readGuesses(facts([own]));
  assert.deepStrictEqual(got.kind === 'ok' ? got.set.guesses : got, [
    { kind: 'arrive', at: 'office', who: 'Clerk', hours: '07:00 to 19:00, Monday to Friday' },
  ]);
  for (const bad of [
    { kind: 'arrive', at: 'office', who: 'Clerk' },
    { kind: 'arrive', at: 'office', hours: '07:00 to 19:00' },
    { kind: 'arrive', at: 'office', who: 'Clerk', hours: '' },
    { kind: 'arrive', at: 'office', who: 4, hours: '07:00 to 19:00' },
    { kind: 'arrive', at: 'office', who: 'Clerk', hours: 7 },
  ])
    assert.strictEqual(readGuesses(facts([bad])).kind, 'refused', JSON.stringify(bad));
});

await c.check(
  'the checklist has an item for each guess in the order they came, and says when more were left off',
  () => {
    const guesses: Guess[] = [
      share,
      { kind: 'handles', who: 'Legal', cases: 3, per: 'week' },
      { kind: 'volume', perWeek: 6, weeks: 26 },
    ];
    const set = { process: 'AI pilot ideas', one: 'idea', many: 'ideas', guesses, more: 0 };
    const card = guessCard(set);
    assert.strictEqual(card.title, 'Questions about the numbers');
    assert.strictEqual(card.title, GUESS_TITLE);
    assert.deepStrictEqual(
      card.items,
      guesses.map(g => guessItem(set, g)),
    );
    assert.strictEqual(
      card.say,
      'I’ve put 3 questions about the numbers on the board, the guesses that could change the result first.',
    );
    assert.strictEqual(
      guessCard({ ...set, guesses: [share] }).say,
      'I’ve put 1 question about the numbers on the board, the guesses that could change the result first.',
    );
    assert.strictEqual(
      guessCard({ ...set, more: 3 }).say,
      'I’ve put 3 questions about the numbers on the board, the guesses that could change the result first. 3 more guesses aren’t on it, as they move the result least.',
    );
    assert.ok(guessCard({ ...set, more: 1 }).say.endsWith('1 more guess isn’t on it, as they move the result least.'));
  },
);

const checklist = (items: string[], more: { id?: string; title?: string } = {}): Card => ({
  id: 'qs',
  type: 'checklist',
  x: 0,
  y: 0,
  w: 360,
  h: 200,
  title: GUESS_TITLE,
  items: items.map(t => ({ t })),
  asks: true,
  ...more,
});

await c.check(
  'the checklist already on the board is found, though the person added to it, and the first of several',
  () => {
    const items = [
      'Legal: how many ideas can be taken on in a week? Simulate guesses 3.',
      'How does “Risk” vary? Simulate uses the example cases.',
    ];
    const note: Card = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 140, title: 'A step' };
    assert.strictEqual(askedFor([note, checklist(items)], items), 'qs');
    assert.strictEqual(
      askedFor(
        [checklist([`${items[1]} Answer: it varies.`, `${items[0]} Answer: 5 a week`, 'And another thing']), note],
        items,
      ),
      'qs',
      'with what they heard added, in another order, and a line of their own',
    );
    assert.strictEqual(
      askedFor([checklist(items, { id: 'second' }), checklist(items)], items),
      'second',
      'the first one on the board',
    );
    assert.strictEqual(askedFor([note], items), undefined, 'none');
    assert.strictEqual(
      askedFor([checklist(items.slice(0, 1))], items),
      undefined,
      'one with only some of the questions is another',
    );
    assert.strictEqual(
      askedFor([checklist(['Legal: how many ideas can be taken on in a week? Simulate guesses 6.'])], items),
      undefined,
      'and so is one that guessed another number',
    );
    const { asks: _asks, ...unmarked } = checklist(items);
    assert.strictEqual(
      askedFor([unmarked], items),
      undefined,
      'a checklist that is not marked as questions is the person’s own',
    );
    assert.strictEqual(
      askedFor([checklist(items, { title: 'Other' })], items),
      undefined,
      'and so is one with another title',
    );
  },
);

c.done();
console.log('GUESS ASK OK');
