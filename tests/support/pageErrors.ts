import assert from 'node:assert';

// What a launch says about the page errors it expects. close() fails on any other, so an uncaught error that no test
// asserted on still fails the test that caused it. `allow` matches the messages the test provokes and `why` says what
// raises them (naming the bug, when it is one); `ignoreAll` is for a caller that does not judge the page it launched,
// such as the other side of a comparison, which may be an older build, or a run that reports `errors` itself.
export type PageErrors = { allow: RegExp; why: string } | { ignoreAll: true; why: string };

// For tests/perf.ts and tools/visual-diff.ts, which launch another ref's build beside this one: a page error from the
// ref is not this branch's to fail on, and this side's is still judged.
export const OTHER_BUILD: PageErrors = {
  ignoreAll: true,
  why: 'the other side is another build, and an older one may raise errors this branch never had',
};

export function strayPageErrors(errors: readonly string[], expected: PageErrors | undefined): string[] {
  if (!expected) return [...errors];
  if ('ignoreAll' in expected) return [];
  // search() ignores a global or sticky flag's lastIndex, which test() would carry from one message to the next
  return errors.filter(e => e.search(expected.allow) === -1);
}

export function assertNoStrayPageErrors(errors: readonly string[], expected: PageErrors | undefined) {
  assert.deepStrictEqual(
    strayPageErrors(errors, expected),
    [],
    'the page raised an error (or broke its Content Security Policy) that this launch does not expect. A test that expects one passes launch({ pageErrors: { allow: /the message/, why } })',
  );
}
