// What keeps a song's lyrics out of her reply, with no window. A sentence that holds a lyric line word for word is taken out,
// ignoring case, punctuation and spacing, and so is one that holds six words of the lyrics in a row, even across a line break;
// a line of fewer than four words matches nothing, so "oh yeah" can't wipe her reply, and her own sentences stay. Every string
// of the reply is cleaned, whichever part it is in (her line, her reading, the card each swatch came from, a card she adds,
// her offer), and each song's themes are kept only for a song that was sent lyrics. The lyrics here are invented. Each song's
// lyrics and all of them together are cut to a size before they go.
import assert from 'node:assert';
import {
  capLyrics,
  lyricIndex,
  MAX_ALL_LYRICS,
  MAX_SONG_LYRICS,
  mapStrings,
  sentThemes,
  unquoted,
  unquoter,
} from '../src/shared/lyricGuard.ts';
import { parseReply } from '../src/shared/myraReply.ts';
import type { SongLyrics } from '../src/shared/ops.ts';

const LYRICS = [
  'The harbour lights are folding into rain',
  'I carry every window on my back',
  'Oh yeah',
  'Hold me close',
  'We were paper boats on a copper tide',
  'Hold the lantern high',
  'Hey. You. Keep the kettle warm tonight',
].join('\n');
const songs: SongLyrics[] = [{ card: 's1', name: 'Paper Boats', lyrics: LYRICS }];
const index = lyricIndex(songs);
const clean = (text: string) => unquoted(text, index);

// a lyric line, word for word, takes its sentence and no other
assert.strictEqual(
  clean(
    'A slow, wistful reading. She sings that the harbour lights are folding into rain, which is the heart of it. The tempo stays low.',
  ),
  'A slow, wistful reading. The tempo stays low.',
  'the sentence that quotes a line is gone and the ones around it stay',
);
assert.strictEqual(
  clean('Calm. She sings “THE HARBOUR LIGHTS, ARE FOLDING   INTO RAIN” softly. Kept.'),
  'Calm. Kept.',
  'whatever the case, the punctuation and the spacing',
);
assert.strictEqual(
  clean('Calm. We were paper boats on a copper tide. Kept.'),
  'Calm. Kept.',
  'a line of seven words, quoted whole',
);
assert.strictEqual(clean('Calm. Hold the lantern high. Kept.'), 'Calm. Kept.', 'and a line of exactly four words');

// a quote's own “!” or “?” doesn't end the sentence she wrote it in when a lowercase word follows it
assert.strictEqual(
  clean('Calm. “Hold the lantern high!” she sings over and over, softly. Kept.'),
  'Calm. Kept.',
  'what follows the quote in its own sentence goes with it',
);
assert.strictEqual(
  clean('Calm. Hold the lantern high! Then it fades. Kept.'),
  'Calm. Then it fades. Kept.',
  'but a capital letter after a quote starts the next sentence',
);

// a quote that runs over more than one sentence takes each of them
assert.strictEqual(
  clean('She sings hey. You. Keep the kettle warm tonight. It is slow.'),
  'It is slow.',
  'a line with a full stop inside it is one quote',
);

// six words in a row, wherever the lyrics break their lines
assert.strictEqual(
  clean('Calm. Into rain, I carry every window, she says. Kept.'),
  'Calm. Kept.',
  'six words across the end of one line and the start of the next',
);
assert.strictEqual(
  clean('Calm. Rain I carry every window, she says. Kept.'),
  'Calm. Rain I carry every window, she says. Kept.',
  'but five are not enough',
);
assert.strictEqual(
  clean('Calm. Hold me close, we were paper, she says. Kept.'),
  'Calm. Kept.',
  'six that run over a line of three words and into the next',
);

// a line of fewer than four words matches nothing
for (const said of ['Oh yeah, she says it twice.', 'Hold me close, says the song, and means it.', 'I know, I know.'])
  assert.strictEqual(clean(said), said, `“${said}” stays`);

// her own sentences stay, whatever they are about
const hers =
  'The song is about leaving a harbour town in the rain. It pictures windows, boats and a lantern. The voice is tender.';
assert.strictEqual(clean(hers), hers, 'her own reading of the song is left as it was');
assert.strictEqual(clean(''), '', 'and so is nothing');

// no lyrics leave everything as it was
assert.strictEqual(
  unquoted('The harbour lights are folding into rain.', lyricIndex([])),
  'The harbour lights are folding into rain.',
  'with no lyrics sent there is nothing to take out',
);

// apostrophes are no part of a word, and words in any script count
const other = lyricIndex([
  { card: 'x', name: 'x', lyrics: 'Don’t you wander off tonight\nLa luz de mi ventana canción' },
]);
assert.strictEqual(
  unquoted('Calm. Then dont YOU wander off tonight! Kept.', other),
  'Calm. Kept.',
  'Don’t and dont are one word',
);
assert.strictEqual(
  unquoted('Calm. LA LUZ DE MI VENTANA CANCIÓN. Kept.', other),
  'Calm. Kept.',
  'a word with an accent is matched in capitals',
);

// every string of a reply is cleaned, whatever part of it holds the string, and the rest of it is as it was
const QUOTE = 'the harbour lights are folding into rain';
const dirty = (n: string) => `Calm ${n}. ${QUOTE}. Kept ${n}.`;
const kept = (n: string) => `Calm ${n}. Kept ${n}.`;
const clean2 = unquoter(songs);
const quoting = {
  say: dirty('say'),
  vibe: {
    mood: dirty('mood'),
    tensions: dirty('tensions'),
    palette: [
      { role: 'background', hex: '#112233', from: dirty('from') },
      { role: 'ink', hex: '#445566', from: 'a card' },
    ],
    type: dirty('type'),
    imagery: dirty('imagery'),
    voice: dirty('voice'),
    missed: dirty('missed'),
  },
  add: [{ type: 'note', x: 10, y: 20, body: dirty('note'), items: [dirty('item'), 'kept'], tags: ['a', QUOTE] }],
  offerPrototype: { name: 'Calm landing', build: dirty('build'), from: ['c1', 's1'] },
  next: ['Build it'],
  keepLook: true,
};
assert.deepStrictEqual(
  mapStrings(quoting, clean2),
  {
    say: kept('say'),
    vibe: {
      mood: kept('mood'),
      tensions: kept('tensions'),
      palette: [
        { role: 'background', hex: '#112233', from: kept('from') },
        { role: 'ink', hex: '#445566', from: 'a card' },
      ],
      type: kept('type'),
      imagery: kept('imagery'),
      voice: kept('voice'),
      missed: kept('missed'),
    },
    add: [{ type: 'note', x: 10, y: 20, body: kept('note'), items: [kept('item'), 'kept'], tags: ['a', ''] }],
    offerPrototype: { name: 'Calm landing', build: kept('build'), from: ['c1', 's1'] },
    next: ['Build it'],
    keepLook: true,
  },
  'her line, every part of her reading, a card she adds, her offer and the rest of the reply are cleaned, and what holds no quote, as numbers, flags and ids, is as it was',
);
assert(
  !JSON.stringify(mapStrings(quoting, clean2)).toLowerCase().includes(QUOTE),
  'no line of the lyrics is left in any of it',
);
assert.strictEqual(mapStrings(7, clean2), 7, 'a number is as it was');
assert.strictEqual(mapStrings(null, clean2), null, 'and so is nothing');
assert.deepStrictEqual(mapStrings([], clean2), [], 'and an empty list');
const untouched = { say: 'Calm.', next: ['x'] };
assert.deepStrictEqual(mapStrings(untouched, unquoter([])), untouched, 'with no lyrics sent nothing is taken out');

// each song's themes are kept only for a song that was sent lyrics, and the rest of the reply is as it was; one that was
// all quote is empty once cleaned, so the reading drops it as it does any entry with no themes
const reply = parseReply(
  mapStrings(
    {
      say: 'Here.',
      vibe: {
        mood: 'Calm',
        lyricThemes: [
          { card: 's1', themes: 'Drifting, underwater, a quiet plea.' },
          { card: 's1', themes: `${QUOTE}.` },
          { card: 'other', themes: 'Drifting, underwater, a quiet plea.' },
        ],
      },
    },
    clean2,
  ),
);
assert.deepStrictEqual(
  sentThemes(reply, songs).vibe?.lyricThemes,
  [{ card: 's1', themes: 'Drifting, underwater, a quiet plea.' }],
  'a theme for a song that was sent none is gone, and so is one that was nothing but a quote',
);
assert.deepStrictEqual(sentThemes(reply, []).vibe?.lyricThemes, [], 'when no lyrics were sent, none are kept');
assert.strictEqual(sentThemes(reply, songs).vibe?.mood, 'Calm', 'and the rest of the reading is as it was');
assert.strictEqual(sentThemes(reply, songs).say, 'Here.', 'and the rest of the reply');
assert.strictEqual(sentThemes({ say: 'Hi' }, songs).vibe, undefined, 'a reply with no reading has none');
const plain = { build: { request: 'make it' } };
assert.strictEqual(sentThemes(plain, songs), plain, 'and is the one she gave');

// the lyrics as they go: each song cut at a line break within its size, all of them within theirs, and none left out for
// being empty
const line = 'a line of the song that is forty characters long.';
const long = (n: number) => Array.from({ length: n }, () => line).join('\n');
const cut = capLyrics([{ card: 'a', name: ' Weird\n Fishes ', lyrics: long(200) }]);
assert.strictEqual(cut[0]?.name, 'Weird Fishes', 'a name is on one line');
assert(
  (cut[0]?.lyrics.length ?? 0) <= MAX_SONG_LYRICS && (cut[0]?.lyrics.length ?? 0) > MAX_SONG_LYRICS - line.length - 1,
  'a song is cut to its size',
);
assert(cut[0]?.lyrics.endsWith('long.'), 'at the end of a line');
const many = capLyrics(Array.from({ length: 8 }, (_, i) => ({ card: `c${i}`, name: `S${i}`, lyrics: long(200) })));
const sizes = many.map(s => s.lyrics.length);
assert(sizes.reduce((n, size) => n + size, 0) <= MAX_ALL_LYRICS, 'all of them together are cut to their size');
assert.deepStrictEqual(
  many.map(s => s.card),
  ['c0', 'c1', 'c2', 'c3', 'c4'],
  'in the order given, until the room is used',
);
assert(
  sizes.slice(0, 4).every(size => size === sizes[0]) && (sizes[4] ?? 0) < (sizes[0] ?? 0),
  'each takes its full size, and the last what is left',
);
assert.deepStrictEqual(
  capLyrics([
    { card: 'e', name: 'Empty', lyrics: '  \n ' },
    { card: '', name: 'No card', lyrics: 'words here' },
    { card: 'k', name: 'Kept', lyrics: '  some words here\n' },
  ]),
  [{ card: 'k', name: 'Kept', lyrics: 'some words here' }],
  'a song with no words or no card is left out, and the rest are trimmed',
);

console.log('lyricGuard: ok');
