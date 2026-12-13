// The cards a process's flow.json names and what the board calls each, which Fenmyr's preview tells the page it runs, and how the
// page reads what it is told, with no app: every cards list wherever it is, each card called as calledBy calls it (a section by
// its name, a note by its title or the first line of its body, a long one cut), a card with no words called by nothing, a card
// off the board left out, and a message that is not names read as none.
import assert from 'node:assert';
import { readCardNames } from '../src/kit/process/engine/cardNames.ts';
import { cardNamesOf, flowCardIds } from '../src/shared/flowCards.ts';
import type { Card } from '../src/shared/model.ts';
import { checks } from './support/checks.ts';
import { pilotsRaw } from './support/simPilots.ts';

const c = checks();
const box = { x: 0, y: 0, w: 200, h: 100 };

await c.check('every cards list in a flow.json is read, once each, in the order they come', () => {
  assert.deepEqual(flowCardIds(pilotsRaw()).slice(0, 6), [
    'goal',
    'intake',
    'triage-load',
    'triage-team',
    'assessment-load',
    'assessment-team',
  ]);
  assert.equal(flowCardIds(pilotsRaw()).length, new Set(flowCardIds(pilotsRaw())).size, 'none twice');
  assert.deepEqual(
    flowCardIds({
      cards: ['a'],
      steps: [{ cards: ['b', 'a', 7] }],
      volume: { cards: 'x' },
      cases: [{ values: { cards: ['c'] } }],
    }),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(flowCardIds(null), []);
  assert.deepEqual(flowCardIds('text'), []);
});

await c.check('a card is called as calledBy calls it, and one that has no words, or is not there, says so', () => {
  const cards: Card[] = [
    { ...box, id: 'a', type: 'note', title: 'Ideas come in', body: 'ignored' },
    { ...box, id: 'b', type: 'note', body: 'Legal handles 3 a week\nand more on the next line' },
    { ...box, id: 'c', type: 'section', name: 'Triage team' },
    { ...box, id: 'd', type: 'note' },
    { ...box, id: 'e', type: 'note', title: 'x'.repeat(60) },
  ];
  assert.deepEqual(cardNamesOf(cards, ['a', 'b', 'c', 'd', 'e', 'gone']), {
    a: { name: 'Ideas come in', type: 'note' },
    b: { name: 'Legal handles 3 a week', type: 'note' },
    c: { name: 'Triage team', type: 'section' },
    d: { name: '', type: 'note' },
    e: { name: `${'x'.repeat(39)}…`, type: 'note' },
  });
  assert.deepEqual(cardNamesOf(cards, []), {});
});

await c.check('the page reads the names it is sent, and a message that is not names as none', () => {
  assert.deepEqual(
    readCardNames({ fenmyrCards: { a: { name: ' Ideas ', type: 'note' }, b: { name: 7, type: 'note' }, c: 'x' } }),
    {
      a: { name: 'Ideas', type: 'note' },
    },
  );
  assert.deepEqual(readCardNames({ fenmyrCards: {} }), {}, 'no card named is a message too');
  for (const other of [null, 'fenmyrCards', { fenmyrTweaks: {} }, { fenmyrCards: [] }, { fenmyrCards: null }])
    assert.equal(readCardNames(other), undefined);
});

c.done();
