// A collection's count of its cards is a choice and is written with the board. A recording's countdown is called `count` too, and is
// true only while the app runs, so it is not.
import assert from 'node:assert';
import { storedBoard } from '../src/shared/stored.ts';

const kept = (type: string) =>
  storedBoard({ cards: [{ id: type, type, count: true, loading: true }] }).cards.map(c => Object.keys(c).slice(2));

assert.deepStrictEqual(
  kept('collection'),
  [['count']],
  "a collection keeps its count, and nothing else that's running-only",
);
for (const type of ['voiceMemo', 'video']) assert.deepStrictEqual(kept(type), [[]], `a ${type} keeps no countdown`);
console.log('storedCount ok');
