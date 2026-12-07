// What crosses the bridge when an operation fails: a code and the words, read by the page into a HostError. No app runs
// here, because the reading is a pure function of what the host sends.
import assert from 'node:assert';
import { asCode, ERROR_CODES, errorReply, HostError, readHostError } from '../src/shared/hostError.ts';

// the host's side: a HostError keeps its code, anything else is `failed`, and the words are what it said
assert.deepStrictEqual(errorReply(new HostError('missing', 'no such note')), {
  code: 'missing',
  message: 'no such note',
});
assert.deepStrictEqual(errorReply(new Error('boom')), { code: 'failed', message: 'boom' });
assert.deepStrictEqual(errorReply('plain words'), { code: 'failed', message: 'plain words' });
assert.deepStrictEqual(
  errorReply(new Error('')),
  { code: 'failed', message: 'Error' },
  'an error with no words still says something',
);
assert.deepStrictEqual(
  errorReply(Object.assign(new Error('no such file'), { code: 'ENOENT' })),
  { code: 'failed', message: 'no such file' },
  "Node's own codes are not ours",
);

// the page's side, with what the host sent after the trip over IPC (structured clone)
const trip = (e: unknown) => readHostError(structuredClone(errorReply(e)));
for (const code of ERROR_CODES) {
  const read = trip(new HostError(code, `said ${code}`));
  assert(read instanceof HostError && read instanceof Error, `${code} arrives as a HostError`);
  assert.strictEqual(read.code, code);
  assert.strictEqual(read.message, `said ${code}`);
}
assert.strictEqual(trip(new Error('boom')).code, 'failed');
assert.strictEqual(trip(new Error('boom')).message, 'boom');

// anything else the page is given is `failed` with its words
assert.deepStrictEqual(
  [
    { code: 'no-such-code', message: 'new host, old page' },
    { message: 'no code' },
    'a bare string',
    42,
    null,
    undefined,
  ].map(v => {
    const e = readHostError(v);
    return [e.code, e.message];
  }),
  [
    ['failed', 'new host, old page'],
    ['failed', 'no code'],
    ['failed', 'a bare string'],
    ['failed', '42'],
    ['failed', 'null'],
    ['failed', 'undefined'],
  ],
);
assert.strictEqual(readHostError(new Error('boom')).message, 'boom', 'an Error keeps its words');
const kept = new HostError('timeout', 'slow');
assert.strictEqual(readHostError(kept), kept, 'a HostError is read as itself');
assert.deepStrictEqual(
  [asCode('missing'), asCode('ENOENT'), asCode(undefined), asCode({ code: 'missing' })],
  ['missing', undefined, undefined, undefined],
);

console.log('HOST ERROR OK');
