// eventually(read, expected) (tests/support/eventually.ts): reads again until the whole state is the expected one, instead
// of acting on a sign that part of it landed. It returns the state, treats a read that throws as not there yet, and when
// time is up fails with the last state read set against the expected one, so the failure says what was wrong.
import assert from 'node:assert';
import { eventually, eventuallyFind } from './support/eventually.ts';

const SHORT = { timeout: 300, every: 10 };

// a state that fills in over several reads, as a page does while a change is still landing
const arriving = <T>(states: [T, ...T[]]) => {
  let n = 0;
  return { read: () => states[Math.min(n++, states.length - 1)] ?? states[0], reads: () => n };
};

const failure = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (e) {
    return e;
  }
  assert.fail('it did not fail');
};

// it waits through the half-there states and returns the one it wanted
{
  const s = arriving([
    { tabs: ['App.tsx'] },
    { tabs: ['App.tsx', 'styles.css'] },
    { tabs: ['App.tsx', 'styles.css', 'Values'] },
  ]);
  const got = await eventually(s.read, { tabs: ['App.tsx', 'styles.css', 'Values'] }, SHORT);
  assert.deepStrictEqual(got, { tabs: ['App.tsx', 'styles.css', 'Values'] }, 'it returns the state it was waiting for');
  assert.strictEqual(s.reads(), 3, 'after reading each of the earlier ones');
}

// a read that is already right returns at once, and an async read is awaited
{
  const s = arriving([1]);
  assert.strictEqual(await eventually(async () => s.read(), 1, SHORT), 1);
  assert.strictEqual(s.reads(), 1, 'one read when the state is already there');
}

// equal means strictly deep-equal: a number is not its text, and a missing field is not an undefined one
{
  const e = await failure(() => eventually<unknown>(() => ({ n: 1 }), { n: '1' }, { ...SHORT, label: 'the count' }));
  assert.ok(e instanceof assert.AssertionError, 'a state that never matches fails as an assertion');
  const never = await failure(() => eventually<unknown>(() => ({ a: 1 }), { a: 1, b: undefined }, SHORT));
  assert.ok(
    never instanceof assert.AssertionError,
    'and a field that is only undefined does not match one that is missing',
  );
}

// the failure names the state, how long it waited, and sets the last read against what was expected
{
  const e = await failure(() =>
    eventually(
      () => ({ tabs: ['App.tsx', 'Values'], dropdown: false }),
      { tabs: ['App.tsx', 'styles.css', 'Values'], dropdown: true },
      {
        ...SHORT,
        label: 'the code pane',
      },
    ),
  );
  assert.ok(e instanceof assert.AssertionError);
  assert.match(
    e.message,
    /^the code pane was still not what it should be after 300 ms \(\d+ reads\)/,
    'it says what and for how long',
  );
  assert.match(e.message, /\+ actual - expected/, 'and shows the two side by side');
  assert.match(e.message, /\+\s+dropdown: false/, 'with what the page had');
  assert.match(e.message, /-\s+dropdown: true/, 'and what the test expected');
  assert.deepStrictEqual(e.actual, { tabs: ['App.tsx', 'Values'], dropdown: false }, 'the last read is on the error');
  assert.deepStrictEqual(e.expected, { tabs: ['App.tsx', 'styles.css', 'Values'], dropdown: true });
}

// a read that throws is not there yet: a page that is reloading fails an evaluate for a moment
{
  let n = 0;
  const got = await eventually(
    () => {
      if (++n < 3) throw new Error('Execution context was destroyed');
      return 'ready';
    },
    'ready',
    SHORT,
  );
  assert.strictEqual(got, 'ready');
  const e = await failure(() =>
    eventually(
      () => {
        throw new Error('Target closed');
      },
      'ready',
      SHORT,
    ),
  );
  assert.ok(e instanceof assert.AssertionError);
  assert.match(e.message, /every read threw, the last with Target closed/, 'a read that never gives anything says why');
  let later = 0;
  const half = await failure(() =>
    eventually(
      () => {
        if (++later > 1) throw new Error('Target closed');
        return 'not yet';
      },
      'ready',
      SHORT,
    ),
  );
  assert.ok(half instanceof assert.AssertionError);
  assert.match(
    half.message,
    /'not yet' !== 'ready'(.|\n)*The last read threw: Target closed/,
    'and a late throw is reported with the last value',
  );
}

// eventuallyFind takes something out of the state by a pattern, and shows the whole state when nothing fits
{
  const s = arriving([['Opening…'], ['Opening…', 'I added “Plans 2” with 1 folder ✦']]);
  const line = await eventuallyFind(s.read, lines => lines.find(l => l.startsWith('I added')), SHORT);
  assert.strictEqual(line, 'I added “Plans 2” with 1 folder ✦', 'it returns what the pattern found, once it is there');
  const e = await failure(() =>
    eventuallyFind(
      () => ['Opening…', 'Made “Acme copy” ✦'],
      lines => lines.find(l => l.startsWith('I added')),
      {
        ...SHORT,
        label: 'her line about the import',
      },
    ),
  );
  assert.ok(e instanceof assert.AssertionError);
  assert.match(e.message, /^her line about the import never came in 300 ms/);
  assert.match(
    e.message,
    /the last read was \[\s*'Opening…',\s*'Made “Acme copy” ✦'\s*\]/,
    'and says what was there instead',
  );
}

console.log('EVENTUALLY OK');
