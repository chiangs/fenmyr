// The starters an empty chat offers: up to four that fit the board, with its counts, prototype starters on a
// prototype board, process starters on a process board and sensible ones on an empty board, and the /vibe nudge first on
// a board with three mood pieces and nowhere else, in Node.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { moodCount } from '../src/shared/vibe.ts';
import { type StarterInput, starters } from '../src/web/myra/starters.ts';

let n = 0;
const at = { x: 0, y: 0, w: 100, h: 100 };
const note = (more: object = {}): Card => ({ id: `n${n++}`, type: 'note', ...at, ...more });
const many = (k: number, make: () => Card) => Array.from({ length: k }, make);
const of = (cards: Card[], more: Partial<StarterInput> = {}) =>
  starters({
    cards,
    unsorted: 0,
    selected: 0,
    moods: 0,
    prototype: false,
    process: false,
    mobbin: false,
    today: '2026-11-08',
    dueBy: '2026-11-15',
    ...more,
  });

assert.deepStrictEqual(
  of([]),
  ['Help me plan a project', 'Brainstorm ideas with me', 'Set up a kanban for this week'],
  'an empty board offers ways to start',
);
assert.deepStrictEqual(
  of([], { mobbin: true }),
  [
    'Help me plan a project',
    'Brainstorm ideas with me',
    'Set up a kanban for this week',
    'Find onboarding screens on Mobbin',
  ],
  'with Mobbin on, an empty board also offers Mobbin',
);
assert.deepStrictEqual(of([note()]), ['What should I add next?'], 'one card: what to add next');
assert.deepStrictEqual(
  of(many(6, note)),
  ['Group my 6 notes by theme', 'What am I missing?', 'Make a checklist from this board'],
  'six loose notes are counted',
);

const kids = many(4, note),
  collection: Card = { id: 'c', type: 'collection', ...at, kids: kids.map(k => k.id) };
assert.deepStrictEqual(
  of([...kids, collection, note(), note()]),
  ['What am I missing?', 'Make a checklist from this board'],
  'notes in a collection are not loose',
);

assert.deepStrictEqual(
  of(many(6, note), { selected: 3 }),
  ['Group these 3 cards by theme', 'What am I missing?', 'Make a checklist from this board'],
  'a selection of three is grouped, and the loose-notes starter steps aside',
);
assert.strictEqual(of(many(6, note), { selected: 1 })[0], 'What could I add to this?', 'one selected card');
assert.strictEqual(of(many(6, note), { selected: 2 })[0], 'Compare these 2 cards', 'two selected cards are compared');

assert.strictEqual(of([note()], { unsorted: 1 })[0], 'Find a place for the idea in Unsorted', 'one idea in Unsorted');
assert.strictEqual(
  of([note()], { unsorted: 3 })[0],
  'Find places for the 3 ideas in Unsorted',
  'three ideas in Unsorted',
);

const checklist = (done: boolean[], due?: string): Card => ({
  id: `t${n++}`,
  type: 'checklist',
  ...at,
  items: done.map((d, i) => ({ t: `item ${i}`, done: d })),
  ...(due ? { due } : {}),
});
assert.deepStrictEqual(
  of([checklist([false, false, true]), checklist([false, false, false, true])]),
  ['Which of my 5 open tasks comes first?', 'What should I add next?'],
  'unticked items across checklists are counted, ticked ones are not',
);
assert.strictEqual(
  of([note({ due: '2026-11-15T17:00' })])[0],
  'What’s due this week?',
  'due on the last day of the week',
);
assert.strictEqual(of([note({ due: '2025-01-01' })])[0], 'What’s due or overdue?', 'an overdue card is named as such');
assert.strictEqual(
  of([note({ due: '2026-11-07' }), note({ due: '2026-11-10' })])[0],
  'What’s due or overdue?',
  'overdue alongside due this week',
);
assert.strictEqual(of([note({ due: '2026-11-08' })])[0], 'What’s due this week?', 'due today is not overdue');
assert.deepStrictEqual(
  of([checklist([true, true], '2026-11-01')]),
  ['What should I add next?'],
  'a checklist with every item ticked is not due',
);
assert.strictEqual(
  of([checklist([true, false], '2026-11-01')])[0],
  'What’s due or overdue?',
  'a checklist with an unticked item still is',
);
assert.deepStrictEqual(of([note({ due: '2026-11-16' })]), ['What should I add next?'], 'due next week does not');
assert.deepStrictEqual(of([note({ due: 'soon' })]), ['What should I add next?'], 'a due that is not a date does not');

const lane = many(3, note),
  kanban: Card = { id: 'k', type: 'collection', ...at, kanban: true, kids: lane.map(k => k.id) };
assert.ok(of([...lane, kanban]).includes('What should move next on my kanban?'), 'a kanban board asks what moves next');
assert.ok(!of([...kids, collection]).some(l => /kanban/.test(l)), 'a plain collection is not a kanban');

const doc = (): Card => ({ id: `d${n++}`, type: 'doc', ...at });
assert.strictEqual(of([doc()])[0], 'Sum up my doc', 'one doc');
assert.strictEqual(of([doc(), doc()])[0], 'Sum up my 2 docs', 'two docs');

const link = (): Card => ({ id: `l${n++}`, type: 'link', ...at });
const pic = (): Card => ({ id: `p${n++}`, type: 'image', ...at });
const screen = (): Card => ({ id: `f${n++}`, type: 'screen', ...at });
assert.deepStrictEqual(
  of([...many(4, link), ...many(3, pic), screen()]),
  ['Group my 4 links by topic', 'Make a mood board from my images', 'Wireframe the next screen', 'What am I missing?'],
  'links, images and frames, and never more than four',
);
assert.ok(of([screen()], { mobbin: true }).includes('Find onboarding screens on Mobbin'), 'Mobbin with a frame');
assert.ok(
  !of(many(3, note), { mobbin: true }).includes('Find onboarding screens on Mobbin'),
  'no Mobbin for plain notes',
);

const proto = { prototype: true };
assert.deepStrictEqual(of([], proto), ['What should the first screen show?'], 'an empty prototype board');
assert.deepStrictEqual(
  of([note(), screen()], { ...proto, mobbin: true }),
  [
    'Sum up what’s on the board',
    'What should the first screen show?',
    'Build the first screen from my wireframes',
    'What am I missing?',
  ],
  'a prototype board with a wireframe',
);
assert.strictEqual(
  of([note()], { ...proto, selected: 1 })[0],
  'Sum up what this card says',
  'one card selected on a prototype',
);
assert.strictEqual(
  of([note(), note()], { ...proto, selected: 2 })[0],
  'Sum up what these cards say',
  'two cards selected on a prototype',
);
assert.deepStrictEqual(
  of([note()], { ...proto, mobbin: true }),
  [
    'Sum up what’s on the board',
    'What should the first screen show?',
    'What am I missing?',
    'Find onboarding screens on Mobbin',
  ],
  'prototype starters only, Mobbin last',
);

const NUDGE = 'Less driving, more vibing? Try /vibe';
const colour = (): Card => ({ id: `k${n++}`, type: 'colour', ...at, hex: '#f0b04a' });
const stroke = (): Card => ({ id: `s${n++}`, type: 'drawing', ...at, pts: [[0, 0]], ow: 30, oh: 30 });
// the counts as the empty chat works them out, from the cards
const moody = (cards: Card[], more: Partial<StarterInput> = {}) => of(cards, { moods: moodCount(cards), ...more });

assert.strictEqual(of([], { moods: 3 })[0], NUDGE, 'three mood pieces: the nudge comes first');
assert.deepStrictEqual(
  of(many(6, note), { moods: 3, selected: 3 }),
  [NUDGE, 'Group these 3 cards by theme', 'What am I missing?', 'Make a checklist from this board'],
  'ahead of the starters the selection brings, which keep their order',
);
assert.ok(!of([], { moods: 2 }).includes(NUDGE), 'two mood pieces: no nudge');
assert.ok(!of([], { moods: 3, prototype: true }).includes(NUDGE), 'a prototype board never gets it');

// A process board offers to map, read and build a process, and never a screen or Mobbin.
const process = { prototype: true, process: true, mobbin: true };
assert.deepStrictEqual(
  of([], process),
  ['Help me map a process', 'Which steps should I start with?'],
  'an empty process board',
);
assert.deepStrictEqual(
  of(many(4, note), process),
  ['Read my board as a process', 'What’s missing from this process?', 'Build the process from my board'],
  'a process board with steps on it',
);
assert.deepStrictEqual(
  of(many(4, note), { ...process, selected: 2 }),
  ['Read these cards as a process', 'What’s missing from this process?', 'Build the process from my board'],
  'two cards selected on a process board',
);
for (const cards of [[], many(4, note), [note({ type: 'screen' })]])
  assert.ok(
    !of(cards, process).some(line => /screen|Mobbin|wireframe/i.test(line)),
    'no screens, wireframes or Mobbin on a process board',
  );
assert.strictEqual(moody(many(3, colour))[0], NUDGE, 'three colour cards make three pieces');
assert.ok(!moody(many(2, colour)).includes(NUDGE), 'two colour cards do not');
assert.strictEqual(
  moody([...many(5, stroke), ...many(2, pic)])[0],
  NUDGE,
  'a sketch of five strokes and two images make three pieces',
);
assert.ok(!moody(many(6, stroke)).includes(NUDGE), 'six strokes in one sketch are one piece');
assert.ok(
  !moody([...many(3, colour), ...many(3, colour)].map(c => ({ ...c, hidden: true }))).includes(NUDGE),
  'hidden cards are not counted',
);
assert.ok(!moody(many(3, colour), proto).includes(NUDGE), 'a prototype with three colour cards is not offered it');

for (const k of [0, 1, 3, 9]) {
  const lines = of(many(k, note), { selected: k, unsorted: k, moods: k, mobbin: true });
  assert.ok(lines.length >= 1 && lines.length <= 4, `between one and four starters for ${k} of everything`);
  assert.strictEqual(new Set(lines).size, lines.length, `no starter twice for ${k} of everything`);
}

console.log('CHAT STARTERS OK');
