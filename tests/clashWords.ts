// What the review says about each kind of clash (#518), from clashes the merge itself makes: the card by its name, the
// part by its name in the card table, the words on each side, and the two choices. Plain Node.
import assert from 'node:assert';
import { mergeBoards } from '../src/shared/boardMerge.ts';
import { keepClashes } from '../src/shared/clashes.ts';
import { clashWords } from '../src/shared/clashWords.ts';
import type { Board, Card } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';

const c = checks();

type Note = Extract<Card, { type: 'note' }>;
const note = (more: Partial<Note> = {}): Note => ({
  id: 'n1',
  type: 'note' as const,
  x: 0,
  y: 0,
  w: 200,
  h: 120,
  ord: 'a1',
  title: 'Plan',
  body: 'as both had it',
  ...more,
});
const board = (cards: Card[], more: { name?: string } = {}): Board => ({
  id: 'b',
  name: 'B',
  cards,
  wires: [],
  tray: [],
  ...more,
});
// the words for each clash the merge finds, as the board this computer has keeps them
function said(base: Board, ours: Board, theirs: Board) {
  const kept = keepClashes(undefined, mergeBoards(base, ours, theirs).clashes, 1);
  return kept.map(k => clashWords(ours, k));
}

await c.check('words both computers changed name the card, the part and each side', () => {
  const base = board([note()]);
  assert.deepStrictEqual(said(base, board([note({ body: 'here' })]), board([note({ body: 'there' })])), [
    {
      what: '“Plan” · Body',
      how: 'Both computers changed this.',
      ours: 'here',
      theirs: 'there',
      keep: 'Keep this computer’s',
      take: 'Take the other computer’s',
    },
  ]);
});

await c.check('a place both changed is named as a place, with no words to show', () => {
  const [w] = said(board([note()]), board([note({ x: 50 })]), board([note({ x: 90 })]));
  assert.deepStrictEqual([w?.what, w?.ours, w?.theirs], ['“Plan” · Place', undefined, undefined]);
});

await c.check('the board’s own name is named as the board’s', () => {
  const [w] = said(board([]), board([], { name: 'Here' }), board([], { name: 'There' }));
  assert.deepStrictEqual([w?.what, w?.ours, w?.theirs], ['This board · Name', 'Here', 'There']);
});

await c.check('a card removed on one side and changed on the other says which, and what each choice does', () => {
  const base = board([note()]),
    changed = board([note({ body: 'changed' })]);
  const [there] = said(base, changed, board([]));
  assert.deepStrictEqual(
    [there?.what, there?.how, there?.keep, there?.take],
    ['“Plan”', 'The other computer removed it, and this one changed it.', 'Keep it', 'Remove it'],
  );
  const [here] = said(base, board([]), changed);
  assert.deepStrictEqual(
    [here?.what, here?.keep, here?.take],
    ['“Plan”', 'Leave it removed', 'Put it back'],
    'a card gone here is named from the other computer’s version of it',
  );
});

await c.check('long words are cut with a mark', () => {
  const long = 'x'.repeat(400);
  const [w] = said(board([note()]), board([note({ body: long })]), board([note({ body: 'short' })]));
  assert.strictEqual(w?.ours?.length, 160);
  assert.ok(w?.ours?.endsWith('…'));
});

c.done();
