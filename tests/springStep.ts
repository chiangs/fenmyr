// Tests with no app that the motion helper's spring step gives, to the last digit, what the height grips' own loop gave
// before it moved there: from rest to hot and back, over uneven frame times with a first step of 0.
import assert from 'node:assert';
import { type Spring, stepSpring } from '../src/web/ui/motion.ts';

const WIDTH: Spring = { k: 190, c: 14 };
const THICK: Spring = { k: 230, c: 7 };
const DTS_MS = [0, 16, 16, 8, 32, 16, 8, 8, 32, 32, 16, 0, 16, 16, 8, 32, 16, 16, 16, 16];
const STEPS = [...DTS_MS, ...DTS_MS, ...DTS_MS].map(ms => ms / 1000);

// the integration as gripBulge wrote it inline before: velocity first, then position with the new velocity
function oracle(x: number, v: number, goal: number, s: Spring, dt: number): [number, number] {
  v += (-s.k * (x - goal) - s.c * v) * dt;
  x += v * dt;
  return [x, v];
}

const cases: [string, Spring, number, number][] = [
  ['width', WIDTH, 15, 20],
  ['thickness', THICK, 4, 11],
];
for (const [name, spring, rest, hot] of cases) {
  let [x, v] = [rest, 0];
  let [ox, ov] = [rest, 0];
  STEPS.forEach((dt, i) => {
    const goal = Math.floor(i / DTS_MS.length) === 1 ? rest : hot;
    [x, v] = stepSpring(x, v, goal, spring, dt);
    [ox, ov] = oracle(ox, ov, goal, spring, dt);
    assert.ok(Math.abs(x - ox) <= 1e-12, `${name} x at step ${i}: ${x} against ${ox}`);
    assert.ok(Math.abs(v - ov) <= 1e-12, `${name} v at step ${i}: ${v} against ${ov}`);
  });
  assert.ok(Math.abs(x - ox) <= 1e-12 && ox !== rest, `${name} moved`);
}
console.log('springStep ok');
