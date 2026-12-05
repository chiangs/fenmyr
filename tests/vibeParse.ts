// What the host makes of the /vibe it is sent over the bridge, with no window: nothing without the words to make something
// of, a reading waiting cut at 12000 characters and what at 200, whole measured palettes only, and the songs' lyrics (#699
// part 4) read as IPC data like the rest: a song with no card or no words is left out, each song and all of them are cut to
// the size the window cut them to, and a name is one line.
import assert from 'node:assert';
import { parseVibe } from '../src/host/vibeParse.ts';
import { MAX_ALL_LYRICS, MAX_SONG_LYRICS } from '../src/shared/lyricGuard.ts';

assert.equal(parseVibe(undefined), undefined, 'no vibe');
assert.equal(parseVibe('landing page'), undefined, 'a vibe that is not an object');
assert.equal(parseVibe({ what: '', waiting: 'Mood: x' }), undefined, 'an empty what is no vibe');
assert.equal(parseVibe({ what: 7, waiting: 'Mood: x' }), undefined, 'nor is one that is not a string');
assert.equal(parseVibe({ waiting: 'Mood: x' }), undefined, 'nor is none');
assert.deepStrictEqual(
  parseVibe({ what: 'menu' }),
  { what: 'menu', waiting: '' },
  'a missing reading waiting is empty',
);
assert.deepStrictEqual(
  parseVibe({ what: 'menu', waiting: 4 }),
  { what: 'menu', waiting: '' },
  'and so is one that is not a string',
);
assert.deepStrictEqual(
  parseVibe({ what: 'w'.repeat(300), waiting: 'r'.repeat(13_000) }),
  { what: 'w'.repeat(200), waiting: 'r'.repeat(12_000) },
  'what is cut at 200 characters and the reading waiting at 12000',
);

// lyrics: read as sent, with no key when there are none
const base = { what: 'menu', waiting: '' };
const song = { card: 't1', name: 'Paper Boats', lyrics: 'An invented first line\nAn invented second line' };
assert.deepStrictEqual(parseVibe({ ...base, lyrics: [song] }), { ...base, lyrics: [song] }, 'a song’s lyrics are read');
for (const none of [undefined, [], 'lyrics', 4, {}, null])
  assert(!('lyrics' in (parseVibe({ ...base, lyrics: none }) ?? {})), `${JSON.stringify(none)} gives no lyrics key`);
assert.deepStrictEqual(
  parseVibe({
    ...base,
    lyrics: [
      7,
      null,
      'text',
      { card: 't1' },
      { card: 't1', name: 'No words', lyrics: '   ' },
      { name: 'No card', lyrics: 'some words' },
      { card: 't2', name: 5, lyrics: 'kept words' },
      { card: 't3', name: ' Two\n Lines ', lyrics: 7 },
    ],
  })?.lyrics,
  [{ card: 't2', name: '', lyrics: 'kept words' }],
  'a song with no card or no words is left out, whatever else is wrong with it, and a name that is not a string is empty',
);
assert.strictEqual(
  parseVibe({ ...base, lyrics: [{ ...song, name: ' Two\n   Lines ' }] })?.lyrics?.[0]?.name,
  'Two Lines',
  'a name is on one line',
);

// cut to the size the window cuts them to
const line = 'a line of the song that is forty characters long.';
const long = Array.from({ length: 200 }, () => line).join('\n');
const one = parseVibe({ ...base, lyrics: [{ ...song, lyrics: long }] })?.lyrics?.[0]?.lyrics ?? '';
assert(one.length <= MAX_SONG_LYRICS && one.length > MAX_SONG_LYRICS - line.length - 1, 'a song is cut to its size');
assert(one.endsWith('long.'), 'at the end of a line');
const many = parseVibe({
  ...base,
  lyrics: Array.from({ length: 30 }, (_, i) => ({ card: `c${i}`, name: `S${i}`, lyrics: long })),
})?.lyrics;
assert(
  (many ?? []).reduce((n, s) => n + s.lyrics.length, 0) <= MAX_ALL_LYRICS,
  'all of them together are cut to theirs',
);
assert((many ?? []).length <= 12, 'for at most twelve songs');

console.log('vibeParse: ok');
