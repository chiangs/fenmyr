// Board 6 of the demo project, Booking screen: the brief for a screen prototype, a walker booking a walk on a phone. Four
// screens wired in order, two more for when the answer is no, the notes the build reads beside them, two sketches of the
// first screen as alternatives with named parts, one rough sketch left unnamed, the references with their labels, and the
// Rules and Design Docs. There is no section round the brief and no wire between two notes, so Prototype this reads it as
// screens. The read-me, the Canvas card to How screen prototypes work and the questions sit either side of it.
import type { Card, StoredBoard } from '../../../src/shared/model.ts';
import { board, column, type Lay, row, sectionAround, stored } from '../lay.ts';
import { calendarSketch, cardsSketch, roughSketch } from './bookingSketches.ts';
import { aside, doc, note, nth, picture } from './kit.ts';
import { hexOf } from './palette.ts';
import { screen } from './screens.ts';

const PITCH = 473;

const SCREENS = (l: Lay) => {
  const pick = screen(l, 'Pick a date', 0, 0, [
      { piece: 'Nav bar', title: 'Pick a date', back: false },
      { piece: 'Tabs', tabs: ['Walk · £20', 'Full day · £65'], active: 0 },
      {
        piece: 'Date card',
        day: 'Thursday',
        date: '10 July',
        when: 'Walk at 10 am',
        facts: ['5 places left'],
        price: '£20',
        next: true,
      },
      { piece: 'Page dots', count: 4, at: 1 },
      { piece: 'Text', text: 'If the bog is too wet, we move your walk and tell you the evening before.', size: 13 },
      { piece: 'Button', text: 'Next' },
    ]),
    group = screen(l, 'Your group', PITCH, 0, [
      { piece: 'Nav bar', title: 'Your group' },
      { piece: 'Count', value: '4', label: 'walkers' },
      { piece: 'Text', text: 'More than 8? We’ll add a second guide and confirm within a working day.', size: 13 },
      {
        piece: 'Fields',
        fields: [
          { label: 'Your name', text: 'Aino' },
          { label: 'Phone', text: '07700 900123' },
          { label: 'Dietary needs, for the full day', text: 'One vegetarian' },
        ],
      },
      { piece: 'Button', text: 'Next' },
    ]),
    pay = screen(l, 'Pay the deposit', PITCH * 2, 0, [
      { piece: 'Nav bar', title: 'Pay the deposit' },
      {
        piece: 'Date card again',
        over: 'Thursday 10 July · 4 walkers',
        big: '£40',
        under: 'Deposit, £10 a walker. The rest on the day.',
      },
      { piece: 'Input', label: 'Card number', text: '1234 5678 9012 3456' },
      { piece: 'Text', text: 'Free to cancel until 48 hours before your walk.', size: 14, weight: 700 },
      { piece: 'Button', text: 'Pay £40' },
    ]),
    booked = screen(l, 'Booked', PITCH * 3, 0, [
      { piece: 'Nav bar', title: 'Booked', back: false },
      {
        piece: 'Date card again',
        over: 'Thursday 10 July',
        big: 'See you on the bog',
        under: '10 am, 4 walkers',
        tag: 'Booked',
      },
      {
        piece: 'Details',
        lines: [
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
        piece: 'Small dates',
        dates: [
          { day: 'Friday', date: '11 July', left: '2 left' },
          { day: 'Sunday', date: '13 July', left: '8 left' },
          { day: 'Monday', date: '14 July', left: '6 left' },
        ],
      },
      { piece: 'Button', text: 'See more dates', style: 'secondary' },
    ]),
    dinner = screen(l, 'Dinner taken that evening', PITCH, lower, [
      { piece: 'Nav bar', title: 'Full day' },
      { piece: 'Text', text: 'The cabin dinner on Friday 11 July is taken.' },
      { piece: 'Way on', title: 'The walk only', sub: 'Friday 11 July', price: '£20' },
      { piece: 'Way on', title: 'Full day', sub: 'Thursday 10 July, with dinner', price: '£65' },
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
- Every no on the wires is reached by choosing in the screens: a full date and a date whose dinner is taken are date cards to swipe to, not behind a switch.

## Everyone

- Every control can be reached by keyboard.
- Text meets AA contrast.`;

const DESIGN = `## Look

Scandinavian minimalism in a soft, raised look. Few surfaces, each with one job: what matters on a screen is one raised card, and everything else sits flat on the ground. Wells are only for what the walker types or switches, and fields that belong together share one well. Details are plain lines with an icon, not boxes.

## Colour

The ground is a bright cloudberry orange, #f45931. Raised cards and buttons are the ground's own colour, lit from the top left by a pale, soft light and shaded to the bottom right by a deeper, wider shade of the same hue. Wells are a little darker than the ground, shaded inside. Words are near-black, #1b0d0b, never brown.

The main action is one near-black button with cream words, one on each screen. A second action is raised in the ground's colour.

## Dates

Each date is a card, swiped one at a time, with the next card peeking in and dots under it to say where you are. The card holds the day, the date, its places and its price. A splash of the palette's colours in its corner says what kind of day it is: Bog moss and Bog pool for a date with room, Bell heather when the cabin dinner is taken, Lingon red when it is full. The words on the card always say the same, so the colour is never the only sign. The chosen date's card comes with the walker to pay and to Booked.

## Type

A humanist sans, such as Source Sans 3. Dates and amounts large and heavy; the rest small and calm.

## Spacing and corners

Spacing on an 8 px scale. Generous room round each card. Corners of 24 px on cards, 16 px on buttons and wells.

## Words

Short and warm, as the guide would say them.

## Pictures

Drawn, in the palette's colours.`;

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
  l.card('bigTitle', { x: -440, y: -110, w: 290, text: 'Booking screen' });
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
    note(l, {
      w: 300,
      body: 'Saturday 12 July is full. Swiping to it and picking it opens Date full: a full date is never a dead end, so offer the nearest dates with spaces.',
      color: 'white',
    }),
    note(l, {
      w: 300,
      body: 'Friday 11 July has places, but its cabin dinner is taken. Picking it on Full day opens Dinner taken that evening: offer the walk alone, or Thursday 10 July with dinner.',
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
  const cards = cardsSketch(l, sketches + 28, lower + 58),
    calendar = calendarSketch(l, cards.x + cards.w + 140 + 28, lower + 58);
  note(l, {
    x: cards.x,
    y: cards.y + cards.h + 32,
    w: cards.w + 140 + calendar.w,
    body: 'The cards win: one date at a time, with its places and price in view, and every no is a card to swipe to.',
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
  const swatches = (['Ripe berry', 'Bog moss', 'Bog pool', 'Bell heather', 'Lingon red', 'Peat', 'Dusk'] as const).map(
    name => l.card('colour', { hex: hexOf(name), name, r: 0 }),
  );
  // four to a row, so the Docs beside them stay inside the brief
  const perRow = 4;
  row(swatches.slice(0, perRow), swatchX, refsY, 16);
  row(swatches.slice(perRow), swatchX, refsY + nth(swatches, 0).h + 16, 16);
  sectionAround(l, 'reference: colours', swatches, 24);
  const docs = [
    doc(l, { title: 'Rules', body: RULES, role: 'rules' }),
    doc(l, { title: 'Design', body: DESIGN, role: 'design' }),
  ];
  column(docs, swatchX + perRow * 136 + 84, refsY, 24);

  const right = Math.max(...l.cards.filter(c => c.x > -100).map(c => c.x + c.w)) + 120;
  column(
    QUESTIONS.map(([title, body]) => aside(l, body, { w: 300, title })),
    right,
    0,
  );
  return stored(l, 'booking-screen', 'Booking screen', 'sky');
}
