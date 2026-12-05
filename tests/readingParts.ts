// A reading's text read back into its parts, with no window: the parts come in the order of the list that readingText also
// writes by, a line with no label carries on the part before it, a line before the first label is dropped, a label that
// comes twice adds to its part, and the Palette line's swatches come back with the card each came from.
import assert from 'node:assert';
import { READING_LINES, readingPalette, readingParts, readingText, type VibeReading } from '../src/shared/vibe.ts';

const none = readingParts('');
assert.deepStrictEqual(
  Object.keys(none),
  READING_LINES.map(([key]) => key),
  'every part is there, under the keys of the list both ways go by and in its order',
);
assert(
  Object.values(none).every(words => words === ''),
  'and empty when there is no line for it',
);
assert.deepStrictEqual(readingParts('nothing with a label'), none, 'text with no label has no parts');

assert.deepStrictEqual(
  readingParts('Mood: calm\nand a little cold\n\n  still\nType: serif\nmuch of this is mine'),
  { ...none, mood: 'calm\nand a little cold\nstill', type: 'serif\nmuch of this is mine' },
  'a line with no label joins the part before it, and a blank line is nothing',
);
assert.deepStrictEqual(
  readingParts('words first\nMood:calm\nMotion:   \nMotion: slow'),
  { ...none, mood: 'calm', motion: 'slow' },
  'a line before the first label is dropped, and the words after a label are trimmed',
);
assert.equal(readingParts('Type: a\nType: b').type, 'a\nb', 'a label that comes twice adds to its part');
assert.equal(readingParts("What I couldn't use: a song").missed, 'a song', 'a label with an apostrophe is read');
assert.equal(readingParts('Moodboard: grey').mood, '', 'a label is the whole word before the colon');

// what readingText writes for a reading with two parts comes back as those two
const two: VibeReading = {
  mood: 'calm',
  tensions: '',
  palette: [],
  type: 'serif',
  spacing: '',
  shape: '',
  imagery: '',
  motion: '',
  voice: '',
  sketches: '',
  missed: '',
};
assert.deepStrictEqual(
  readingParts(readingText('menu', ['a'], two)),
  { ...none, what: 'menu', read: 'a', mood: 'calm', type: 'serif' },
  'the cards she read and what to make come back too',
);

const swatches = 'background #f4efe6 (from fjord photo) · ink #2b2420 · accent #c8553d (from Rust card)';
assert.deepStrictEqual(
  readingPalette(swatches),
  [
    { role: 'background', hex: '#f4efe6', from: 'fjord photo' },
    { role: 'ink', hex: '#2b2420', from: '' },
    { role: 'accent', hex: '#c8553d', from: 'Rust card' },
  ],
  'a palette comes back with its sources',
);
assert.deepStrictEqual(readingPalette(''), [], 'an empty line has no swatches');
assert.deepStrictEqual(
  readingPalette('accent #C8553D (from Rust (old) card) · sparkle #123456 · ink #12345 · wat · muted #abcdef'),
  [
    { role: 'accent', hex: '#c8553d', from: 'Rust (old) card' },
    { role: 'muted', hex: '#abcdef', from: '' },
  ],
  'a source may hold brackets, a hex is lower case, and an unknown role or a short colour is left out',
);

console.log('READING PARTS OK');
