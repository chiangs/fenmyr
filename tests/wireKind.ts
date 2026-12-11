// A wire's kind is Flow, Hierarchy or Plain, stored as `kind` with plain left off. One function reads it, one sets it with the
// look that goes with it, and a file's kind is kept even when this build doesn't know it. No app runs here.
import assert from 'node:assert';
import type { Wire } from '../src/shared/model.ts';
import { readWires } from '../src/shared/readWires.ts';
import { applyKind, isKind, KINDS, kindOf } from '../src/shared/wireKind.ts';
import { checks } from './support/checks.ts';

const c = checks();
const wire = (rest: Partial<Wire> = {}): Wire => ({ id: 'w', a: 'A', b: 'B', ...rest });
// a copy that applyKind may change, beside the wire as it began
const applied = (l: Wire, k: Parameters<typeof applyKind>[1]) => {
  const out = structuredClone(l);
  applyKind(out, k);
  return out;
};

await c.check('kindOf reads flow and hierarchy as stored, and anything else or nothing as plain', () => {
  assert.strictEqual(kindOf(wire({ kind: 'flow' })), 'flow');
  assert.strictEqual(kindOf(wire({ kind: 'hierarchy' })), 'hierarchy');
  assert.strictEqual(kindOf(wire({ kind: 'plain' })), 'plain', 'a stored plain reads as plain');
  assert.strictEqual(kindOf(wire({ kind: 'sequence' })), 'plain', 'a kind this build does not know reads as plain');
  assert.strictEqual(kindOf(wire({ kind: '' })), 'plain', 'an empty kind reads as plain');
  assert.strictEqual(kindOf(wire()), 'plain', 'a wire with none is plain');
});

await c.check('isKind accepts the three kinds and nothing else', () => {
  assert.deepStrictEqual([...KINDS], ['flow', 'hierarchy', 'plain']);
  for (const k of KINDS) assert(isKind(k), k);
  for (const x of ['sequence', '', 'Flow', 3, null, undefined, {}]) assert(!isKind(x), String(x));
});

await c.check('Hierarchy sets angled and keeps any arrow, a bend and a turn', () => {
  assert.deepStrictEqual(applied(wire(), 'hierarchy'), wire({ kind: 'hierarchy', angled: true }));
  for (const arrow of [true, 'both'] as const)
    assert.deepStrictEqual(
      applied(wire({ arrow, bend: 40, turn: 0.3 }), 'hierarchy'),
      wire({ arrow, bend: 40, turn: 0.3, kind: 'hierarchy', angled: true }),
      `an arrow of ${arrow} stays, and so do the bend and the turn`,
    );
  assert.strictEqual(applied(wire({ arrow: false }), 'hierarchy').arrow, false, 'a stored false is left as it was');
});

await c.check('Flow puts an arrowhead at b on a wire with none, and leaves one or both as they are', () => {
  assert.deepStrictEqual(applied(wire(), 'flow'), wire({ kind: 'flow', arrow: true }), 'none gets one at b');
  assert.deepStrictEqual(applied(wire({ arrow: false }), 'flow'), wire({ kind: 'flow', arrow: true }), 'so does false');
  assert.deepStrictEqual(applied(wire({ arrow: true }), 'flow'), wire({ kind: 'flow', arrow: true }));
  assert.deepStrictEqual(applied(wire({ arrow: 'both' }), 'flow'), wire({ kind: 'flow', arrow: 'both' }));
  assert.deepStrictEqual(
    applied(wire({ bend: 0, dash: true }), 'flow').angled,
    undefined,
    'and the shape is not touched',
  );
});

await c.check('Plain deletes the kind and changes nothing else', () => {
  const look: Partial<Wire> = {
    arrow: 'both',
    angled: true,
    turn: 0.3,
    bend: 40,
    w: 4,
    color: '#4f8fc9',
    dash: true,
    label: 'is part of',
  };
  for (const kind of ['flow', 'hierarchy', 'sequence'])
    assert.deepStrictEqual(applied(wire({ ...look, kind }), 'plain'), wire({ ...look }), `from ${kind}`);
  assert.deepStrictEqual(applied(wire(), 'plain'), wire(), 'a plain wire stays as it is');
  assert(!('kind' in applied(wire({ kind: 'flow' }), 'plain')), 'the key is gone, not set to undefined');
});

await c.check('a kind set and read back is the kind', () => {
  for (const k of KINDS) assert.strictEqual(kindOf(applied(wire(), k)), k);
});

await c.check('readWires keeps flow, hierarchy and a kind it does not know, and drops what is not a kind', () => {
  const read = (kind: unknown) => readWires([{ id: 'w', a: 'A', b: 'B', kind }])[0];
  assert.strictEqual(read('flow')?.kind, 'flow');
  assert.strictEqual(read('hierarchy')?.kind, 'hierarchy');
  assert.strictEqual(read('sequence')?.kind, 'sequence', 'a newer build’s kind survives a read and a save here');
  assert.strictEqual(read(3)?.kind, undefined, 'a number is dropped');
  assert.strictEqual(read('')?.kind, undefined, 'an empty string is dropped');
  assert.strictEqual(read(true)?.kind, undefined, 'and so is a boolean');
  assert(!('kind' in (read(null) ?? {})), 'with the key gone');
  assert.deepStrictEqual(read(3), { id: 'w', a: 'A', b: 'B' }, 'and the rest of the wire opens');
});

c.done();
console.log('WIRE KIND OK');
