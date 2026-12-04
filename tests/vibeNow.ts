// Which reading a prototype's builds are on, from its chat alone: the vibe of the newest build that started and wasn't
// undone. No build gives none; a build that started without a vibe ends it; one still waiting its turn, with no start,
// and one undone are skipped, so the build before it decides. Builds sit on any message, among lines with none.
import assert from 'node:assert';
import type { BuildRecord } from '../src/shared/build.ts';
import { type ChatMsg, startedBuilds } from '../src/shared/chat.ts';
import { vibeNow } from '../src/shared/vibe.ts';

const START = { at: 1, snapshot: 'a'.repeat(40) };
type Opts = { vibe?: string; started?: boolean; undone?: boolean };
const build = (id: string, { vibe, started = true, undone }: Opts = {}): ChatMsg => {
  const a: BuildRecord = {
    kind: 'build',
    board: 'pb',
    build: id,
    request: id,
    cards: 3,
    ...(started ? { start: START } : {}),
    ...(vibe === undefined ? {} : { vibe: { reading: vibe } }),
    ...(undone ? { undone: true as const } : {}),
  };
  return { who: 'myra', text: '', t: 1, acts: [a] };
};
const said: ChatMsg = { who: 'me', text: 'make it warmer', t: 1 };

assert.strictEqual(vibeNow([]), null, 'no chat');
assert.strictEqual(vibeNow([said]), null, 'no build');
assert.deepStrictEqual(vibeNow([said, build('a', { vibe: 'Calm' }), said]), { reading: 'Calm' }, 'a vibe build');
assert.deepStrictEqual(vibeNow([build('a')]), null, 'an ordinary build');

assert.deepStrictEqual(
  vibeNow([build('a', { vibe: 'Calm' }), build('b', { vibe: 'Warm' })]),
  { reading: 'Warm' },
  'the newest of two vibe builds',
);
assert.strictEqual(
  vibeNow([build('a', { vibe: 'Calm' }), build('b')]),
  null,
  'an ordinary build after a vibe one ends it',
);
assert.deepStrictEqual(vibeNow([build('a'), build('b', { vibe: 'Calm' })]), { reading: 'Calm' }, 'and one can begin');

assert.deepStrictEqual(
  vibeNow([build('a', { vibe: 'Calm' }), build('b', { started: false })]),
  { reading: 'Calm' },
  'a build that never started is skipped',
);
assert.deepStrictEqual(
  vibeNow([build('a'), build('b', { vibe: 'Calm' }), build('c', { started: false })]),
  { reading: 'Calm' },
  'also after a vibe one that waits behind an ordinary build',
);
assert.strictEqual(
  vibeNow([build('a', { vibe: 'Calm', started: false })]),
  null,
  'a vibe build that has not started has said nothing yet',
);

assert.deepStrictEqual(
  vibeNow([build('a', { vibe: 'Calm' }), build('b', { vibe: 'Warm', undone: true })]),
  { reading: 'Calm' },
  'an undone vibe build leaves the one before it to decide',
);
assert.deepStrictEqual(
  vibeNow([build('a', { vibe: 'Calm' }), build('b', { undone: true })]),
  { reading: 'Calm' },
  'an undone ordinary build is skipped too, so the vibe build before it decides',
);
assert.strictEqual(
  vibeNow([build('a'), build('b', { vibe: 'Calm', undone: true })]),
  null,
  'and an undone vibe build over an ordinary one leaves it ordinary',
);
assert.strictEqual(
  vibeNow([build('a', { vibe: 'Calm', undone: true })]),
  null,
  'nothing is left when the only build is undone',
);

assert.deepStrictEqual(
  startedBuilds([build('a'), said, build('b', { started: false }), build('c')]).map(a => a.build),
  ['a', 'c'],
  'the started builds, oldest first',
);


// a vibe build still waiting or running here has no start yet, and a follow-up asked meanwhile is a vibe build too
const live = (id: string) => id === 'b';
assert.deepStrictEqual(
  vibeNow([build('a'), build('b', { vibe: 'Calm', started: false })], live),
  { reading: 'Calm' },
  'a live vibe build counts before it starts',
);
assert.strictEqual(
  vibeNow([build('a', { vibe: 'Calm' }), build('b', { started: false })], live),
  null,
  'a live ordinary build after a vibe one ends it',
);
assert.strictEqual(
  vibeNow([build('a'), build('c', { vibe: 'Calm', started: false })], live),
  null,
  'one that never started and is not live is skipped',
);
console.log('vibeNow: ok');
