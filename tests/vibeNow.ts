// Which reading a prototype's builds are on, from its chat alone: the vibe of the newest build that started and wasn't
// undone. No build gives none; a build that started without a vibe ends it; one still waiting its turn, with no start,
// and one undone are skipped, so the build before it decides. Builds sit on any message, among lines with none. Keep the
// look ends it: endVibe marks the newest build that speaks for the chat, which a board file keeps.
import assert from 'node:assert';
import { type BuildRecord, readBuildRecord } from '../src/shared/build.ts';
import { type ChatMsg, startedBuilds } from '../src/shared/chat.ts';
import { endVibe, vibeChanges, vibeNow } from '../src/shared/vibe.ts';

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

const run = [build('a', { vibe: 'Calm' }), said, build('b', { vibe: 'Calm' }), build('c', { started: false })];
const vibeOf = (m: ChatMsg | undefined) => m?.acts?.find((x): x is BuildRecord => x.kind === 'build')?.vibe;
assert.strictEqual(endVibe(run), true, 'a vibe build to end');
assert.strictEqual(vibeNow(run), null, 'once its look is kept the vibe has ended, so builds follow the design');
assert.deepStrictEqual(vibeOf(run[2]), { reading: 'Calm', kept: true }, 'the newest started build is marked');
assert.deepStrictEqual(vibeOf(run[0]), { reading: 'Calm' }, 'and not the one before it');
assert.deepStrictEqual(
  vibeChanges(run),
  { what: 'a', reading: 'Calm', changes: ['b'] },
  'its look can still be kept again, from the same builds',
);
assert.deepStrictEqual(vibeNow([...run, build('d', { vibe: 'Warm' })]), { reading: 'Warm' }, 'a new vibe begins anew');
assert.strictEqual(
  endVibe([build('a', { vibe: 'Calm' }), build('b')]),
  false,
  'no vibe to end after an ordinary build',
);
assert.strictEqual(endVibe([]), false, 'nor with no build');

const stored = (vibe: unknown) => readBuildRecord({ board: 'pb', build: 'b', request: 'r', cards: 1, vibe })?.vibe;
assert.deepStrictEqual(
  stored({ reading: 'Calm', kept: true }),
  { reading: 'Calm', kept: true },
  'a board file keeps it',
);
assert.deepStrictEqual(stored({ reading: 'Calm', kept: 'yes' }), { reading: 'Calm' }, 'and drops anything but true');
console.log('vibeNow: ok');
