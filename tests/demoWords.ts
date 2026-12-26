// What the demo project's boards say about themselves stays true, with no app. A note or a Doc that explains is tagged #ignore, so
// a build and a /vibe leave it out, and one that is the board's own example or brief is not. No board calls a walk a tour: the
// tour is the app's. The screen brief holds no wire between two notes, so Prototype this reads it as screens, and the booking
// flow's lanes read as a process. The explaining boards say to type /tour once and /learn once. Prototype this reads a board with
// withHeld and looksLikeProcess (src/web/repo/start.ts has them in readsAsProcess, which also needs the open board, so the
// cards and wires it is given are worked out here). The strokes of a sketch's named parts are the ones its board's module
// means them to be, which the app's own sketchesOf() says by the section round each stroke's middle.
import assert from 'node:assert';
import { nameOf } from '../src/shared/cardTypes.ts';
import { isIgnored } from '../src/shared/ignoreTag.ts';
import type { Card } from '../src/shared/model.ts';
import { looksLikeProcess, sitsIn } from '../src/shared/processSeed.ts';
import { withHeld } from '../src/shared/sectionHolds.ts';
import { type Box, sketchesOf } from '../src/shared/sketches.ts';
import { vibeRead } from '../src/shared/vibe.ts';
import { checks } from './support/checks.ts';
import { type DemoBoard, demoBoards } from './support/demoBoards.ts';

const c = checks();
// the notes among some cards, typed as notes
const notesOf = (cards: Card[]) => cards.flatMap(x => (x.type === 'note' ? [x] : []));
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

await c.check(
  'every text card sits on a screen, since one anywhere else is drawn in dark ink a dark board hides',
  () => {
    for (const b of boards)
      for (const x of b.cards) {
        if (x.type !== 'text') continue;
        const on = b.cards.find(y => y.id === x.onFrame);
        assert.ok(
          on?.type === 'screen',
          `${b.id}: “${x.text ?? ''}” (${x.id}) is a text card on no screen; make it a Big title`,
        );
      }
  },
);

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

await c.check('no step of the booking flow wears the colour of another person’s lane', () => {
  const flow = board('booking-flow'),
    lanes = flow.cards.filter(x => x.type === 'section'),
    steps = notesOf(flow.cards).filter(x => lanes.some(l => sitsIn(l, x)));
  assert.ok(steps.length >= 15, 'its lanes hold the steps');
  // a step may be white, which is no one's colour, or in its lane's own
  for (const step of steps) {
    const lane = lanes.find(l => sitsIn(l, step));
    assert.ok(
      step.color === 'white' || step.color === lane?.color,
      `“${step.title}” is ${step.color}, and sits in ${nameOf(lane ?? step)}, which is ${lane?.color}`,
    );
  }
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

await c.check(
  'Grow an idea says how many of the notes waiting in Unsorted belong in On the bog, and that many do',
  () => {
    const grow = board('grow-an-idea'),
      tip = notesOf(grow.cards).find(x => x.title === 'Try it' && String(x.body).includes('On the bog'));
    const said = /\b(one|two|three|four|five) of the notes waiting there belong in On the bog/i.exec(String(tip?.body));
    assert.ok(said?.[1], 'its Cluster Try it says how many of the waiting notes belong in On the bog');
    const COUNT = ['one', 'two', 'three', 'four', 'five'];
    // what puts a waiting note on the bog itself, rather than in Timing, Finding us or Groups
    const onTheBog = notesOf(grow.tray).filter(x => /boardwalk|duckboards|wellies/i.test(String(x.body)));
    assert.strictEqual(
      COUNT.indexOf(said[1].toLowerCase()) + 1,
      onTheBog.length,
      `${onTheBog.length} are about the bog`,
    );
  },
);

await c.check('the boards of explaining say to type /tour once and /learn on the prototype board once', () => {
  const said = [board('how-process'), board('how-screens')].map(b => b.words).join('\n');
  const times = (words: string) => said.split(words).length - 1;
  assert.strictEqual(times('type /tour'), 1, 'type /tour');
  assert.strictEqual(times('type /learn on the prototype board'), 1, 'type /learn on the prototype board');
});

// The strokes each sketch of a board holds, by the ids the board module gives them (the sketch is its section's name, or ''
// for strokes that sit loose). A stroke goes to the smallest section round its middle, so a part's strokes are only its
// own when no two parts meet and the phone's edges are in none of them.
const SKETCHES: Record<string, Record<string, string[]>> = {
  'booking-screen': {
    'Walk or Full day': ['list-tab-1', 'list-tab-2'],
    'Date rows': [1, 2, 3, 4].flatMap(i => [`list-row-${i}`, `list-row-${i}-date`, `list-row-${i}-places`]),
    'Weather line': ['list-weather-1', 'list-weather-2'],
    'Pick a date · list': [...['top', 'right', 'bottom', 'left'].map(s => `list-phone-${s}`), 'list-button'],
    'Pick a date · calendar': [
      ...['top', 'right', 'bottom', 'left'].map(s => `cal-phone-${s}`),
      'cal-head',
      ...[1, 2, 3, 4, 5, 6].map(i => `cal-row-${i}`),
      ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => `cal-column-${i}`),
    ],
    '': ['rough-boots', 'rough-tub', 'rough-raincoat'],
  },
};

const apart = (a: Box, z: Box) => a.x + a.w <= z.x || z.x + z.w <= a.x || a.y + a.h <= z.y || z.y + z.h <= a.y;
const holds = (outer: Box, inner: Box) =>
  outer.x <= inner.x &&
  outer.y <= inner.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;

await c.check('each sketch part of a board holds its own strokes, and no two parts overlap', () => {
  for (const b of boards) {
    const sketches = sketchesOf(b.cards),
      want = SKETCHES[b.id];
    if (!want) {
      assert.ok(
        sketches.every(s => !s.in),
        `${b.file}: a section holds strokes, so its sketches are listed in SKETCHES`,
      );
      continue;
    }
    assert.deepStrictEqual(
      Object.fromEntries(sketches.map(s => [s.in?.name ?? '', s.strokes.slice().sort()])),
      Object.fromEntries(Object.entries(want).map(([name, ids]) => [name, ids.slice().sort()])),
      `${b.file}: the strokes of each sketch`,
    );
    const named = sketches.flatMap(s => b.cards.filter(x => x.id === s.in?.id));
    for (const [i, a] of named.entries())
      for (const z of named.slice(i + 1))
        assert.ok(
          apart(a, z) || holds(a, z) || holds(z, a),
          `${b.file}: “${nameOf(a)}” and “${nameOf(z)}” overlap without one holding the other`,
        );
  }
});

c.done();
