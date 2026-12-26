// Board 8 of the demo project, The feeling of the ripe week: a moodboard with no written brief, for a landing page nobody can
// describe yet. Drawn pictures, the colours pulled from them, a song, a line of our own words that reads like a lyric, words
// of feeling close beside the pictures and a rough sketch of the page. /vibe reads the cards that carry a feeling and the
// words near them, so the mood needs no section. The Spotify card keeps what its page gives and nothing a lookup finds.
import type { StoredBoard } from '../../../src/shared/model.ts';
import { board, column, type Lay, row, stored } from '../lay.ts';
import { aside, boxStroke, note, picture, scribble } from './kit.ts';
import { hexOf } from './palette.ts';

// a word of feeling, in the board's hand, beside a picture
const feel = (l: Lay, body: string, x: number, y: number, r: number) =>
  note(l, { x, y, w: 200, body, color: 'butter', r });

// the page drawn roughly: one big picture on top, a line of words and a button under it
function pageSketch(l: Lay, x: number, y: number) {
  boxStroke(l, x, y, 260, 360);
  boxStroke(l, x + 20, y + 20, 220, 150, 4);
  scribble(l, x + 40, y + 200, 180, 5);
  scribble(l, x + 40, y + 230, 140);
  scribble(l, x + 40, y + 252, 160);
  boxStroke(l, x + 70, y + 296, 120, 36, 4);
}

const QUESTIONS: [string, string][] = [
  [
    'Bring the thing, not the link',
    'A picture or a colour carries a feeling. A link to a page that has them doesn’t: /vibe doesn’t read a Link card, and a build never opens one.',
  ],
  [
    'Feeling first',
    'When you can’t say what it is yet, show what it feels like. Pictures, sound and colour carry what words can’t.',
  ],
  ['Near means together', 'Words close beside a picture are read as part of its mood. Words far away aren’t.'],
  [
    'Write it down after',
    'A feeling only one person holds can’t be built twice. Keep the look writes it down as a Design Doc and a Design tokens card that the next build, and the next person, follow.',
  ],
  [
    'From feeling to brief',
    'The Design Doc this writes can become the Booking screen’s, so the landing page and the booking screens look like one service.',
  ],
];

export function feeling(): StoredBoard {
  const l = board('feeling');
  l.card('bigTitle', { x: 0, y: 0, w: 524, text: 'The feeling of the ripe week' });
  aside(
    l,
    'The walks need a landing page, and nobody has written what it says. There is only how the ripe week feels. A moodboard is a brief too. Type /vibe landing page in Myra’s chat on this board, and she reads the mood and offers a new prototype (Myra thinks). Once it is built, Keep the look writes the feeling down as a Design Doc and a Design tokens card.',
    { x: 0, y: 80, w: 560, title: 'Read me' },
  );
  // clear of the read-me by more than the reach of /vibe, so it isn't read as part of the mood
  const top = 520;
  const dusk = picture(l, 'bog-dusk', { x: 0, y: top, w: 480, h: 316, r: -1 }),
    hand = picture(l, 'cloudberries-hand', { x: 560, y: top + 40, w: 320, h: 296, r: 1.5 }),
    lamp = picture(l, 'cabin-lamp', { x: 960, y: top, w: 320, h: 296, r: -1.5 });
  feel(l, 'quiet', dusk.x + 40, dusk.y + dusk.h + 20, -2);
  feel(l, 'golden at nine in the evening', dusk.x + 260, dusk.y + dusk.h + 20, 1.5);
  feel(l, 'a bit muddy, worth it', hand.x + 60, hand.y + hand.h + 20, -1);
  feel(l, 'warm after the bog', lamp.x + 60, lamp.y + lamp.h + 20, 2);

  const swatchY = dusk.y + dusk.h + 200;
  const swatches = (['Ripe berry', 'Bog moss', 'Dusk', 'Bog pool', 'Peat'] as const).map(name =>
    l.card('colour', { hex: hexOf(name), name, r: 0 }),
  );
  row(swatches, 0, swatchY, 16);

  // the song: its link and what its page gives when it is added (title, artist, album, release date and length), and no
  // cover address, which would be fetched from Spotify each time the board is drawn
  const song = l.card('spotify', {
    x: 760,
    y: swatchY,
    w: 320,
    h: 186,
    r: 0,
    url: 'https://open.spotify.com/track/0TQNxWHjajqnWAhvEt2xf6',
    kind: 'track',
    sid: '0TQNxWHjajqnWAhvEt2xf6',
    title: 'Luv (sic) pt2',
    by: 'Nujabes, Shing02',
    album: 'Luv(sic) Hexalogy',
    released: '2015-12-09',
    seconds: 275,
    description: 'Song on Spotify',
  });
  note(l, {
    x: song.x + song.w + 32,
    y: song.y + 10,
    w: 240,
    body: 'Long light over the pools,\nberries like lamps in the moss,\nwe walk home slow.',
    color: 'white',
    r: 1,
  });
  pageSketch(l, 1440, top);
  const asks = QUESTIONS.map(([title, body]) => aside(l, body, { w: 300, title }));
  column(asks, 1960, 0);
  return stored(l, 'the-feeling', 'The feeling of the ripe week', 'sky');
}
