// What the demo project's boards say about themselves stays true, with no app. A note or a Doc that explains is tagged #ignore, so
// a build and a /vibe leave it out, and one that is the board's own example or brief is not. No board calls a walk a tour: the
// tour is the app's. The screen brief holds no wire between two notes, so Prototype this reads it as screens, and the booking
// flow's lanes read as a process. The explaining boards say to type /tour once and /learn once. Prototype this reads a board with
// withHeld and looksLikeProcess (src/web/repo/start.ts has them in readsAsProcess, which also needs the open board, so the
// cards and wires it is given are worked out here).
import assert from 'node:assert';
import { isIgnored } from '../src/shared/ignoreTag.ts';
import type { Card } from '../src/shared/model.ts';
import { looksLikeProcess } from '../src/shared/processSeed.ts';
import { withHeld } from '../src/shared/sectionHolds.ts';
import { vibeRead } from '../src/shared/vibe.ts';
import { checks } from './support/checks.ts';
import { type DemoBoard, demoBoards } from './support/demoBoards.ts';

const c = checks();
const boards = demoBoards();
const board = (id: string): DemoBoard => {
  const found = boards.find(b => b.id === id);
  if (!found) throw new Error(`the demo has no board ${id}`);
  return found;
};

// the cards a brief is about, with no note, Doc, title or Canvas card: what is drawn, sketched and laid out. A box dragged
// round them, from the first to the last, is the brief, and what lies beside it is the person's own words about it.
const BESIDE = ['note', 'doc', 'bigTitle', 'canvas'];
const boxOf = (b: DemoBoard) => {
  const made = b.cards.filter(x => !BESIDE.includes(x.type));
  return { left: Math.min(...made.map(x => x.x)), right: Math.max(...made.map(x => x.x + x.w)) };
};
const inBox = (b: DemoBoard, x: Card) => {
  const { left, right } = boxOf(b),
    middle = x.x + x.w / 2;
  return left <= middle && middle <= right;
};

// What each board shows, as against what it says about it: the cards that are its example or its brief. A note or a Doc that
// is not one of these explains, and is tagged #ignore.
const kidsOf = (b: DemoBoard) => new Set(b.cards.flatMap(x => (x.type === 'collection' ? x.kids : [])));
const SHOWN: Record<string, (b: DemoBoard) => (x: Card) => boolean> = {
  // Myra's note, and one coloured note for each board
  'start-here': () => x => x.type === 'note' && (x.myra === true || x.color !== 'white'),
  // what walkers said, in Unsorted, in a container or coloured, the plan's notes, the write-up that is its example
  'grow-an-idea': b => x => x.type === 'doc' || x.color !== 'white' || kidsOf(b).has(x.id) || b.tray.includes(x),
  // the key, its copy of the main path and the notes that break it, each in a person's colour
  colours: () => x => x.color !== 'white',
  // the brief, and what is beside it is not
  'booking-flow': b => x => inBox(b, x),
  'booking-screen': b => x => inBox(b, x),
  // every card explains
  'how-process': () => () => false,
  'how-screens': () => () => false,
  // what /vibe reads: the words beside the pictures
  'the-feeling': b => {
    const read = vibeRead(b.cards, new Set());
    return x => read.kind === 'read' && read.cards.includes(x.id);
  },
};

await c.check('every Doc and every note that explains is tagged #ignore', () => {
  assert.deepStrictEqual(Object.keys(SHOWN).sort(), boards.map(b => b.id).sort(), 'each board says what it shows');
  const untagged: string[] = [];
  for (const b of boards) {
    const shows = (SHOWN[b.id] ?? (() => () => false))(b);
    for (const x of [...b.cards, ...b.tray])
      if ((x.type === 'note' || x.type === 'doc') && !isIgnored(x) && !shows(x))
        untagged.push(`${b.file}: “${x.title ?? String(x.body).slice(0, 40)}” (${x.id})`);
  }
  assert.deepStrictEqual(untagged, [], `these explain, so they take the tag #ignore:\n  ${untagged.join('\n  ')}`);
});

await c.check('a note called Try it, Read me, How to read it, In the … or Look for it in is tagged #ignore', () => {
  // the titles the boards give the notes that explain, whatever the colour they are, so a coloured one is not taken for the example
  const TITLED = /^(?:Try it|Read me|How to read it|In the |Look for it in)/;
  for (const b of boards)
    for (const x of [...b.cards, ...b.tray])
      if (x.type === 'note' && TITLED.test(x.title ?? ''))
        assert.ok(isIgnored(x), `${b.file}: “${x.title}” explains, so it is tagged #ignore`);
});

await c.check('no board says tour for a walk', () => {
  // what the app calls its tour is fine, and so are the rules that say a walk is never one
  const APPS = /\/tour\b|\bown tour\b|\b(?:never|not)\s+[“"]?tour[”"]?/gi;
  for (const b of boards) {
    const left = b.words.replace(APPS, '');
    assert.doesNotMatch(left, /\btours?\b/i, `${b.file} says tour`);
  }
  for (const id of ['booking-flow', 'booking-screen'])
    assert.match(board(id).words, /never\s+[“"]?tour/i, `${id}’s Rules say a walk is never a tour`);
});

// the cards Prototype this takes for a box dragged round these, and the wires between them
function taken(b: DemoBoard, picked: (x: Card) => boolean) {
  const ids = withHeld(
    b.cards,
    b.cards.filter(picked).map(x => x.id),
  );
  return { cards: b.cards.filter(x => ids.has(x.id)), wires: b.wires.filter(w => ids.has(w.a) && ids.has(w.b)) };
}

await c.check('the screen brief has no wire between two notes, so it reads as screens', () => {
  const screens = board('booking-screen'),
    notes = new Set([...screens.cards, ...screens.tray].filter(x => x.type === 'note').map(x => x.id));
  const joined = screens.wires.filter(w => notes.has(w.a) && notes.has(w.b));
  assert.deepStrictEqual(
    joined.map(w => w.id),
    [],
    'a wire of any kind between two notes can read the brief as a process',
  );
  assert.ok(screens.wires.length > 0, 'its screens are wired in order');
  assert.strictEqual(looksLikeProcess(taken(screens, x => inBox(screens, x))), false, 'the brief, in its box');
  assert.strictEqual(looksLikeProcess(taken(screens, () => true)), false, 'the whole board');
});

await c.check('the booking flow’s cards inside its lanes read as a process', () => {
  const flow = board('booking-flow'),
    lanes = flow.cards.filter(x => x.type === 'section');
  assert.ok(lanes.length >= 3, 'its people are lanes');
  assert.strictEqual(looksLikeProcess(taken(flow, x => x.type === 'section')), true, 'the lanes');
  assert.strictEqual(looksLikeProcess(taken(flow, x => inBox(flow, x))), true, 'the brief, in its box');
});

await c.check('a brief’s box leaves out the board of explaining beside it', () => {
  for (const [id, inner] of [
    ['booking-flow', 'how-process'],
    ['booking-screen', 'how-screens'],
  ] as const) {
    const brief = board(id),
      canvas = brief.cards.find(x => x.type === 'canvas' && x.board === inner);
    assert.ok(canvas, `${id} has a Canvas card to ${inner}`);
    assert.ok(!inBox(brief, canvas), `${id}: its Canvas card is inside the box, so Prototype this takes a copy of it`);
  }
});

await c.check('the boards of explaining say to type /tour once and /learn on the prototype board once', () => {
  const said = [board('how-process'), board('how-screens')].map(b => b.words).join('\n');
  const times = (words: string) => said.split(words).length - 1;
  assert.strictEqual(times('type /tour'), 1, 'type /tour');
  assert.strictEqual(times('type /learn on the prototype board'), 1, 'type /learn on the prototype board');
});

c.done();
