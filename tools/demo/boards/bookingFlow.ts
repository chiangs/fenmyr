// Board 4 of the demo project, Booking flow: the brief for a process prototype, booking a guided walk in the ripe weeks. The
// lanes are the top sections, laid out as Myra lays out lanes, one colour for each person; under them the numbers, the
// Rules, Design and Messages Docs. The read-me, the Canvas card to How process prototypes work and the questions sit to the
// left and right of that, so a box dragged round the lanes and the cards under them takes the brief and nothing else. The
// steps, wires, words and numbers are the ones tests/fixtures/flow/booking.flow.json is built from.
import { IGNORE_TAG } from '../../../src/shared/ignoreTag.ts';
import type { StoredBoard } from '../../../src/shared/model.ts';
import { board, column, type Join, type Lay, lanes, row, type Step, stored } from '../lay.ts';
import { aside, doc, note, noteH, nth } from './kit.ts';
import { colourOf, type Person } from './palette.ts';

const W = 200;
// a step with its details: what happens, how long it takes and how much of that is work
const step = (title: string, body: string, more: { color?: string; tags?: string[] } = {}): Step => ({
  title,
  body,
  h: noteH(W, body, title, !!more.tags),
  ...more,
});
// an end is in the colour of the person whose lane it sits in, so a colour means one person on every board
const end = (who: Person, what: string, body: string) => step(`End: ${what}`, body, { color: colourOf(who) });

const PEOPLE: { name: string; steps: Step[] }[] = [
  {
    name: 'Walker',
    steps: [
      step(
        'Start',
        'A walker asks for a walk, in a moment: the date, how many are coming, a name and a phone number.',
        {
          color: colourOf('Walker'),
        },
      ),
      step(
        'Pay the deposit',
        'The walker pays £10 a walker. No work for us while they decide. A reminder goes after 24 hours.',
      ),
      step('Cancel', 'The walker cancels, at once, any time before the walk.'),
      end('Walker', 'Lapsed', 'The walker never paid, so the date is free again.'),
      end('Walker', 'Cancelled, no refund', 'Cancelled inside 48 hours, so the deposit is kept.'),
    ],
  },
  {
    name: 'Booking site',
    steps: [
      step('Check spaces', 'Checks the date has room for the group, at once.'),
      step(
        'Offer other dates',
        'Sends the nearest dates with room. The walker has a day to pick one, with no work for us.',
      ),
      step('Confirm', 'Takes the deposit and sends the confirmation, at once.'),
      end('Booking site', 'No booking', 'The walker took none of the other dates.'),
    ],
  },
  {
    name: 'Guide',
    steps: [
      step('Accept the walk', 'The guide reads each request in the evening and accepts it, with 10 minutes of work.'),
      step('Weather call', 'The evening before the walk, the guide checks the bog: 10 minutes of work.'),
      step('Check the tide table', 'Part of the weather call: a high tide floods the low path.'),
      step('Text the backup guide', 'Part of the weather call, for a group with two guides.'),
      step('Send a photo after the walk (later)', 'Tagged #ignore, so a build leaves it out until we want it.', {
        tags: [IGNORE_TAG],
      }),
      end('Guide', 'Walked', 'The walk went ahead.'),
    ],
  },
  {
    name: 'Office',
    steps: [
      step(
        'Check a second guide',
        'For a group over 8, the Office finds a second guide. Takes a day, with an hour of work, weekdays only.',
      ),
      step('Refund', 'Refunds the deposit. Takes 3 days, with 15 minutes of work, weekdays only.'),
      end('Office', 'Refunded', 'The deposit is back with the walker.'),
    ],
  },
  {
    name: 'Cabin cook',
    steps: [
      step(
        'Book the cabin dinner',
        'The cook books the evening for the group and notes dietary needs: an hour of work. One sitting an evening, Thursday to Saturday.',
      ),
    ],
  },
];

const WIRES: Join[] = [
  ['Start', 'Check spaces'],
  ['Check spaces', 'Offer other dates', 'date full'],
  ['Check spaces', 'Check a second guide', 'over 8'],
  ['Check spaces', 'Accept the walk'],
  ['Offer other dates', 'Start'],
  ['Offer other dates', 'End: No booking'],
  ['Check a second guide', 'Accept the walk'],
  ['Accept the walk', 'Start', 'another day'],
  ['Accept the walk', 'Pay the deposit'],
  ['Pay the deposit', 'End: Lapsed', 'lapses after 48 hours'],
  ['Pay the deposit', 'Confirm'],
  ['Confirm', 'Book the cabin dinner', 'full day', 'dashed'],
  ['Confirm', 'Cancel'],
  ['Confirm', 'Weather call'],
  ['Book the cabin dinner', 'Weather call'],
  ['Cancel', 'Refund', 'more than 48 hours before'],
  ['Cancel', 'End: Cancelled, no refund', 'inside 48 hours'],
  ['Refund', 'End: Refunded'],
  ['Weather call', 'Offer other dates', 'too wet'],
  ['Weather call', 'End: Walked'],
  ['Weather call', 'Check the tide table', undefined, 'part'],
  ['Weather call', 'Text the backup guide', undefined, 'part'],
];

const NUMBERS = `Requests come in at any hour, about 16 a week, for 3 weeks.
About 1 in 5 dates asked for are full. Of the walkers offered other dates, 3 in 10 don’t book.
A quarter of groups are over 8.
The guide answers every evening, 6 to 10 pm, about 15 requests an evening, and asks 1 in 10 for another day.
1 in 10 deposits lapse after 48 hours.
A third of walkers choose the full day.
The cook works 5 to 10 pm, one sitting an evening, Thursday to Saturday.
The Office works weekdays, 9 to 5.`;

const RULES = `## Words to use

- “Walk”, never “tour”. “Walker”, never “customer”.

## Limits

- Up to 12 walkers on a walk. A group of more than 8 needs a second guide.
- The walk is £20 a walker. The full day is £65: the walk, lunch on the bog and dinner in the cabin.
- The deposit is £10 a walker.
- No refund inside 48 hours of the walk.
- The cabin seats 12, one sitting an evening, Thursday to Saturday.

## Who may know what

- The guide sees names, group size and phone numbers, never payment details.
- The cook sees dietary needs and group size only.

## Promises

- A walker hears within a day.`;

const DESIGN = `## How the messages sound

Warm and short, as the guide talks at the start of a walk.

## How formal

First names. No booking codes in the words a walker reads.

## The sign-off

Signed by the guide, by name.`;

const MESSAGES = `## Other dates

Hello {name}, {date} is full. Here are the nearest dates with room for {group}.

## Deposit reminder

Hello {name}, your walk on {date} is held for you until tomorrow. Pay the deposit to keep it.

## Confirmation

Hello {name}, your walk for {group} on {date} is booked, and your deposit of {deposit} is paid.

## Dinner booked

Leipäjuusto with cloudberry jam, cloudberry soup and cloudberry cream cake, for {group}. We have your dietary needs as: {diet}.

## Walk tomorrow

Hello {name}, see you on {date}. Bring boots, a waterproof and something to carry berries in.

## Walk moved

Hello {name}, the bog is too wet for {date}. Here are the nearest dates with room for {group}.

## Refund sent

Hello {name}, we have refunded your deposit of {deposit}.`;

// the questions to ask of your own process, each with what to look for here
const QUESTIONS: [title: string, body: string][] = [
  ['Handoffs', 'Every wire that crosses a lane is a handoff. Where does yours drop things?'],
  [
    'Waits',
    'Where does a request sit with nobody working on it? Here, the guide answers only in the evening, so a request sent at breakfast waits all day.',
  ],
  ['Exceptions', 'What breaks the main path? Write the main path first, then each way off it.'],
  [
    'Promises',
    'What does each message commit you to? A walker hears within a day: can the guide’s evenings keep that?',
  ],
  [
    'Numbers',
    'Which numbers did someone tell you, and which are you guessing? This board leaves the weather out on purpose.',
  ],
  [
    'Extras',
    'What does an extra people love cost the main path? The full day leans on the cabin, which seats one group an evening.',
  ],
];

const readMe = (l: Lay, x: number, y: number) => {
  const notes = [
    aside(
      l,
      'The brief for a process prototype: who does what when a walker books a walk in the ripe weeks. It is the whole map, as a process looks after a few rounds. Start your own small, with the main path and one decision, as Myra’s notes on a new process board say. The Swim lanes starter in Templates (⌥T) is a small one to begin from.',
      { w: 360, title: 'Read me' },
    ),
    aside(
      l,
      'Each lane is a person, and its notes are what they do. A wire is the next step, with words where the way splits. The one dashed wire is a choice: a walker may book the full day. Each step says how long it takes and how much of that is work, and the Numbers note says how many come in and how often each way is taken, so Simulate reads them rather than guessing.',
      { w: 360, title: 'How to read it' },
    ),
    aside(
      l,
      'Drag a box round the lanes and the cards under them, so the notes on either side stay out, and press Prototype this. It asks to link a repo to this project first, and every board of a linked project then lives in that repo. Link a new repo for trying the demo, or copy the brief into a project of your own first. Then ask Myra to build it (Myra thinks).',
      { w: 360, title: 'Try it', color: 'butter' },
    ),
  ];
  column(notes, x, y, 24);
  const last = nth(notes, -1);
  const inside = l.card('canvas', {
    x,
    y: last.y + last.h + 40,
    w: 360,
    h: 240,
    r: 0,
    title: 'How process prototypes work',
    board: 'how-process',
  });
  return [...notes, inside];
};

export function bookingFlow(): StoredBoard {
  const l = board('flow');
  const made = lanes(l, PEOPLE, WIRES),
    sections = made.filter(c => c.type === 'section'),
    right = Math.max(...sections.map(s => s.x + s.w)),
    bottom = Math.max(...sections.map(s => s.y + s.h));
  l.card('bigTitle', { x: -440, y: -110, text: 'Booking flow' });
  readMe(l, -440, 0);

  const numbers = note(l, { x: 36, y: bottom + 60, w: 420, title: 'Numbers', body: NUMBERS, color: 'white' });
  const docs = [
    doc(l, { title: 'Rules', body: RULES, role: 'rules' }),
    doc(l, { title: 'Design', body: DESIGN, role: 'design' }),
    doc(l, { title: 'Messages', body: MESSAGES }),
  ];
  row(docs, numbers.x + numbers.w + 60, numbers.y, 32);

  const asks = QUESTIONS.map(([title, body]) => aside(l, body, { w: 300, title }));
  column(asks, right + 120, 0, 24);
  const handoffs = asks[0];
  if (handoffs) {
    const tip = aside(
      l,
      'Describe your own process in a sentence and ask Myra to draft it as swim lanes (Myra thinks).',
      { w: 260, title: 'Try it', color: 'butter' },
    );
    Object.assign(tip, { x: handoffs.x + handoffs.w + 24, y: handoffs.y });
  }
  return stored(l, 'booking-flow', 'Booking flow', 'sky');
}
