// A test waits for the state it asserts, not for a sign that something is on its way. A word that appeared, a class that
// came on or a count that moved says one part has landed, and a read of the whole state right after it finds the rest
// still on its way on a loaded runner. This reads the whole state again until it is the one the test expects.
import assert from 'node:assert';
import { setTimeout as pause } from 'node:timers/promises';
import { inspect, isDeepStrictEqual } from 'node:util';

export type EventuallyOptions = {
  /** How long to keep reading, in ms. */
  timeout?: number;
  /** The pause between two reads, in ms. */
  every?: number;
  /** What the state is, for the failure: "the code pane's tabs". */
  label?: string;
};

const TIMEOUT = 15000;
const EVERY = 50;

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Reads until the value deep-equals `expected` (strictly, as `assert.deepStrictEqual` does) and returns it. `read` is
 * anything that gives the state: a `page.evaluate`, a file read, a count. A read that throws counts as not yet there,
 * since a page being reloaded fails its evaluate for a moment. When time is up it fails with the last value read set
 * against the expected one, as `deepStrictEqual` shows them, or with the error the last read threw.
 */
export async function eventually<T>(
  read: () => T | Promise<T>,
  expected: T,
  { timeout = TIMEOUT, every = EVERY, label = 'the state' }: EventuallyOptions = {},
): Promise<T> {
  const end = Date.now() + timeout;
  let last: { value: T } | undefined;
  let threw: unknown;
  let reads = 0;
  for (;;) {
    reads++;
    try {
      const value = await read();
      last = { value };
      threw = undefined;
      if (isDeepStrictEqual(value, expected)) return value;
    } catch (e) {
      threw = e;
    }
    if (Date.now() >= end) break;
    await pause(every);
  }
  const waited = `${label} was still not what it should be after ${timeout} ms (${reads} reads)`;
  if (last === undefined) assert.fail(`${waited}: every read threw, the last with ${reasonOf(threw)}`);
  try {
    assert.deepStrictEqual(last.value, expected);
  } catch (e) {
    const diff = e instanceof assert.AssertionError ? e.message : reasonOf(e);
    const why = threw === undefined ? '' : `\nThe last read threw: ${reasonOf(threw)}`;
    throw new assert.AssertionError({
      message: `${waited}\n${diff}${why}`,
      actual: last.value,
      expected,
      operator: 'eventually',
    });
  }
  assert.fail(`${waited}: it matched only on the last look`);
}

/**
 * Reads until `find` takes something out of the value, and returns what it took, for a state the test can name only by a
 * pattern, such as a line that starts with some words. When time is up it fails with the last value read, in full, so the
 * failure says what was there instead.
 */
export async function eventuallyFind<T, R>(
  read: () => T | Promise<T>,
  find: (value: T) => R | undefined,
  { timeout = TIMEOUT, every = EVERY, label = 'what the test waits for' }: EventuallyOptions = {},
): Promise<R> {
  const end = Date.now() + timeout;
  let last: { value: T } | undefined;
  let threw: unknown;
  let reads = 0;
  for (;;) {
    reads++;
    try {
      const value = await read();
      last = { value };
      threw = undefined;
      const found = find(value);
      if (found !== undefined) return found;
    } catch (e) {
      threw = e;
    }
    if (Date.now() >= end) break;
    await pause(every);
  }
  const waited = `${label} never came in ${timeout} ms (${reads} reads)`;
  const seen = last === undefined ? 'no read gave a value' : `the last read was ${inspect(last.value, { depth: 6 })}`;
  const why = threw === undefined ? '' : `\nThe last read threw: ${reasonOf(threw)}`;
  assert.fail(`${waited}: ${seen}${why}`);
}
