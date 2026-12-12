// Where the card of questions about a process's missing time goes, with no app: as wide and as tall as its questions need,
// where she put it when that is empty, else in the empty space nearest, and where the person is looking when she gave no
// place. It lands clear of every card, a section's lane too, so it hides no step and sits in no one's lane.
import assert from 'node:assert';
import { checklistHeight } from '../src/shared/checklistFit.ts';
import { QUESTIONS_WIDE, roomForQuestions } from '../src/web/myra/questionRoom.ts';
import { checks } from './support/checks.ts';

type Box = { x: number; y: number; w: number; h: number };
const lane: Box = { x: -40, y: -40, w: 1300, h: 260 };
const steps: Box[] = Array.from({ length: 8 }, (_, i) => ({
  x: (i % 4) * 300,
  y: Math.floor(i / 4) * 220,
  w: 220,
  h: 140,
}));
const others = [lane, ...steps];
const items = ['Who: one question?', 'Who: another question, a little longer than the first one is?'];
const title = 'Questions about the time that isn’t on the map';
const meets = (a: Box, z: Box) => a.x < z.x + z.w && z.x < a.x + a.w && a.y < z.y + z.h && z.y < a.y + a.h;
const clear = (room: Box) => !others.some(o => meets(room, o));

const c = checks();

await c.check('it is as wide as questions need and as tall as checklistHeight says', () => {
  const room = roomForQuestions({ title }, items, { x: 5000, y: 5000 }, others);
  assert.strictEqual(room.w, QUESTIONS_WIDE);
  assert.strictEqual(room.h, checklistHeight(title, items, QUESTIONS_WIDE));
});

await c.check('with no place from her it goes where the person looks, and where that is empty it stays', () => {
  const room = roomForQuestions({ title }, items, { x: 5000, y: 5000 }, others);
  assert.deepStrictEqual([room.x, room.y], [5000 - room.w / 2, 5000 - room.h / 2]);
});

await c.check('with the person looking at the middle of the process it goes clear of every step and the lane', () => {
  const room = roomForQuestions({ title }, items, { x: 600, y: 300 }, others);
  assert.ok(clear(room), `${JSON.stringify(room)} meets a card or the lane`);
});

await c.check('a place she gave that is empty is kept, and one on a step or in the lane is moved clear', () => {
  const free = roomForQuestions({ title, x: 1320, y: 0 }, items, { x: 600, y: 300 }, others);
  assert.deepStrictEqual([free.x, free.y], [1320, 0], 'beside the lane, where it is empty');
  assert.ok(clear(free));
  for (const [x, y] of [
    [300, 0],
    [0, 220],
    [100, 100],
    [-30, -30],
  ] as const) {
    const moved = roomForQuestions({ title, x, y }, items, { x: 600, y: 300 }, others);
    assert.ok(clear(moved), `from ${x}, ${y} it went to ${JSON.stringify(moved)}, which meets a card or the lane`);
  }
});

await c.check('only one of her two numbers is no place, so it goes where the person looks', () => {
  const half = roomForQuestions({ title, x: 300 }, items, { x: 5000, y: 5000 }, others);
  assert.deepStrictEqual([half.x, half.y], [5000 - half.w / 2, 5000 - half.h / 2]);
});

c.done();
console.log('QUESTION ROOM OK');
