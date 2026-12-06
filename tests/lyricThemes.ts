// What her reply gives for a song's lyrics, with no window: each song's themes under "lyricThemes" in her reading, read as
// every other part of her reply is, one entry to a song, cut at 400 characters, an entry that has no card or no words or is
// the wrong kind dropped alone, at most twelve, and nothing at all for a reading that gives none. The app then keeps only
// those for a song that was sent lyrics, cleaned of any line of them.
import assert from 'node:assert';
import { mapStrings, sentThemes, unquoter } from '../src/shared/lyricGuard.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import { MAX_THEME } from '../src/shared/vibe.ts';

const themes = (lyricThemes: unknown) => parseReply({ vibe: { mood: 'calm', lyricThemes } }).vibe?.lyricThemes;

assert.deepStrictEqual(
  themes([
    { card: 's1', themes: 'Drifting, underwater, a quiet plea.' },
    { card: 's2', themes: '  Leaving a town in the rain.  ' },
  ]),
  [
    { card: 's1', themes: 'Drifting, underwater, a quiet plea.' },
    { card: 's2', themes: 'Leaving a town in the rain.' },
  ],
  'one entry for each song, with the words trimmed',
);
assert.strictEqual(
  themes([{ card: 's1', themes: 'x'.repeat(900) }])?.[0]?.themes.length,
  MAX_THEME,
  'cut to 400 characters',
);
assert.strictEqual(MAX_THEME, 400, 'which is what a card keeps of one song');
assert.deepStrictEqual(
  themes([
    7,
    null,
    'text',
    { card: 's1' },
    { themes: 'no card' },
    { card: '', themes: 'empty card' },
    { card: 's2', themes: '   ' },
    { card: 's3', themes: 5 },
    { card: 's4', themes: 'the one that is whole', extra: 'left out' },
  ]),
  [{ card: 's4', themes: 'the one that is whole' }],
  'an entry that is not whole drops alone, and the rest of its entry with it',
);
assert.strictEqual(
  themes(Array.from({ length: 20 }, (_, i) => ({ card: `s${i}`, themes: 'words' })))?.length,
  12,
  'at most twelve',
);
for (const odd of ['calm', 4, {}, null, true])
  assert.strictEqual(themes(odd), undefined, `${JSON.stringify(odd)} is no list, so the reading has none`);
assert.strictEqual(themes([])?.length, 0, 'a list with none in it gives none');
assert(!('lyricThemes' in (parseReply({ vibe: { mood: 'calm' } }).vibe ?? {})), 'a reading without the key has none');
assert.strictEqual(
  parseReply({ vibe: { mood: 'calm', lyricThemes: 'x' } }).vibe?.mood,
  'calm',
  'and the rest of it is read',
);

// from her raw reply to what is kept, as the app reads it: a song that was sent lyrics keeps its themes, cleaned, and one that wasn't loses them
const songs = [
  { card: 's1', name: 'Paper Boats', lyrics: 'The harbour lights are folding into rain\nI carry every window' },
];
const raw = {
  say: 'Here is how it feels.',
  vibe: {
    mood: 'Quiet. The harbour lights are folding into rain, she sings.',
    lyricThemes: [
      { card: 's1', themes: 'A town in the rain. The harbour lights are folding into rain. Leaving.' },
      { card: 's9', themes: 'Never sent lyrics.' },
    ],
  },
};
const got = sentThemes(parseReply(mapStrings(raw, unquoter(songs))), songs).vibe;
assert.strictEqual(got?.mood, 'Quiet.', 'her reading has the quote taken out');
assert.deepStrictEqual(
  got?.lyricThemes,
  [{ card: 's1', themes: 'A town in the rain. Leaving.' }],
  'and the themes are for the song that was sent lyrics, without the quote',
);

console.log('lyricThemes: ok');
