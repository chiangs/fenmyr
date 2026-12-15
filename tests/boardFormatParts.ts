// Format 6 to 7 stores a font's sample as `sample`, and what a voice memo or a video was written out as as `transcript`,
// where both were `text`: three rows. A board of format 1 takes this step after the others, one of format 6 takes only
// this one, one of the current format is left as it is, and a template and a copy are read the same way. A big title, a
// shape and a text keep their `text`. No app runs here; tests/boardFormatPartsPage.ts and tests/boardFormatPartsWritten.ts
// open one, Myra's side is tests/boardFormatPartsMyra.ts, and where each type keeps its words is tests/boardFormatPartsTable.ts.
import assert from 'node:assert';
import { BOARD_FORMAT, upgradeBoard, upgradeCard } from '../src/shared/boardFormat.ts';
import { buildZip, readZip } from '../src/shared/fenmyrZip.ts';
import { parseBoard, readCards } from '../src/shared/model.ts';
import { storedBoard } from '../src/shared/stored.ts';
import { board, byId, card, manifestFor, rec, typeAt, typeNow, zipOf } from './support/zipKit.ts';

const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const open = (raw: unknown) => {
  const b = parseBoard(raw);
  assert.ok(b, 'a board file opens');
  return b;
};
const keys = (c: Record<string, unknown>, ...names: string[]) => names.map(k => k in c);

assert.ok(BOARD_FORMAT >= 7, 'the format this build writes is after the font and recording step');

// the six kinds of card this step is about, as a board of format 1 holds them: a note's title as name, its words and a
// font's sample and a recording's words and a big title's and a shape's all as text, its pill as tagText
const oldCards = () => [
  card('n', 'note', { name: 'Zqtitle', text: 'Zqnotewords', tagText: 'Zqpill' }),
  card('f', 'font', { font: 'Figtree', text: 'Zqsample' }),
  card('au', 'audio', { title: 'Zqmemo', text: 'Zqmemowords', dur: 3 }),
  card('vd', 'video', { title: 'Zqvideo', text: 'Zqvideowords', txShown: true }),
  card('bt', 'title', { text: 'Zqbig' }),
  card('sh', 'shape', { shape: 'rect', text: 'Zqshape' }),
  card('tx', 'text', { text: 'Zqloose' }),
];
const opened = open(board('b1', { cards: oldCards(), tray: [card('tf', 'font', { text: 'Zqtraysample' })] }));
assert.strictEqual(opened.v, BOARD_FORMAT, 'a format 1 board opens as the current format');
const of = (id: string) => byId(opened, id);
assert.deepStrictEqual(
  [
    [of('n').title, of('n').body, of('n').label],
    [of('f').font, of('f').sample],
    [of('au').title, of('au').transcript],
    [of('vd').title, of('vd').transcript, of('vd').txShown],
    [of('bt').text, of('sh').text, of('tx').text],
  ],
  [
    ['Zqtitle', 'Zqnotewords', 'Zqpill'],
    ['Figtree', 'Zqsample'],
    ['Zqmemo', 'Zqmemowords'],
    ['Zqvideo', 'Zqvideowords', true],
    ['Zqbig', 'Zqshape', 'Zqloose'],
  ],
  'a format 1 board with a note, a font, a memo, a video, a big title, a shape and a text ends with every part under its new name',
);
assert.deepStrictEqual(
  [
    keys(of('n'), 'name', 'text', 'tagText'),
    keys(of('f'), 'text'),
    keys(of('au'), 'text'),
    keys(of('vd'), 'text'),
    keys(of('bt'), 'body', 'sample', 'transcript'),
    keys(of('sh'), 'body', 'sample', 'transcript'),
    keys(of('tx'), 'body', 'sample', 'transcript'),
  ],
  [
    [false, false, false],
    [false],
    [false],
    [false],
    [false, false, false],
    [false, false, false],
    [false, false, false],
  ],
  'the note, font, memo and video hold none of the old keys, and the big title, shape and text hold none of the new ones',
);
const inTray = rec(Array.isArray(opened.tray) ? opened.tray[0] : {});
assert.deepStrictEqual(
  [inTray.sample, keys(inTray, 'text')],
  ['Zqtraysample', [false]],
  'a font in Unsorted has its sample as sample',
);

// a board of format 6 takes only this step: what the steps before it move is left as it is
const fromSix = open(
  board('b6', {
    v: 6,
    cards: [
      card('f', 'font', { font: 'Figtree', text: 'Zqsample' }),
      card('au', 'audio', { title: 'Zqmemo', text: 'Zqwords' }),
      card('vd', 'video', { title: 'Zqvideo', text: 'Zqvideowords' }),
      card('n', 'note', { name: 'Zqstray', title: 'Zqkept', text: 'Zqstraytext', body: 'Zqbody' }),
      card('bt', 'title', { text: 'Zqbig' }),
    ],
  }),
);
const six = (id: string) => byId(fromSix, id);
assert.deepStrictEqual(
  [fromSix.v, six('f').sample, six('au').transcript, six('vd').transcript, keys(six('f'), 'text')],
  [BOARD_FORMAT, 'Zqsample', 'Zqwords', 'Zqvideowords', [false]],
  'a format 6 board has its font’s sample and its recordings’ words moved and opens as the current format',
);
assert.deepStrictEqual(
  [six('n').name, six('n').title, six('n').text, six('n').body, six('bt').text],
  ['Zqstray', 'Zqkept', 'Zqstraytext', 'Zqbody', 'Zqbig'],
  'the steps before it do not run again: a note keeps its stray name and text, and a big title its text',
);

// the current format, and a newer one, are left as they are
const now = board('b7', { v: BOARD_FORMAT, cards: [card('f', 'font', { text: 'stray', sample: 'Zqnow' })] });
assert.deepStrictEqual(
  json(parseBoard(now)),
  now,
  'a board of the current format is not touched, a stray text and all',
);
const later = board('b8', { v: BOARD_FORMAT + 1, cards: [card('f', 'font', { text: 'later' })] });
assert.deepStrictEqual(json(parseBoard(later)), later, 'a board of a later format is not upgraded, and keeps its v');
assert.deepStrictEqual(json(storedBoard(open(later))), later, 'and saves back in that format');

// reading it twice is reading it once, whatever format it came in
const old = board('b1', { cards: oldCards(), tray: [card('tf', 'font', { text: 'Zqtraysample' })] });
assert.deepStrictEqual(
  upgradeBoard(upgradeBoard(old)),
  upgradeBoard(old),
  'upgrading a board twice is upgrading it once',
);
const six2 = board('b6', { v: 6, cards: [card('f', 'font', { text: 'a' }), card('vd', 'video', { text: 'b' })] });
assert.deepStrictEqual(upgradeBoard(upgradeBoard(six2)), upgradeBoard(six2), 'and so is a format 6 board');
const once = readCards(oldCards(), 1);
assert.deepStrictEqual(readCards(once, BOARD_FORMAT), once, 'and so is a template or a copy read again');
assert.deepStrictEqual(
  [upgradeCard({ type: 'font', text: 'a' }, 6), upgradeCard(upgradeCard({ type: 'font', text: 'a' }, 6), 6)],
  [
    { type: 'font', sample: 'a' },
    { type: 'font', sample: 'a' },
  ],
  'a card taken through the step again, as the format it was, has nothing left to move',
);

// the rows are only for their own kinds of card: the same machinery moves a card of another kind only when a row says so
const OTHERS = [
  'note',
  'todo',
  'title',
  'image',
  'link',
  'swatch',
  'coll',
  'doc',
  'canvas',
  'shape',
  'stamp',
  'spotify',
  'ink',
  'frame',
  'section',
  'box',
  'text',
  'icon',
  'vnote',
  'path',
];
const asType = (type: string, more: Record<string, unknown>) =>
  card(`c-${type}`, type, {
    ...(type === 'swatch' ? { hex: '#fff' } : {}),
    ...(type === 'coll' ? { kids: [] } : {}),
    ...more,
  });
const held = open(
  board('b6', { v: 6, cards: OTHERS.map(type => asType(type, { text: `Zq ${type}`, sample: 'a', transcript: 'b' })) }),
);
assert.deepStrictEqual(
  OTHERS.map(type => rec(byId(held, `c-${type}`)).type),
  OTHERS.map(typeNow),
  'each other kind of card opens as itself, so the step is tried on every one',
);
assert.deepStrictEqual(
  OTHERS.map(type => [
    byId(held, `c-${type}`).text,
    byId(held, `c-${type}`).sample,
    byId(held, `c-${type}`).transcript,
  ]),
  OTHERS.map(type => [`Zq ${type}`, 'a', 'b']),
  'a format 6 board moves no other kind of card’s text, and touches the sample and transcript of none',
);

// the font’s row has no `wins`, so a stray sample on a font that also holds text is kept, as nothing has ever written one
const both = open(board('b6', { v: 6, cards: [card('f', 'font', { text: 'Zqdrawn', sample: 'Zqstray' })] }));
assert.deepStrictEqual(
  [byId(both, 'f').sample, keys(byId(both, 'f'), 'text')],
  ['Zqstray', [false]],
  'a font that holds both keeps the sample it has and drops the text, as the row does not say the old one wins',
);

// a card of a type this build does not know is kept whole, its text and all
const hologram = open(board('b2', { cards: [card('h', 'hologram', { text: 'Zqunseen' })] }));
assert.deepStrictEqual(
  [byId(hologram, 'h').type, rec(byId(hologram, 'h').original).text],
  ['unknown', 'Zqunseen'],
  'a card of a type it does not know holds its text as it was',
);

// it saves back as the current format, with the words under their new names, and what it saved reads back and saves the same
const saved = json(storedBoard(opened));
assert.strictEqual(saved.v, BOARD_FORMAT, 'it saves back as the current format');
assert.deepStrictEqual(
  [byId(saved, 'f').sample, byId(saved, 'au').transcript, byId(saved, 'vd').transcript, byId(saved, 'bt').text],
  ['Zqsample', 'Zqmemowords', 'Zqvideowords', 'Zqbig'],
  'with a font’s sample, a memo’s and a video’s words under their new names, and a big title’s text',
);
assert.deepStrictEqual(json(storedBoard(open(saved))), saved, 'what it saved reads back and saves the same');

// a template and a copy hold cards outside a board, and say their format the same way
const heldCards = (format: number) => [
  card('f', 'font', { font: 'Figtree', text: 'Zqsample' }),
  card('au', typeAt(format, 'audio'), { title: 'Zqmemo', text: 'Zqmemowords' }),
  card('vd', 'video', { title: 'Zqvideo', text: 'Zqvideowords' }),
  card('bt', typeAt(format, 'title'), { text: 'Zqbig' }),
  card('sh', 'shape', { text: 'Zqshape' }),
];
const ends = (format: number) =>
  readCards(heldCards(format), format)
    .map(c => rec(c))
    .map(c => [c.sample, c.transcript, c.text]);
assert.deepStrictEqual(
  ends(6),
  [
    ['Zqsample', undefined, undefined],
    [undefined, 'Zqmemowords', undefined],
    [undefined, 'Zqvideowords', undefined],
    [undefined, undefined, 'Zqbig'],
    [undefined, undefined, 'Zqshape'],
  ],
  'a format 6 template or copy has its font’s sample and its recordings’ words moved, and a big title’s and a shape’s kept',
);
assert.deepStrictEqual(ends(1), ends(6), 'and a format 1 one ends the same, taking the steps before too');
assert.deepStrictEqual(
  ends(BOARD_FORMAT),
  [
    [undefined, undefined, 'Zqsample'],
    [undefined, undefined, 'Zqmemowords'],
    [undefined, undefined, 'Zqvideowords'],
    [undefined, undefined, 'Zqbig'],
    [undefined, undefined, 'Zqshape'],
  ],
  'one of the current format is left as it is',
);

// a zip from before this step opens, its boards upgraded, and one saved by this build holds the words as they are
const r = readZip(
  zipOf(manifestFor(['b1', 'b6', 'b7']), {
    b1: board('b1', { cards: [card('f', 'font', { text: 'Zqzip' }), card('bt', 'title', { text: 'Zqzipbig' })] }),
    b6: board('b6', { v: 6, cards: [card('vd', 'video', { text: 'Zqzipvideo' })] }),
    b7: now,
  }),
);
assert.ok(r.ok, 'a zip of boards is accepted');
const [zipOne, zipSix, zipNow] = r.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [zipOne?.v, byId(zipOne ?? {}, 'f').sample, keys(byId(zipOne ?? {}, 'f'), 'text'), byId(zipOne ?? {}, 'bt').text],
  [BOARD_FORMAT, 'Zqzip', [false], 'Zqzipbig'],
  'a format 1 board in a zip has its font’s sample moved, and a big title’s kept',
);
assert.deepStrictEqual(
  [zipSix?.v, byId(zipSix ?? {}, 'vd').transcript, keys(byId(zipSix ?? {}, 'vd'), 'text')],
  [BOARD_FORMAT, 'Zqzipvideo', [false]],
  'and a format 6 one has its video’s words moved',
);
assert.deepStrictEqual(
  [byId(zipNow ?? {}, 'f').sample, byId(zipNow ?? {}, 'f').text],
  ['Zqnow', 'stray'],
  'and one of the current format is not touched',
);
const back = readZip(buildZip(manifestFor(['b1']), [json(storedBoard(opened))]));
assert.ok(back.ok, 'a zip made from the opened board is accepted');
const [inZip] = back.value.boards.map(b => rec(b));
assert.deepStrictEqual(
  [byId(inZip ?? {}, 'f').sample, byId(inZip ?? {}, 'au').transcript, byId(inZip ?? {}, 'vd').transcript],
  ['Zqsample', 'Zqmemowords', 'Zqvideowords'],
  'a board exported keeps a font’s sample and a recording’s words under their new names, and comes back with them',
);

console.log('BOARD FORMAT PARTS OK');
