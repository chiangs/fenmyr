// A build's brief says which section each card sits in ("in"), so the lanes a board draws with sections reach the builder:
// the smallest section that holds the card, only when that section is sent too, and nothing for a card outside them all.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { checks } from './support/checks.ts';

const section = (id: string, x: number, y: number, w: number, h: number): Card => ({
  id,
  type: 'section',
  x,
  y,
  w,
  h,
  name: id,
});
const note = (id: string, x: number, y: number): Card => ({ id, type: 'note', x, y, w: 100, h: 60, title: id });

// two lanes, a phase inside the first, and an end outside both
const board = {
  cards: [
    section('lane-sam', 0, 0, 800, 200),
    section('lane-priya', 0, 220, 800, 200),
    section('phase-1', 20, 20, 300, 160),
    note('submit', 40, 40),
    note('check', 400, 40),
    note('approve', 40, 260),
    note('paid', 900, 100),
  ],
  wires: [],
};
const sent = (sel: string[] = []) =>
  new Map(
    buildBriefs(board, new Set(sel), false).briefs.map(b => {
      const parsed: unknown = JSON.parse(b.text);
      const into = typeof parsed === 'object' && parsed !== null && 'in' in parsed ? parsed.in : undefined;
      return [b.id, into];
    }),
  );

const c = checks();

await c.check('each card names the smallest section that holds it, and a card outside every section names none', () => {
  const into = sent();
  assert.strictEqual(into.get('submit'), 'phase-1', 'inside the phase, which is inside Sam’s lane');
  assert.strictEqual(into.get('check'), 'lane-sam');
  assert.strictEqual(into.get('approve'), 'lane-priya');
  assert.strictEqual(into.get('paid'), undefined);
  assert.strictEqual(into.get('phase-1'), 'lane-sam', 'a section sits in a bigger one');
  assert.strictEqual(into.get('lane-sam'), undefined);
});

await c.check('a section that isn’t sent isn’t named, so no card points at something the builder can’t read', () => {
  const into = sent(['submit', 'approve', 'lane-priya']);
  assert.strictEqual(into.get('submit'), undefined, 'neither the phase nor Sam’s lane was sent');
  assert.strictEqual(into.get('approve'), 'lane-priya');
});

c.done();
