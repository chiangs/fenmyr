import assert from 'node:assert';
import { checks } from './support/checks.ts';

// what a call prints, line by line
async function printed(run: () => Promise<void>): Promise<string[]> {
  const lines: string[] = [];
  const log = console.log;
  console.log = (...args: unknown[]) => void lines.push(args.join(' '));
  try {
    await run();
  } finally {
    console.log = log;
  }
  return lines;
}

const passing = checks({ file: 'sample.ts' });
assert.deepStrictEqual(
  await printed(async () => {
    await passing.check('an async check', async () => {});
    await passing.check('a plain check', () => {});
    passing.done();
  }),
  [],
  'checks that pass print nothing and done() returns',
);

const odd = 'with 100%, a: colon';
const failing = checks({ file: 'sample.ts' });
let thrown: unknown;
const lines = await printed(async () => {
  await failing.check('fine', () => {});
  await failing.check(odd, () => assert.fail('line one\nline two'));
  await failing.check('a string thrown', () => {
    throw 'plain text';
  });
  try {
    failing.done();
  } catch (e) {
    thrown = e;
  }
});
assert.deepStrictEqual(
  lines,
  [
    '::error title=sample.ts › with 100%25%2C a%3A colon::line one%0Aline two',
    `FAILED ${odd}: line one\nline two`,
    '::error title=sample.ts › a string thrown::plain text',
    'FAILED a string thrown: plain text',
  ],
  'each failed check gets an annotation, with its title and message escaped, and a FAILED line with the check’s name',
);
assert.ok(thrown instanceof assert.AssertionError, 'done() throws an assertion');
assert.strictEqual(
  thrown.message,
  `2 of 3 checks failed:\n  ${odd}\n  a string thrown`,
  'which lists the names of the checks that failed, not “every check passes”',
);

const order: string[] = [];
const hooked = checks({
  file: 'sample.ts',
  before: () => {
    order.push('before');
    if (order.length === 4) throw new Error('the page is gone');
  },
  after: async () => void order.push('after'),
});
await printed(async () => {
  await hooked.check('one', () => void order.push('one'));
  await hooked.check('two', () => void order.push('two'));
  await hooked.check('three', () => void order.push('three'));
});
assert.deepStrictEqual(
  order,
  ['before', 'one', 'after', 'before', 'after', 'before', 'three', 'after'],
  'before and after run around every check, and a before that throws is that check’s failure, with after still run',
);
await printed(async () => assert.throws(() => hooked.done(), /1 of 3 checks failed:\n {2}two$/));

const watched = checks({ file: 'sample.ts', progress: true });
assert.deepStrictEqual(
  await printed(async () => {
    await watched.check('good', () => {});
    await watched.check('bad', () => assert.fail('no'));
  }),
  ['ok    good', 'FAIL  bad'],
  'a test that asks for it sees each check end as it goes',
);

console.log('CHECKS OK');
