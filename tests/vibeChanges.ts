// What a vibe's look is written from, from the chat alone: the words after /vibe (the first build's request), her reading,
// and the requests of the follow-ups on that reading. Only builds that started and weren't undone count, so an undone
// follow-up is not a change; an ordinary build after the vibe ones means no vibe is what the look came from, as vibeNow
// says; a reading from before a new /vibe is not part of the newer one's changes.
import assert from 'node:assert';
import type { BuildRecord } from '../src/shared/build.ts';
import type { ChatMsg } from '../src/shared/chat.ts';
import { vibeChanges, vibeNow } from '../src/shared/vibe.ts';

const START = { at: 1, snapshot: 'a'.repeat(40) };
type Opts = { vibe?: string; started?: boolean; undone?: boolean };
const build = (request: string, { vibe, started = true, undone }: Opts = {}): ChatMsg => {
  const a: BuildRecord = {
    kind: 'build',
    board: 'pb',
    build: request,
    request,
    cards: 3,
    ...(started ? { start: START } : {}),
    ...(vibe === undefined ? {} : { vibe: { reading: vibe } }),
    ...(undone ? { undone: true as const } : {}),
  };
  return { who: 'myra', text: '', t: 1, acts: [a] };
};
const said: ChatMsg = { who: 'me', text: 'make it warmer', t: 1 };

assert.strictEqual(vibeChanges([]), null, 'no chat');
assert.strictEqual(vibeChanges([said]), null, 'no build');
assert.strictEqual(vibeChanges([build('landing page')]), null, 'an ordinary build');

assert.deepStrictEqual(
  vibeChanges([said, build('landing page', { vibe: 'Calm' }), said]),
  { what: 'landing page', reading: 'Calm', changes: [] },
  'one vibe build asked for what, with nothing changed since',
);

assert.deepStrictEqual(
  vibeChanges([
    build('landing page', { vibe: 'Calm' }),
    said,
    build('make it warmer', { vibe: 'Calm' }),
    build('bigger headline', { vibe: 'Calm' }),
  ]),
  { what: 'landing page', reading: 'Calm', changes: ['make it warmer', 'bigger headline'] },
  'follow-ups are the changes, in order',
);

assert.deepStrictEqual(
  vibeChanges([
    build('landing page', { vibe: 'Calm' }),
    build('make it warmer', { vibe: 'Calm', undone: true }),
    build('bigger headline', { vibe: 'Calm' }),
  ]),
  { what: 'landing page', reading: 'Calm', changes: ['bigger headline'] },
  'an undone follow-up is not a change',
);
assert.deepStrictEqual(
  vibeChanges([build('landing page', { vibe: 'Calm', undone: true }), build('menu', { vibe: 'Calm' })]),
  { what: 'menu', reading: 'Calm', changes: [] },
  'an undone first build leaves the next to say what was asked for',
);
assert.strictEqual(
  vibeChanges([build('landing page', { vibe: 'Calm', undone: true })]),
  null,
  'nothing is left when the only build is undone',
);
assert.deepStrictEqual(
  vibeChanges([build('landing page', { vibe: 'Calm' }), build('fix the footer', { undone: true })]),
  { what: 'landing page', reading: 'Calm', changes: [] },
  'an undone ordinary build is skipped, so the vibe build before it decides',
);

assert.strictEqual(
  vibeChanges([build('landing page', { vibe: 'Calm' }), build('follow the design')]),
  null,
  'an ordinary build after the vibe ones ends it, as it ends vibeNow',
);
assert.strictEqual(
  vibeNow([build('landing page', { vibe: 'Calm' }), build('follow the design')]),
  null,
  'the same for vibeNow',
);
assert.deepStrictEqual(
  vibeChanges([build('landing page'), build('menu', { vibe: 'Calm' }), build('warmer', { vibe: 'Calm' })]),
  { what: 'menu', reading: 'Calm', changes: ['warmer'] },
  'an ordinary build before the first vibe one is no part of it',
);

assert.deepStrictEqual(
  vibeChanges([
    build('landing page', { vibe: 'Calm' }),
    build('make it warmer', { vibe: 'Calm' }),
    build('weather app', { vibe: 'Bright' }),
    build('bigger icons', { vibe: 'Bright' }),
  ]),
  { what: 'weather app', reading: 'Bright', changes: ['bigger icons'] },
  'a newer reading starts its own run, and the older run’s builds are not its changes',
);

assert.deepStrictEqual(
  vibeChanges([build('landing page', { vibe: 'Calm' }), build('make it warmer', { vibe: 'Calm', started: false })]),
  { what: 'landing page', reading: 'Calm', changes: [] },
  'a build that never started is not a change',
);
assert.strictEqual(
  vibeChanges([build('landing page', { vibe: 'Calm', started: false })]),
  null,
  'a vibe build that has not started has made nothing to keep',
);

const first = build('landing page', { vibe: 'Calm' });
const both: ChatMsg = {
  who: 'myra',
  text: '',
  t: 1,
  acts: [...(first.acts ?? []), ...(build('make it warmer', { vibe: 'Calm' }).acts ?? [])],
};
assert.deepStrictEqual(
  vibeChanges([both]),
  { what: 'landing page', reading: 'Calm', changes: ['make it warmer'] },
  'builds on one message are read in the order the message holds them',
);
console.log('vibeChanges: ok');
