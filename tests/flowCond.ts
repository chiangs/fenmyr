// What the flow engine reads a case with, no app: a condition holds or doesn't as written (a field with no value fails
// every test but !=), message slots are written out (money with its currency and thousands, a slot with nothing to
// write left as it is) and hours read as hours under a day and as days after.
import assert from 'node:assert';
import { fill, holds, hoursText } from '../src/kit/process/engine/cond.ts';
import type { Cond } from '../src/kit/process/engine/flow.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('a condition on a field with no value fails every test but !=, and set means something is there', () => {
  const look = {
    flow: { currency: '£', fields: [] },
    values: { n: 5, name: 'Sam', blank: '', yes: true },
    visits: { a: 1, b: 0 },
    ended: ['paid'],
    known: { p: ['n'] },
  };
  const field = (
    f: string,
    op: '<' | '<=' | '=' | '!=' | '>=' | '>' | 'set',
    value?: number | string | boolean,
  ): Cond => (value === undefined ? { kind: 'field', field: f, op } : { kind: 'field', field: f, op, value });
  const ok = (cond: Cond, expected: boolean) => assert.equal(holds(cond, look), expected, JSON.stringify(cond));
  ok(field('n', '<', 6), true);
  ok(field('n', '<', 5), false);
  ok(field('n', '<=', 5), true);
  ok(field('n', '>=', 5), true);
  ok(field('n', '>', 5), false);
  ok(field('n', '=', 5), true);
  ok(field('n', '!=', 5), false);
  ok(field('name', '=', 'Sam'), true);
  ok(field('name', '<', 'Tom'), false);
  ok(field('yes', '=', true), true);
  ok(field('gone', '<', 5), false);
  ok(field('gone', '=', 5), false);
  ok(field('gone', '>=', 5), false);
  ok(field('gone', '!=', 5), true);
  ok(field('gone', 'set'), false);
  ok(field('blank', 'set'), false);
  ok(field('n', 'set'), true);
  ok({ kind: 'visited', step: 'a' }, true);
  ok({ kind: 'visited', step: 'b' }, false);
  ok({ kind: 'visited', step: 'c' }, false);
  ok({ kind: 'ended', end: 'paid' }, true);
  ok({ kind: 'ended', end: 'rejected' }, false);
  ok({ kind: 'knows', person: 'p', field: 'n' }, true);
  ok({ kind: 'knows', person: 'p', field: 'name' }, false);
  ok({ kind: 'knows', person: 'q', field: 'n' }, false);
  ok({ kind: 'all', of: [field('n', '>', 1), { kind: 'not', of: { kind: 'visited', step: 'c' } }] }, true);
  ok({ kind: 'any', of: [field('n', '>', 9), { kind: 'ended', end: 'paid' }] }, true);
  ok({ kind: 'any', of: [] }, false);
  ok({ kind: 'all', of: [] }, true);
});

await c.check(
  'message slots are written out: money with its currency, the rest as they are, the missing left alone',
  () => {
    const fields = [
      { id: 'amount', label: 'Amount', type: 'money' as const, options: [], cards: [] },
      { id: 'purpose', label: 'Purpose', type: 'text' as const, options: [], cards: [] },
      { id: 'receipt', label: 'Receipt', type: 'yesno' as const, options: [], cards: [] },
      { id: 'days', label: 'Days', type: 'number' as const, options: [], cards: [] },
    ];
    const at = (values: Record<string, string | number | boolean>, currency = '£') =>
      fill('{amount}|{purpose}|{receipt}|{days}|{reason}', {
        flow: { currency, fields },
        values,
        visits: {},
        ended: [],
        known: {},
      });
    assert.equal(at({ amount: 1001, purpose: 'Taxi', receipt: true, days: 1001 }), '£1,001|Taxi|yes|1001|{reason}');
    assert.equal(at({ amount: 99.5, receipt: false }), '£99.50|{purpose}|no|{days}|{reason}');
    assert.equal(at({ amount: 1234567.891 }), '£1,234,567.89|{purpose}|{receipt}|{days}|{reason}');
    assert.equal(
      at({ amount: 0, purpose: '' }),
      '£0|{purpose}|{receipt}|{days}|{reason}',
      'text with nothing in it is no value',
    );
    assert.equal(at({ amount: 12.5 }, '€'), '€12.50|{purpose}|{receipt}|{days}|{reason}');
  },
);

await c.check('hours read as hours under a day, and as days after', () => {
  // not `.map(hoursText)`, which would hand each index to it as the length of a day
  const texts = [0, 5, 23.5, 24, 48, 72, 28, 52, 71.999].map(h => hoursText(h));
  assert.deepEqual(texts, [
    '0 h',
    '5 h',
    '23 h 30 min',
    '1 day',
    '2 days',
    '3 days',
    '1 day 4 h',
    '2 days 4 h',
    '3 days',
  ]);
});

c.done();
