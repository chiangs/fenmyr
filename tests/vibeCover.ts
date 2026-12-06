// What a /vibe reads of a Spotify card's cover, in the real app. The colours measured from a cover go with the ask beside
// those of an image card's picture, in the board's order and named "<the card's name> cover", and the cover is no picture
// of the board, so none goes with the message. A song with no cover has no entry, and one whose cover can't be fetched has
// none either, and the reading goes ahead. A cover shares the cap of 20 with the pictures, in the cards' order. Her
// "What I couldn't use" says what each song gave: its artist, album and year, and its cover's colours only when they were
// measured, with songs that gave the same sharing a sentence.
import assert from 'node:assert';
import { PALETTE_CARDS } from '../src/shared/palette.ts';
import { launch } from './support/launch.ts';
import { twoColours } from './support/png.ts';
import { still } from './support/settled.ts';
import { templateChat } from './support/templateChat.ts';
import { board, card } from './support/zipKit.ts';

const ORANGE = [0xd9, 0x77, 0x4b],
  NAVY = [0x2b, 0x3a, 0x55],
  GREEN = [0x1f, 0x3d, 0x2b],
  CREAM = [0xe8, 0xd9, 0xb5];
// a cover of 28 columns of one colour and 12 of another, so 70% and 30% of what is counted
const COVER = twoColours(40, 30, 28, GREEN, CREAM);
// Spotify's own pictures and its player are on hosts that never answer here, so no live page of theirs can put an error
// on this one
const GONE = 'https://i.scdn.co/image/never-answers';

const song = (id: string, title: string, more: Record<string, unknown> = {}) =>
  card(id, 'spotify', { w: 300, h: 152, title, url: `https://open.spotify.com/track/${id}`, kind: 'track', ...more });

const one = board('one', {
  cards: [
    song('s1', 'Weird Fishes / Arpeggi', {
      image: COVER,
      by: 'Radiohead',
      album: 'In Rainbows',
      released: '2007-12-28',
      seconds: 318,
    }),
    card('i', 'image', { w: 120, h: 90, src: twoColours(40, 30, 28, ORANGE, NAVY), label: 'harbour' }),
    song('s2', 'Heron', { by: 'Slowdive' }),
    song('s3', 'Tide', { by: 'Slowdive', image: GONE }),
    song('s4', 'Night Drive'),
  ],
});
// a cover first and then as many pictures as the cap, so the last picture is the one the cap leaves out
const TINY = twoColours(8, 6, 4, ORANGE, NAVY);
const pictures = Array.from({ length: PALETTE_CARDS }, (_, n) =>
  card(`m${n}`, 'image', { w: 60, h: 45, src: TINY, label: `photo ${n}` }),
);
const many = board('many', { cards: [song('s', 'Heron', { image: COVER, by: 'Slowdive' }), ...pictures] });

const l = await launch({
  boards: [one, many],
  open: 'one',
  claude: true,
  flags: ['--host-resolver-rules=MAP i.scdn.co ~NOTFOUND, MAP open.spotify.com ~NOTFOUND'],
});
const { page } = l;
const { heard, openChat, goTo, typed } = templateChat(page);

type Sent = { vibe: { what: string; waiting: string; palettes?: unknown } | null; pictures: string[] };
const sent = (): Promise<Sent[]> => page.evaluate(() => Reflect.get(window, 'sent'));
const missedIn = (text?: string) => text?.split('\n').find(line => line.startsWith("What I couldn't use:"));

try {
  await page.evaluate(() => {
    Reflect.set(window, 'sent', []);
    window.Fenmyr.ask = async (_prompt, _board, _confirmed, opts) => {
      Reflect.get(window, 'sent').push({
        vibe: opts?.vibe ?? null,
        pictures: (opts?.cardPictures ?? []).map(p => p.id),
      });
      return JSON.stringify({
        say: 'Here’s how it feels to me.',
        vibe: { mood: 'Calm', palette: [{ role: 'background', hex: '#ffffff', from: 'the cover' }] },
      });
    };
  });
  await still(page);
  await openChat();

  // 1. a song's cover and an image card's picture, in the cards' order
  const said = await heard(await typed('/vibe landing page'), 'Mood: Calm');
  const [first] = await sent();
  assert.deepStrictEqual(
    first?.vibe,
    {
      what: 'landing page',
      waiting: '',
      palettes: [
        {
          card: 's1',
          name: 'Weird Fishes / Arpeggi cover',
          colours: [
            { hex: '#1f3d2b', share: 70 },
            { hex: '#e8d9b5', share: 30 },
          ],
        },
        {
          card: 'i',
          name: 'harbour',
          colours: [
            { hex: '#d9774b', share: 70 },
            { hex: '#2b3a55', share: 30 },
          ],
        },
      ],
    },
    'the cover is measured and named after its card, then the picture; a song with no cover or one that cannot be fetched has no entry',
  );
  assert.deepStrictEqual(first?.pictures, ['i'], 'only the image card’s picture goes with the message, not a cover');

  // 2. what each song gave: the cover's colours only for the one whose cover was measured
  const reading = said.findLast(m => m.text.includes('Mood: Calm'));
  assert.strictEqual(
    missedIn(reading?.text),
    "What I couldn't use: I can't hear songs, so Weird Fishes / Arpeggi gave me its title, artist, album, year and cover colours. Heron and Tide gave me their title and artist. Night Drive gave me only its title, description and link.",
    'she says what each song gave, and a cover that was not fetched is not said to have given its colours',
  );
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');

  // 3. a cover takes its place in the cap with the pictures, in the cards' order
  await goTo('many');
  await heard(await typed('/vibe poster'), 'Mood: Calm');
  const second = (await sent())[1]?.vibe?.palettes;
  const cards = Array.isArray(second) ? second.map(p => p?.card) : [];
  assert.deepStrictEqual(
    cards,
    ['s', ...pictures.slice(0, PALETTE_CARDS - 1).map(p => p.id)],
    `the cover is first and the last picture is left out, so there are ${PALETTE_CARDS}`,
  );
  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('vibeCover: ok');
} finally {
  await l.close();
}
