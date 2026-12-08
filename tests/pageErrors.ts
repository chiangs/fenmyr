// An uncaught error on the page fails the test that caused it, even when the test never looks at `errors`: close()
// throws, after the app is closed and its data folder removed, unless the launch says it expects that message and why.
import assert from 'node:assert';
import fs from 'node:fs';
import { type Launched, launch } from './support/launch.ts';
import { OTHER_BUILD, strayPageErrors } from './support/pageErrors.ts';

const typeError = 'TypeError: x is not a function';
const refError = 'ReferenceError: y is not defined';
assert.deepStrictEqual(
  strayPageErrors([typeError, refError], undefined),
  [typeError, refError],
  'by default every one counts',
);
assert.deepStrictEqual(
  strayPageErrors([typeError, refError], { allow: /TypeError/, why: 'a test' }),
  [refError],
  'an allowed message is let through and any other still counts',
);
assert.deepStrictEqual(
  strayPageErrors([typeError, refError], { allow: /Error/g, why: 'a test' }),
  [],
  'a global pattern keeps no state from one message to the next',
);
assert.deepStrictEqual(
  strayPageErrors([typeError, refError], OTHER_BUILD),
  [],
  'another build’s errors are not judged',
);
await assert.rejects(
  launch({ pageErrors: { ignoreAll: true, why: ' ' } }),
  /needs a why/,
  'an opt-out with no reason is refused before anything starts',
);

const throwOnPage = async (l: Launched, message: string) => {
  const raised = l.page.waitForEvent('pageerror');
  await l.page.evaluate(m => {
    setTimeout(() => {
      throw new Error(m);
    }, 0);
  }, message);
  await raised;
};

const stray = await launch();
const strayProcess = stray.app.process();
await throwOnPage(stray, 'boom on purpose');
assert.deepStrictEqual(stray.errors, ['boom on purpose'], 'the launch collects it, as before');
await assert.rejects(
  stray.close(),
  (e: unknown) => {
    assert.ok(e instanceof assert.AssertionError, 'close() fails with an assertion');
    assert.deepStrictEqual(e.actual, ['boom on purpose'], 'that lists the message');
    return true;
  },
  'close() fails on an error the test never asserted on',
);
assert.notStrictEqual(strayProcess.exitCode ?? strayProcess.signalCode, null, 'and the app is closed');
assert.ok(!fs.existsSync(stray.data), 'and its data folder is gone');

const expected = await launch({
  pageErrors: { allow: /boom on purpose/, why: 'this test throws on the page on purpose' },
});
await throwOnPage(expected, 'boom on purpose');
await expected.close();
assert.deepStrictEqual(
  expected.errors,
  ['boom on purpose'],
  'an allowed error stays in errors, for a test that reads it',
);
console.log('pageErrors: ok');
