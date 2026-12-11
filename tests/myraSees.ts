// Myra's note on a new prototype board says what she gets of each kind of card, and the card table says the same: the
// kinds that go to her as pictures are the ones the note names as pictures, and the kinds she gets only the words of are
// the ones it says she can't hear, watch, play or open. A kind that changes in the table (#661 gives her a voice memo's
// sound) fails here until the note changes with it. The notes also keep to her voice.
import assert from 'node:assert';
import { allCardTypes, labelOf, missedOf, partsOf, typesWith } from '../src/shared/cardTypes.ts';
import { PROCESS_NOTES, WELCOME_NOTES, WHAT_I_SEE, welcomeFor } from '../src/web/proto/welcomeWords.ts';

assert.ok(
  WELCOME_NOTES.some(n => n.text === WHAT_I_SEE),
  'a new prototype board has the note on what Myra sees',
);

const paragraphs = WHAT_I_SEE.split('\n\n'),
  pictures = paragraphs.find(p => p.includes('come to me as pictures')) ?? '',
  limits = paragraphs.find(p => p.includes('I can’t hear')) ?? '';
assert.ok(pictures && limits, 'the note has a sentence on pictures and one on what she can’t take in');

// what the note calls each kind that goes as a picture
const PICTURE_WORDS: Record<string, string> = { image: 'pictures,', screen: 'wireframe screens', drawing: 'sketches' };
assert.deepStrictEqual(
  typesWith('pictured').sort(),
  Object.keys(PICTURE_WORDS).sort(),
  'every kind that goes to Myra as a picture has a word in the note, and nothing else does',
);
for (const [type, word] of Object.entries(PICTURE_WORDS))
  assert.ok(pictures.includes(word), `the note says ${type} cards come as pictures, as “${word}”`);

// the verb that says she can't take in each thing she misses
const VERBS = { sound: /hear|play/, frames: /watch/, link: /open/ } as const;
const named = (type: string) => new RegExp(`\\b${labelOf(type).toLowerCase()}\\b`, 'i').test(limits);
const sentenceOf = (type: string) =>
  limits.split(/(?<=\.) /).find(s => new RegExp(`\\b${labelOf(type)}\\b`, 'i').test(s)) ?? '';
for (const type of typesWith('missed')) {
  assert.ok(named(type), `the note names ${labelOf(type)} among what she gets only the words of`);
  for (const what of missedOf(type))
    assert.match(sentenceOf(type), VERBS[what], `and says she can't take in its ${what}`);
}
for (const type of allCardTypes())
  if (named(type))
    assert.ok(missedOf(type).length, `the note says she misses part of ${labelOf(type)}, which the card table doesn't`);

// what the note says she gets from a Spotify card: its artist, album and year, which are parts of the card she is sent
assert.match(limits, /Spotify card’s artist, album and year/, 'the note says what a Spotify card gives her');
for (const key of ['by', 'album', 'released'])
  assert.ok(
    partsOf('spotify').some(p => p.key === key),
    `a Spotify card has the ${key} the note says she gets`,
  );

// her voice (DESIGN.md): no long dashes, and ✦ at most once on a note, on a process board's notes too
for (const n of [...WELCOME_NOTES, ...PROCESS_NOTES]) {
  assert.ok(!/[—–]/.test(n.title + n.text), `“${n.title}” has no long dash`);
  assert.ok((n.text.match(/✦/g) ?? []).length <= 1, `“${n.title}” uses ✦ at most once`);
}

// a process board's notes are its own, and its rules and design cards start as headings with nothing under them, so the
// builder reads them as nothing said until the person writes there; screens start with none of either
const starts = welcomeFor('process');
assert.strictEqual(starts.notes, PROCESS_NOTES, 'a process board has the process notes');
assert.ok(
  starts.notes.every(n => !WELCOME_NOTES.some(w => w.title === n.title)),
  'and none of the screens notes',
);
for (const [what, text] of [
  ['rules', starts.rules],
  ['design', starts.design],
] as const) {
  const lines = text.split('\n').filter(Boolean);
  assert.ok(lines.length >= 3 && lines.every(l => l.startsWith('## ')), `the ${what} skeleton is only headings`);
}
assert.deepStrictEqual(
  welcomeFor(undefined),
  { notes: WELCOME_NOTES, rules: '', design: '' },
  'screens start with their notes and empty cards',
);
console.log('myraSees: ok');
