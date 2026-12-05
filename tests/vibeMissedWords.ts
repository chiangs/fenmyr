// What a /vibe reading couldn't use, in the app's own sentences with no window: a song it can't hear, the images past the
// most a message takes or too big to send, and the sketches past the most that go as pictures. Each is named the way the
// reading names a card, a few names and the rest counted, and nothing missed gives []. The app's sentences go in front of
// hers in the reading's text, her own sentence that repeats one of them is dropped, and the text reads back into the part.
import assert from 'node:assert';
import { MAX_CHAT_SKETCHES } from '../src/shared/askFiles.ts';
import { MAX_PICTURES } from '../src/shared/contextFit.ts';
import type { Card } from '../src/shared/model.ts';
import { readingParts, readingText, type VibeReading, vibeMissed, withMissed } from '../src/shared/vibe.ts';

const at = { x: 0, y: 0 };
const photo = (id: string, label?: string): Card => ({ id, type: 'image', ...at, w: 260, h: 220, src: 'x', label });
const song = (id: string, title?: string): Card => ({ id, type: 'spotify', ...at, w: 300, h: 80, title });
const colour = (id: string): Card => ({
  id,
  type: 'colour',
  ...at,
  w: 120,
  h: 150,
  hex: '#f0b04a',
  name: 'cloudberry',
});
// strokes far apart are sketches of their own
const stroke = (id: string, n: number): Card => ({
  id,
  type: 'drawing',
  x: n * 2000,
  y: 0,
  w: 30,
  h: 30,
  pts: [[0, 0]],
  ow: 30,
  oh: 30,
});
const NONE = { over: [], tooBig: [] };
const ids = (cards: readonly Card[]) => cards.map(c => c.id);

// nothing missed
const plain = [colour('c'), photo('p', 'Beach'), stroke('s1', 1), stroke('s2', 2), stroke('s3', 3)];
assert.deepStrictEqual(vibeMissed(plain, ids(plain), NONE), [], 'a board with nothing missed says nothing');
assert.deepStrictEqual(vibeMissed([], [], NONE), [], 'and neither does one with nothing on it');

// a song she can't hear
const songs = [
  song('a', 'Night Drive'),
  song('b', 'Slow Dive'),
  song('c', 'Heron'),
  song('d', 'Low'),
  song('e', 'Tide'),
];
assert.deepStrictEqual(
  vibeMissed(songs, ['a'], NONE),
  ["I can't hear songs, so Night Drive gave me only its title, description and link."],
  'one song gave her only what the card holds',
);
assert.deepStrictEqual(
  vibeMissed(songs, ['a', 'b'], NONE),
  ["I can't hear songs, so Night Drive and Slow Dive gave me only their title, description and link."],
  'two are named and she says their',
);
assert.deepStrictEqual(
  vibeMissed(songs, ids(songs), NONE),
  ["I can't hear songs, so Night Drive, Slow Dive, Heron and 2 more gave me only their title, description and link."],
  'with many a few are named and the rest counted',
);
assert.deepStrictEqual(
  vibeMissed(songs, ['b'], NONE),
  ["I can't hear songs, so Slow Dive gave me only its title, description and link."],
  'only the songs she read are named',
);
assert.match(
  vibeMissed([song('n')], ['n'], NONE)[0] ?? '',
  /so Spotify gave me/,
  'a song with no title is named by its kind',
);

// images past the most a message takes
const many = [photo('i1', 'Beach'), photo('i2', 'Harbour'), photo('i3'), photo('i4', 'Dusk'), photo('i5', 'Pier')];
assert.deepStrictEqual(
  vibeMissed(many, ids(many), { over: ['i1', 'i2'], tooBig: [] }),
  [`Only ${MAX_PICTURES} images come with a reading, so I couldn't see Beach and Harbour.`],
  'the images left out are named, with the most a message takes',
);
assert.deepStrictEqual(
  vibeMissed(many, ids(many), { over: ['i3'], tooBig: [] }),
  [`Only ${MAX_PICTURES} images come with a reading, so I couldn't see Image.`],
  'one with no label is named as the reading names it',
);
assert.deepStrictEqual(
  vibeMissed(many, ids(many), { over: ['i5', 'i1', 'i4', 'i3', 'i2'], tooBig: [] }),
  [`Only ${MAX_PICTURES} images come with a reading, so I couldn't see Beach, Harbour, Image and 2 more.`],
  'with many a few are named, in board order, and the rest counted',
);

// images too big to send
assert.deepStrictEqual(
  vibeMissed(many, ids(many), { over: [], tooBig: ['i2'] }),
  ["Harbour was too big to send as a picture, so I couldn't see it."],
  'one too big is named',
);
assert.deepStrictEqual(
  vibeMissed(many, ids(many), { over: [], tooBig: ['i4', 'i2'] }),
  ["Harbour and Dusk were too big to send as a picture, so I couldn't see them."],
  'two are named and she says were and them',
);

// sketches past the most that go as pictures
const sketches = Array.from({ length: MAX_CHAT_SKETCHES + 2 }, (_, n) => stroke(`k${n}`, n));
assert.deepStrictEqual(vibeMissed(sketches, ids(sketches.slice(0, 3)), NONE), [], 'as many as go says nothing');
assert.deepStrictEqual(
  vibeMissed(sketches, ids(sketches.slice(0, 4)), NONE),
  [`Only ${MAX_CHAT_SKETCHES} sketches come with a reading, so I couldn't see the other 1.`],
  'one more than go is counted',
);
assert.deepStrictEqual(
  vibeMissed(sketches, ids(sketches), NONE),
  [`Only ${MAX_CHAT_SKETCHES} sketches come with a reading, so I couldn't see the other 2.`],
  'and two more',
);
const twoStrokes = [stroke('a1', 1), { ...stroke('a2', 1), y: 40 }, stroke('b1', 2), stroke('c1', 3), stroke('d1', 4)];
assert.deepStrictEqual(
  vibeMissed(twoStrokes, ids(twoStrokes), NONE),
  [`Only ${MAX_CHAT_SKETCHES} sketches come with a reading, so I couldn't see the other 1.`],
  'a sketch of two strokes counts once',
);
assert.deepStrictEqual(
  vibeMissed(sketches, ids(sketches.slice(0, 3)), NONE),
  [],
  'a sketch she did not read is not counted, whatever else is on the board',
);

// ids that are not among the cards she read are left out, and the sentences come in a fixed order
const all = [...songs.slice(0, 1), ...many, ...sketches];
assert.deepStrictEqual(
  vibeMissed(all, ids(many.slice(0, 2)), { over: ['i1', 'i5', 'gone'], tooBig: ['i3'] }),
  [`Only ${MAX_PICTURES} images come with a reading, so I couldn't see Beach.`],
  'a card she did not read, or one not on the board, is not named',
);
assert.deepStrictEqual(
  vibeMissed(all, ids(all), { over: ['i1'], tooBig: ['i2'] }),
  [
    "I can't hear songs, so Night Drive gave me only its title, description and link.",
    `Only ${MAX_PICTURES} images come with a reading, so I couldn't see Beach.`,
    "Harbour was too big to send as a picture, so I couldn't see it.",
    `Only ${MAX_CHAT_SKETCHES} sketches come with a reading, so I couldn't see the other 2.`,
  ],
  'the song, the images past the most, the ones too big and the sketches, in that order',
);

// the sentences go in front of hers
const reading: VibeReading = {
  mood: 'calm',
  tensions: '',
  palette: [],
  type: '',
  spacing: '',
  shape: '',
  imagery: '',
  motion: '',
  voice: '',
  sketches: '',
  missed: 'The poem is in French.',
};
const app = ["I can't hear songs, so Night Drive gave me only its title, description and link.", 'Only 3 sketches.'];
assert.strictEqual(withMissed(reading, []), reading, 'with nothing the app knows, her reading is as it was');
assert.strictEqual(
  withMissed(reading, app).missed,
  `${app[0]} ${app[1]} The poem is in French.`,
  'the app’s sentences come first, then hers',
);
assert.strictEqual(
  withMissed({ ...reading, missed: '' }, app).missed,
  `${app[0]} ${app[1]}`,
  'with nothing of hers, they are all there is',
);
assert.strictEqual(
  withMissed({ ...reading, missed: `${app[0]} The poem is in French. ${app[1]}` }, app).missed,
  `${app[0]} ${app[1]} The poem is in French.`,
  'a sentence of hers that repeats one of theirs word for word is dropped, so a correction does not say it twice',
);
assert.strictEqual(
  withMissed({ ...reading, missed: app[0] ?? '' }, app).missed,
  `${app[0]} ${app[1]}`,
  'and hers is nothing when that was all of it',
);
assert.strictEqual(withMissed(reading, app).mood, 'calm', 'the rest of the reading is as it was');

// the text of a held reading puts the sentences on the line the build and the chat read
const text = readingText('menu', ['Night Drive'], withMissed(reading, app));
assert(text.includes(`What I couldn't use: ${app[0]} ${app[1]} The poem is in French.`), 'one line of the text');
assert.strictEqual(
  readingParts(text).missed,
  `${app[0]} ${app[1]} The poem is in French.`,
  'which reads back as that part',
);

console.log('vibeMissedWords: ok');
