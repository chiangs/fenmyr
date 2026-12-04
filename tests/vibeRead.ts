// Which cards a /vibe reads: mood cards (a photo, a colour, a font, a song, a sketch) and the notes and docs beside them or
// selected, with a sketch as one piece however many strokes it has. Nothing, one piece or a reading, for each row of the
// issue's table. A card type says whether it carries a mood, so a new one has to be put in a list here. How many mood pieces
// a board holds, which Myra's nudge counts, and whether a chat holds a reading's offer. No app runs here.
import assert from 'node:assert';
import { allCardTypes, typesWith } from '../src/shared/cardTypes.ts';
import type { ChatMsg } from '../src/shared/chat.ts';
import type { Card } from '../src/shared/model.ts';
import { hasVibeOffer, moodCount, type VibeRead, vibeRead } from '../src/shared/vibe.ts';

const note = (id: string, x: number, y: number): Card => ({ id, type: 'note', x, y, w: 220, h: 140 });
const doc = (id: string, x: number, y: number, role?: 'rules' | 'design'): Card => ({
  id,
  type: 'doc',
  x,
  y,
  w: 240,
  h: 52,
  ...(role && { role }),
});
const colour = (id: string, x: number, y: number): Card => ({
  id,
  type: 'colour',
  x,
  y,
  w: 120,
  h: 150,
  hex: '#f0b04a',
});
const photo = (id: string, x: number, y: number): Card => ({ id, type: 'image', x, y, w: 260, h: 220 });
const song = (id: string, x: number, y: number): Card => ({ id, type: 'spotify', x, y, w: 300, h: 80 });
const stroke = (id: string, x: number): Card => ({
  id,
  type: 'drawing',
  x,
  y: 0,
  w: 30,
  h: 30,
  pts: [[0, 0]],
  ow: 30,
  oh: 30,
});
const checklist = (id: string, x: number, y: number): Card => ({ id, type: 'checklist', x, y, w: 240, h: 180 });
const kanban = (id: string, x: number, y: number): Card => ({ id, type: 'collection', x, y, w: 288, h: 200, kids: [] });
const section = (id: string, x: number, y: number, w: number, h: number): Card => ({ id, type: 'section', x, y, w, h });

const none = new Set<string>();
const picked = (...ids: string[]) => new Set(ids);
const read = (...cards: string[]): VibeRead => ({ kind: 'read', cards });
const thin = (card: string): VibeRead => ({ kind: 'thin', card });
const EMPTY: VibeRead = { kind: 'empty' };

const MOOD = ['image', 'colour', 'font', 'spotify', 'drawing'];
const NOT_MOOD = [
  'note',
  'checklist',
  'bigTitle',
  'link',
  'collection',
  'doc',
  'canvas',
  'shape',
  'stamp',
  'voiceMemo',
  'video',
  'screen',
  'section',
  'box',
  'text',
  'icon',
  'vaultNote',
  'penShape',
  'unknown',
];
assert.deepStrictEqual(
  [...MOOD, ...NOT_MOOD].sort(),
  allCardTypes().sort(),
  'every card type is in one of the two lists here, so a new type has to say whether it carries a mood',
);
assert.deepStrictEqual(typesWith('mood').sort(), [...MOOD].sort(), 'the table marks the mood types');

// nothing to feel
assert.deepStrictEqual(vibeRead([], none), EMPTY, 'an empty board');
assert.deepStrictEqual(
  vibeRead([note('a', 0, 0), note('b', 300, 0), doc('d', 600, 0), checklist('c', 0, 300)], none),
  EMPTY,
  'notes, docs and a checklist say nothing on their own without a selection',
);
assert.deepStrictEqual(
  vibeRead([kanban('k', 0, 0), note('n', 10, 10)], picked('k')),
  EMPTY,
  'a selected kanban has no mood',
);

// one piece
assert.deepStrictEqual(vibeRead([colour('c', 0, 0), checklist('l', 0, 900)], none), thin('c'), 'one colour card');
assert.deepStrictEqual(
  vibeRead([colour('c', 0, 0)], picked('missing')),
  thin('c'),
  'a selection that is not on the board',
);
const scribble = ['s1', 's2', 's3', 's4', 's5'].map((id, i) => stroke(id, i * 20));
assert.deepStrictEqual(
  vibeRead([note('far', 3000, 3000), ...scribble], none),
  thin('s1'),
  'a sketch of 5 strokes is one piece',
);
assert.deepStrictEqual(
  vibeRead([...scribble], picked('s3', 's4')),
  thin('s3'),
  'two strokes of a sketch, selected, are one piece',
);
assert.deepStrictEqual(
  vibeRead([...scribble, { ...stroke('hid', 10), hidden: true }], none),
  thin('s1'),
  'a hidden stroke is in no sketch and is not read',
);
assert.deepStrictEqual(
  vibeRead([...scribble, photo('p', 400, 0)], none),
  read('s1', 's2', 's3', 's4', 's5', 'p'),
  'a sketch and a photo are two pieces: every stroke is read',
);

// the Moodboard template's layout: its checklist is not prose, and the how-to note is far from every colour
const moodboard: Card[] = [
  note('feeling', 0, 60),
  note('love', 250, 60),
  note('colours', 500, 60),
  colour('c1', 0, 260),
  colour('c2', 130, 260),
  colour('c3', 260, 260),
  checklist('next', 500, 240),
  { ...note('howto', 780, 60), w: 280, h: 230 },
];
assert.deepStrictEqual(
  vibeRead(moodboard, none),
  read('feeling', 'love', 'colours', 'c1', 'c2', 'c3'),
  'the colours and the notes near them, not the checklist or the how-to',
);

// a mixed board: what is beside the photo, not the kanban of notes far away
const mixed: Card[] = [
  note('plan', 2000, 0),
  kanban('board', 2000, 200),
  note('idea', 2300, 0),
  photo('p', 0, 0),
  note('beside', 280, 20),
  note('below', 20, 360),
];
assert.deepStrictEqual(
  vibeRead(mixed, none),
  read('p', 'beside', 'below'),
  'the photo and the notes within 160 units of it',
);
assert.deepStrictEqual(
  vibeRead([photo('p', 0, 0), note('edge', 420, 0), note('over', 421, 0)], none),
  read('p', 'edge'),
  'near is 160 units from the photo’s edge, on each axis',
);
assert.deepStrictEqual(
  vibeRead([photo('p', 0, 0), note('across', 800, 0)], none),
  thin('p'),
  'near on one axis is not near',
);

// a section is its own grouping, however far apart its cards sit
const sectioned: Card[] = [
  section('s', 0, 0, 1600, 400),
  photo('p', 0, 100),
  note('far', 1200, 100),
  note('out', 1200, 600),
];
assert.deepStrictEqual(
  vibeRead(sectioned, none),
  read('p', 'far'),
  'a note in the same section as a photo, far apart, is read',
);

// a prototype's Rules and Design are how to build, not how it feels
assert.deepStrictEqual(
  vibeRead(
    [photo('p', 0, 0), doc('rules', 280, 0, 'rules'), doc('design', 280, 100, 'design'), doc('words', 280, 200)],
    none,
  ),
  read('p', 'words'),
  'a guide doc beside a photo is not read, an ordinary doc is',
);

// a selection reads what was chosen, and only that
assert.deepStrictEqual(vibeRead(moodboard, picked('feeling', 'love')), read('feeling', 'love'), 'two selected notes');
assert.deepStrictEqual(vibeRead(moodboard, picked('love')), thin('love'), 'one selected note');
assert.deepStrictEqual(
  vibeRead([...moodboard, photo('p', 0, 500), song('song', 300, 500)], picked('c2', 'song')),
  read('c2', 'song'),
  'a selection among mood cards elsewhere reads only the selected',
);
assert.deepStrictEqual(
  vibeRead(mixed, picked('plan', 'idea')),
  read('plan', 'idea'),
  'selected notes far from any mood card are read, since the person chose them',
);
assert.deepStrictEqual(
  vibeRead([...moodboard], picked('howto', 'c1', 'next')),
  read('c1', 'howto'),
  'a selected checklist is not prose',
);
assert.deepStrictEqual(
  vibeRead([photo('p', 0, 0), doc('rules', 0, 300, 'rules')], picked('rules')),
  EMPTY,
  'a selected guide doc is not prose either',
);

// the order of the board, whatever the order of the kinds
assert.deepStrictEqual(
  vibeRead([song('song', 600, 0), note('n', 300, 0), photo('p', 0, 0), colour('c', 900, 0)], none),
  read('song', 'n', 'p', 'c'),
  'each card in the place it has on the board',
);

// how many mood pieces a board holds
assert.strictEqual(moodCount([]), 0, 'an empty board');
assert.strictEqual(
  moodCount([note('n', 0, 0), doc('d', 300, 0), checklist('c', 0, 300), kanban('k', 0, 600)]),
  0,
  'notes, docs, checklists and kanbans carry no mood',
);
assert.strictEqual(moodCount([colour('a', 0, 0), colour('b', 130, 0)]), 2, 'two colours');
assert.strictEqual(
  moodCount([...scribble, photo('p1', 400, 0), photo('p2', 700, 0)]),
  3,
  'a sketch of 5 strokes and 2 images are 3 pieces',
);
assert.strictEqual(moodCount(scribble), 1, 'a sketch of 5 strokes is one piece');
assert.strictEqual(
  moodCount([colour('a', 0, 0), { ...colour('b', 130, 0), hidden: true }, { ...stroke('h', 10), hidden: true }]),
  1,
  'cards hidden in Layers are left out',
);
assert.strictEqual(
  moodCount([colour('a', 0, 0), song('s', 300, 0), photo('p', 600, 0), note('n', 900, 0)]),
  3,
  'a colour, a song and a photo, and the note beside them is not one',
);
assert.strictEqual(
  moodCount(moodboard),
  3,
  'the Moodboard template’s three colours are three pieces, though a /vibe also reads the notes near them',
);
assert.strictEqual(
  moodCount([stroke('near', 0), photo('p', 400, 0), { ...stroke('far', 5000), y: 5000 }]),
  3,
  'a stroke far from the first is a sketch of its own',
);

// whether a chat holds a reading's offer
const said = (acts?: ChatMsg['acts']): ChatMsg => ({ who: 'myra', text: 'Here', t: 0, ...(acts && { acts }) });
const offer = (vibe?: string): NonNullable<ChatMsg['acts']>[number] => ({
  kind: 'offer',
  board: 'b',
  offer: { name: 'P', stack: 'react', from: [], build: 'landing page', ...(vibe && { vibe }) },
});
assert.strictEqual(hasVibeOffer([]), false, 'an empty chat');
assert.strictEqual(hasVibeOffer([said(), said([{ kind: 'next', text: 'Go on' }])]), false, 'lines and other buttons');
assert.strictEqual(hasVibeOffer([said([offer()])]), false, 'an offer of a prototype that is not from a vibe');
assert.strictEqual(hasVibeOffer([said(), said([offer('Mood: calm')])]), true, 'an offer that carries a reading');

console.log('vibeRead: ok');
