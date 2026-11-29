// The card-type table says where each kind of card keeps its own words: its part flagged `main` is the one, a note's body, a
// font's sample, a voice memo's and a video's transcript, and a big title's, a shape's and a text's text. What a card is
// called, its main words and where an edit writes them read the table, with no list of their own, so each type gives its
// words from its own part and from no other. The step that moves the words is tests/boardFormatParts.ts.
import assert from 'node:assert';
import fs from 'node:fs';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { type CardType, cardName, mainKeyOf, mainWords, setMainWords } from '../src/shared/cardTypes.ts';
import { type Card, readCards } from '../src/shared/model.ts';
import { card, rec } from './support/zipKit.ts';

// the card-type table: the part flagged `main` is the one each type keeps its own words in, and every type is in this list,
// so a type added later fails tsc until its row is here
const KEEPS: Record<CardType, ReturnType<typeof mainKeyOf>> = {
  note: 'body',
  checklist: undefined,
  bigTitle: 'text',
  image: undefined,
  link: undefined,
  colour: undefined,
  collection: undefined,
  doc: undefined,
  canvas: undefined,
  shape: 'text',
  stamp: undefined,
  voiceMemo: 'transcript',
  video: 'transcript',
  spotify: undefined,
  drawing: undefined,
  screen: undefined,
  section: undefined,
  box: undefined,
  text: 'text',
  icon: undefined,
  font: 'sample',
  vaultNote: undefined,
  penShape: undefined,
  unknown: undefined,
};
assert.deepStrictEqual(
  Object.entries(KEEPS).map(([type]) => [type, mainKeyOf(type)]),
  Object.entries(KEEPS),
  'the table says a note keeps its words as body, a font as sample, a voice memo and a video as transcript, and a big title, a shape and a text as text',
);
assert.deepStrictEqual(
  Object.entries(KEEPS)
    .filter(([, key]) => key === 'text')
    .map(([type]) => type),
  ['bigTitle', 'shape', 'text'],
  'so text is kept by a big title, a shape and a text, and by no other type',
);
assert.strictEqual(mainKeyOf('hologram'), undefined, 'a type it does not know keeps no words');

// every part holds a different word, so a reader that takes the wrong part shows it
const WORDS = { text: 'Zqtext', body: 'Zqbody', sample: 'Zqsample', transcript: 'Zqtranscript' };
const made = (type: string): Card => {
  const [c] = readCards([card('x', type, { hex: '#fff', kids: [], ...WORDS })], BOARD_FORMAT);
  assert.strictEqual(c?.type, type, `a ${type} card reads as one`);
  return c;
};
assert.deepStrictEqual(
  Object.keys(KEEPS)
    .filter(type => type !== 'unknown')
    .map(type => [type, mainWords(made(type))]),
  Object.entries(KEEPS)
    .filter(([type]) => type !== 'unknown')
    .map(([type, key]) => [type, key && WORDS[key]]),
  'a card’s main words are the part its type keeps them in, and nothing for a type that keeps none',
);
const named = (type: string, more: Record<string, unknown> = WORDS) => cardName({ type, ...more });
assert.deepStrictEqual(
  ['note', 'voiceMemo', 'video', 'font', 'bigTitle', 'shape', 'text'].map(type => [type, named(type)]),
  [
    ['note', 'Zqbody'],
    ['voiceMemo', 'Zqtranscript'],
    ['video', 'Zqtranscript'],
    ['font', 'Zqsample'],
    ['bigTitle', 'Zqtext'],
    ['shape', 'Zqtext'],
    ['text', 'Zqtext'],
  ],
  'a card with no title or name is called by the part its type keeps its words in',
);
assert.deepStrictEqual(
  ['checklist', 'link', 'doc', 'canvas', 'spotify', 'image', 'stamp', 'box', 'penShape'].map(type => named(type)),
  ['Checklist', 'Link', 'Doc', 'Canvas', 'Spotify', 'Picture', 'Stamp', 'Box', 'Pen shape'],
  'and a card whose type keeps none is called by its kind, whatever else it holds',
);
assert.deepStrictEqual(
  [
    named('voiceMemo', { title: 'Zqmemo', ...WORDS }),
    named('note', { title: 'Zqnote', ...WORDS }),
    named('font', { ...WORDS, sample: '  ' }),
  ],
  ['Zqmemo', 'Zqnote', 'Font'],
  'a title is called first, and words that are only spaces are not a name',
);
const written = made('font');
setMainWords(written, 'Zqnew');
const writtenNote = made('note');
setMainWords(writtenNote, 'Zqnew');
const writtenVideo = made('video');
setMainWords(writtenVideo, 'Zqnew');
const writtenBig = made('bigTitle');
setMainWords(writtenBig, 'Zqnew');
const writtenDoc = made('doc');
setMainWords(writtenDoc, 'Zqnew');
assert.deepStrictEqual(
  [written, writtenVideo, writtenBig, writtenNote, writtenDoc].map(c => [
    rec(c).sample,
    rec(c).transcript,
    rec(c).text,
    rec(c).body,
  ]),
  [
    ['Zqnew', 'Zqtranscript', 'Zqtext', 'Zqbody'],
    ['Zqsample', 'Zqnew', 'Zqtext', 'Zqbody'],
    ['Zqsample', 'Zqtranscript', 'Zqnew', 'Zqbody'],
    ['Zqsample', 'Zqtranscript', 'Zqtext', 'Zqbody'],
    ['Zqsample', 'Zqtranscript', 'Zqtext', 'Zqbody'],
  ],
  'writing a card’s words puts them in its own part and no other, and writes nothing to a note, whose body keeps its formatting, or a doc',
);

// the hand-written lists of which part holds a card's words are gone: the table is the one place that says so
const source = (path: string) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
assert.deepStrictEqual(
  [
    /hasWords/.test(source('src/web/myra/plan.ts')),
    /'note'/.test(
      source('src/shared/cardTypes.ts')
        .split('export function mainWords')[1]
        ?.split('export function setMainWords')[0] ?? "'note'",
    ),
    /\bc\.text\b/.test(source('src/web/richtext/render.ts')),
    /'body' : 'text'|\? 'body'/.test(source('src/shared/cardTypes.ts')),
  ],
  [false, false, false, false],
  'Myra’s hasWords, the note case in mainWords, the text read in plainWordsOf and the body-or-text pick in what a card is called are gone',
);

console.log('BOARD FORMAT PARTS TABLE OK');
