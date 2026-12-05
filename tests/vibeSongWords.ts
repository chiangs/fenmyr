// What a /vibe tells Myra to do with a Spotify card, with no window: its "by", "album" and "released" give its artist and
// era, so she may bring what she knows of them to the mood, energy and motion and says so when she does, having not heard
// it; its "genres" and "moodTags", once the person had it looked up, go to mood, energy and motion too, and its "about" to
// era and texture; a song's "lyricThemes" give her "imagery" and "voice" what the song pictures and speaks in; a colour she takes
// from a cover is one of that cover's measured hexes, and "from" names the cover. Each is said under its own key of her reading,
// on a prototype board and on any other, and with or without a reading waiting.
import assert from 'node:assert';
import { vibeSection } from '../src/host/vibePrompt.ts';

const MOOD =
  'A Spotify card\'s "by", "album" and "released" name its artist and era: use what you know of them for mood, energy and motion, and say so when you do, since you haven\'t heard it. Leave out what you don\'t know.';
const LOOKED_UP =
  'When the person had a song looked up, its "genres" and "moodTags" go to mood, energy and motion too, and its "about", a short background from Wikipedia, goes to era and texture.';
const IMAGERY =
  'A song\'s "lyricThemes", your own reading of its lyrics from when the person had it looked up, give "imagery" what the song pictures.';
const VOICE = 'A song\'s "lyricThemes" give it the point of view and feeling the song speaks in.';
const PALETTE =
  'A colour taken from a cover is one of that cover\'s measured hexes, and its "from" names the cover, like "Weird Fishes / Arpeggi cover".';

for (const [what, section] of [
  ['a prototype board', vibeSection({ what: 'landing page', waiting: '' }, true)],
  ['any other board', vibeSection({ what: 'landing page', waiting: '' }, false)],
  ['a reading waiting', vibeSection({ what: 'landing page', waiting: 'Mood: calm' }, true)],
] as const) {
  const mood = section.indexOf(MOOD),
    looked = section.indexOf(LOOKED_UP),
    tensions = section.indexOf('- "tensions"'),
    palette = section.indexOf(PALETTE),
    imagery = section.indexOf(IMAGERY),
    voice = section.indexOf(VOICE);
  assert(
    mood > section.indexOf('- "mood"') && mood < tensions,
    `${what}: said under "mood", what she may use of a song`,
  );
  assert(
    looked === mood + MOOD.length + 1,
    `${what}: said under "mood" straight after what she may use of a song, what a lookup adds to it`,
  );
  assert(
    palette > section.indexOf('- "palette"') && palette < section.indexOf('- "type"'),
    `${what}: said under "palette", where a colour from a cover comes from`,
  );
  assert(
    imagery > section.indexOf('- "type", "spacing"') && imagery < section.indexOf('- "voice"'),
    `${what}: said on the line for "imagery", what a song's lyric themes give it`,
  );
  assert(
    voice > section.indexOf('- "voice"') && voice < section.indexOf('- "sketches"'),
    `${what}: said under "voice", what a song's lyric themes give it`,
  );
}
console.log('vibeSongWords: ok');
