// Board 6 of the demo project, Booking screen: the brief for a screen prototype, a walker booking a walk on a phone. Four
// screens wired in order, two more for when the answer is no, the notes the build reads beside them, two sketches of the
// first screen as alternatives with named parts, one rough sketch left unnamed, the references with their labels, and the
// Rules and Design Docs. There is no section round the brief and no wire between two notes, so Prototype this reads it as
// screens. The read-me, the Canvas card to How screen prototypes work and the questions sit either side of it.
import type { Card, StoredBoard } from '../../../src/shared/model.ts';
import { board, column, type Lay, row, sectionAround, stored } from '../lay.ts';
import { aside, boxStroke, doc, note, nth, picture, scribble, stroke } from './kit.ts';
import { hexOf } from './palette.ts';
import { screen } from './screens.ts';

const PITCH = 473;

const SCREENS = (l: Lay) => {
  const pick = screen(l, 'Pick a date', 0, 0, [
      { piece: 'Nav bar', title: 'Pick a date', back: false },
      { piece: 'Tabs', tabs: ['Walk · £20', 'Full day · £65'], active: 0 },
      {
        piece: 'List row',
        rows: [
          { title: 'Thursday 10 July', sub: '5 places left' },
          { title: 'Friday 11 July', sub: '2 places left' },
          { title: 'Saturday 12 July', sub: 'Full' },
          { title: 'Sunday 13 July', sub: '8 places left' },
        ],
      },
      { piece: 'Text', text: 'If the bog is too wet, we move your walk and tell you the evening before.', size: 13 },
      { piece: 'Button', text: 'Next' },
    ]),
    group = screen(l, 'Your group', PITCH, 0, [
      { piece: 'Nav bar', title: 'Your group' },
      { piece: 'Input', label: 'How many are coming?', text: '4' },
      { piece: 'Text', text: 'More than 8? We’ll add a second guide and confirm within a working day.', size: 13 },
      { piece: 'Input', label: 'Your name', text: 'Aino' },
      { piece: 'Input', label: 'Phone', text: '07700 900123' },
      { piece: 'Textarea', label: 'Dietary needs, for the full day', text: 'One vegetarian', h: 80 },
      { piece: 'Button', text: 'Next' },
    ]),
    pay = screen(l, 'Pay the deposit', PITCH * 2, 0, [
      { piece: 'Nav bar', title: 'Pay the deposit' },
      { piece: 'Heading', text: '£40 deposit', sub: '£10 a walker, for 4. The rest on the day.', size: 24 },
      { piece: 'Input', label: 'Card number', text: '1234 5678 9012 3456' },
      { piece: 'Text', text: 'Free to cancel until 48 hours before your walk.', size: 14, weight: 700 },
      { piece: 'Button', text: 'Pay £40' },
    ]),
    booked = screen(l, 'Booked', PITCH * 3, 0, [
      { piece: 'Nav bar', title: 'Booked', back: false },
      { piece: 'Heading', text: 'See you on the bog', sub: 'Thursday 10 July, 10 am, 4 walkers', size: 24 },
      {
        piece: 'List row',
        rows: [
          { title: 'Meet at the car park', sub: 'By the sign at the end of the bog road', icon: 'car' },
          { title: 'Your deposit', sub: '£40, paid', icon: 'credit-card' },
        ],
      },
      { piece: 'Button', text: 'Add to calendar', style: 'secondary' },
    ]);
  const lower = 980,
    full = screen(l, 'Date full', 0, lower, [
      { piece: 'Nav bar', title: 'Pick a date' },
      { piece: 'Text', text: 'Saturday 12 July is full. These dates near it have room:' },
      {
        piece: 'List row',
        rows: [
          { title: 'Friday 11 July', sub: '2 places left' },
          { title: 'Sunday 13 July', sub: '8 places left' },
          { title: 'Monday 14 July', sub: '6 places left' },
        ],
      },
      { piece: 'Button', text: 'See more dates', style: 'secondary' },
    ]),
    dinner = screen(l, 'Dinner taken that evening', PITCH, lower, [
      { piece: 'Nav bar', title: 'Full day' },
      { piece: 'Text', text: 'The cabin dinner on Friday 11 July is taken.' },
      {
        piece: 'List row',
        rows: [
          { title: 'The walk only, Friday 11 July', sub: '£20 a walker' },
          { title: 'Full day, Saturday 12 July', sub: '£65 a walker, with dinner' },
        ],
      },
      { piece: 'Button', text: 'Next' },
    ]);
  return { pick, group, pay, booked, full, dinner };
};

const RULES = `## Words to use

- Walk, walker, ripe week. Never tour, customer or slot.

## Before any question

- Show the spaces left and the price before asking for any details.

## Cancelling

- State the cancellation terms before payment, in the Booking flow’s words: free to cancel until 48 hours before the walk, and no refund inside 48 hours.

## Booking

- No account needed to book.

## Everyone

- Every control can be reached by keyboard.
- Text meets AA contrast.`;

const DESIGN = `## Type

A humanist sans, such as Source Sans 3, with headings heavier than the body.

## Spacing and corners

Spacing on an 8 px scale. Corners of 12 px.

## Colour

One job each: Ripe berry for the main action only, Bog moss for spaces left, Lingon red for full. Peat for words on Dusk.

## Words

Short and warm, as the guide would say them.

## Pictures

Drawn, in the palette’s colours.`;

// a sketch: a dashed outline named for what it is, round its strokes
const sketch = (l: Lay, name: string, strokes: Card[], pad = 20) => {
  const s = sectionAround(l, name, strokes, pad);
  if (s.type === 'section') s.look = 'sketch';
  return s;
};

// the list sketch of Pick a date, with its three named parts, started a little in from its corner
function listSketch(l: Lay, x: number, y: number) {
  const phone = boxStroke(l, x, y, 240, 400);
  const tabs = [boxStroke(l, x + 24, y + 30, 90, 34, 4), boxStroke(l, x + 126, y + 30, 90, 34, 4)];
  const rows = [0, 1, 2, 3].flatMap(i => {
    const top = y + 96 + i * 56;
    return [
      boxStroke(l, x + 24, top, 192, 44, 4),
      scribble(l, x + 36, top + 22, 100),
      scribble(l, x + 168, top + 22, 34),
    ];
  });
  const weather = [scribble(l, x + 28, y + 336, 180), scribble(l, x + 28, y + 356, 120)];
  const button = boxStroke(l, x + 60, y + 376, 120, 14, 4);
  sketch(l, 'Walk or Full day', tabs, 12);
  sketch(l, 'Date rows', rows, 12);
  sketch(l, 'Weather line', weather, 12);
  return sketch(l, 'Pick a date · list', [phone, ...tabs, ...rows, ...weather, button], 28);
}

// the calendar sketch: a month of small boxes, which needs more taps and hides the spaces left
function calendarSketch(l: Lay, x: number, y: number) {
  const phone = boxStroke(l, x, y, 240, 400);
  const lines = [
    ...[0, 1, 2, 3, 4, 5].map(i =>
      stroke(
        l,
        [
          [x + 20, y + 80 + i * 44],
          [x + 220, y + 81 + i * 44],
        ],
        4,
      ),
    ),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(i =>
      stroke(
        l,
        [
          [x + 20 + i * 28.5, y + 80],
          [x + 21 + i * 28.5, y + 300],
        ],
        4,
      ),
    ),
  ];
  const head = scribble(l, x + 60, y + 40, 120);
  return sketch(l, 'Pick a date · calendar', [phone, head, ...lines], 28);
}

// what to bring, drawn roughly and named nothing: boots, a tub and a raincoat
function roughSketch(l: Lay, x: number, y: number) {
  return [
    stroke(l, [
      [x, y],
      [x, y + 60],
      [x + 40, y + 62],
      [x + 42, y + 48],
      [x + 18, y + 40],
      [x + 18, y],
    ]),
    stroke(l, [
      [x + 70, y + 20],
      [x + 78, y + 62],
      [x + 122, y + 62],
      [x + 130, y + 20],
      [x + 70, y + 20],
    ]),
    stroke(l, [
      [x + 170, y],
      [x + 156, y + 62],
      [x + 214, y + 62],
      [x + 200, y],
      [x + 185, y + 10],
      [x + 170, y],
    ]),
  ];
}

const QUESTIONS: [string, string][] = [
  ['Decide', 'What does a person need to know to choose? Show it before you ask for anything.'],
  ['The no', 'Design the no as carefully as the yes. A full date offers another, never a dead end.'],
  [
    'Promises',
    'The screen promises what the flow must keep. Here the cancelling words match the Booking flow’s Rules.',
  ],
  ['Guides', 'Rules say what must be true, Design says how it looks. Keep them apart so each can be followed.'],
  [
    'References',
    'A label says what a card is for. A picture labelled “reference: mood” is read differently from a screen to build.',
  ],
];

export function bookingScreen(): StoredBoard {
  const l = board('screen');
  l.card('bigTitle', { x: -440, y: -110, text: 'Booking screen' });
  const readMe = [
    aside(
      l,
      'The brief for a screen prototype: how a walker books a walk on a phone. Screens wired in order, the screens for when the answer is no, sketches, references with labels, and the Rules and Design Docs. The stack is your choice: say which when you ask Myra to build.',
      { w: 360, title: 'Read me' },
    ),
    aside(
      l,
      'Drag a box round everything between these notes and the questions, and press Prototype this. It asks to link a repo to this project first, and every board of a linked project then lives in that repo. Link a new repo for trying the demo, or copy the brief into a project of your own first. Then ask Myra to build Pick a date (Myra thinks).',
      { w: 360, title: 'Try it', color: 'butter' },
    ),
  ];
  column(readMe, -440, 0);
  const last = nth(readMe, -1);
  l.card('canvas', {
    x: -440,
    y: last.y + last.h + 40,
    w: 360,
    h: 240,
    r: 0,
    title: 'How screen prototypes work',
    board: 'how-screens',
  });

  const s = SCREENS(l);
  const frame = (list: Card[]) => nth(list, 0);
  const wire = (a: Card[], b: Card[], label?: string) =>
    l.wires.push({
      id: `screen-w${l.wires.length + 1}`,
      a: frame(a).id,
      b: frame(b).id,
      arrow: true,
      ...(label ? { label } : {}),
    });
  wire(s.pick, s.group);
  wire(s.group, s.pay);
  wire(s.pay, s.booked);
  wire(s.pick, s.full, 'date full');
  wire(s.pick, s.dinner, 'dinner taken');

  // the notes the build reads, each beside the screen it is about and joined to nothing
  const lower = frame(s.full).y,
    beside = PITCH * 2;
  const told = [
    note(l, { w: 300, body: 'A full date is never a dead end. Offer the nearest dates with spaces.', color: 'white' }),
    note(l, {
      w: 300,
      body: 'When that evening’s dinner is taken, offer the walk alone, or another evening with dinner.',
      color: 'white',
    }),
    note(l, {
      w: 300,
      body: 'Over 8 walkers need a second guide. Say so on Your group, and that we confirm within a working day.',
      color: 'white',
    }),
  ];
  column(told, beside, lower);

  const sketches = beside + 360;
  const list = listSketch(l, sketches + 28, lower + 58),
    calendar = calendarSketch(l, list.x + list.w + 140 + 28, lower + 58);
  note(l, {
    x: list.x,
    y: list.y + list.h + 32,
    w: list.w + 140 + calendar.w,
    body: 'The list wins: fewer taps, and the spaces left stay in view.',
    color: 'butter',
  });

  const bookedFrame = frame(s.booked);
  // beside Booked, clear of the screen and of the named sketches, so it stays a sketch of its own with no name
  const rough = roughSketch(l, bookedFrame.x + bookedFrame.w + 100, bookedFrame.y + 140);
  const tip = aside(
    l,
    'Select the rough sketch above and ask Myra what it is (Myra thinks). She guesses a name and offers Use these names.',
    { w: 300, title: 'Try it', color: 'butter' },
  );
  Object.assign(tip, { x: bookedFrame.x + bookedFrame.w + 60, y: Math.max(...rough.map(r => r.y + r.h)) + 32 });

  const refsY = lower + 900;
  const refs = [
    picture(l, 'logo', { w: 200, h: 200, r: 0, label: 'reference: logo' }),
    picture(l, 'mood', { w: 320, h: 208, r: 0, label: 'reference: mood' }),
    picture(l, 'full-day', { w: 280, h: 218, r: 0, label: 'reference: full day' }),
  ];
  row(refs, 0, refsY, 48);
  const swatchX = Math.max(...refs.map(r => r.x + r.w)) + 84;
  const swatches = (['Ripe berry', 'Bog moss', 'Lingon red', 'Peat', 'Dusk'] as const).map(name =>
    l.card('colour', { hex: hexOf(name), name, r: 0 }),
  );
  row(swatches, swatchX, refsY, 16);
  sectionAround(l, 'reference: colours', swatches, 24);
  const docs = [
    doc(l, { title: 'Rules', body: RULES, role: 'rules' }),
    doc(l, { title: 'Design', body: DESIGN, role: 'design' }),
  ];
  column(docs, swatchX + 5 * 136 + 84, refsY, 24);

  const right = Math.max(...l.cards.filter(c => c.x > -100).map(c => c.x + c.w)) + 120;
  column(
    QUESTIONS.map(([title, body]) => aside(l, body, { w: 300, title })),
    right,
    0,
  );
  return stored(l, 'booking-screen', 'Booking screen', 'sky');
}
