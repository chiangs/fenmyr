// Board 2 of the demo project, Grow an idea: how the walks grow from what walkers said to something worth building, in
// seven stages over two rows. Each stage is a section with the berry example, the question at its top right and a Try it
// where there is something to do. Choose and Shape start from templates, so templates show working with plain cards. No
// Due and no timer is stored, so nothing goes stale: the Try it notes ask the person to set them.
import type { Card, StoredBoard } from '../../../src/shared/model.ts';
import { board, column, type Lay, row, stored } from '../lay.ts';
import { aside, collection, doc, note, PADS, stage, unsorted } from './kit.ts';

// the room between two stages, and between the rows
const GAP = 90;

const quote = (l: Lay, words: string) => note(l, { body: `“${words}”`, color: 'peach' });

// a small heading inside a stage: a Big title, as a template's title is, so it follows the theme as a text card doesn't
const heading = (l: Lay, text: string, w: number, x: number, y: number) =>
  l.card('bigTitle', { x, y, w, h: 32, text, fs: 0.5, font: 'Shantell Sans' });

type Stage = (l: Lay, x: number, y: number) => Card;

const capture: Stage = (l, x, y) => {
  const said = [
    'We came the week after. All gone.',
    'How do you know when they’re ripe?',
    'Couldn’t find a number to call.',
    'Can we bring the kids?',
    'There are twelve of us, is that ok?',
  ].map(words => quote(l, words));
  column(said.slice(0, 3), x, y);
  column(said.slice(3), x + 244, y);
  return stage(
    l,
    '1 · Capture',
    said,
    'Am I keeping what people said, or my reading of it? Write it in their words. The reading comes later.',
    'Press ⌘K and jot one down without leaving your place. Then drag a note from Unsorted into this stage.',
  );
};

const cluster: Stage = (l, x, y) => {
  const group = (name: string, color: string, said: string[], at: [number, number]) =>
    collection(
      l,
      { name, color, x: at[0], y: at[1] },
      said.map(words => quote(l, words)),
    );
  const timing = group(
      'Timing',
      'sky',
      ['We came the week after. All gone.', 'How do you know when they’re ripe?'],
      [x, y],
    ),
    finding = group('Finding us', 'butter', ['Couldn’t find a number to call.'], [x + 312, y]),
    groups = group(
      'Groups',
      'mint',
      ['Can we bring the kids?', 'There are twelve of us, is that ok?'],
      [x, y + timing.h + 24],
    ),
    bog = group('On the bog', 'lilac', [], [x + 312, y + finding.h + 24]);
  return stage(
    l,
    '2 · Cluster',
    [timing, finding, groups, bog],
    'Is this one problem or several? Group by what people struggle with, not by who said it.',
    'Ask Myra to sort Unsorted into these groups (Myra thinks). Three of the notes waiting there belong in On the bog.',
  );
};

const choose: Stage = (l, x, y) => {
  const title = heading(l, 'Impact / effort', 132, x, y);
  const card = (body: string, tag: 'heard' | 'guess', color: string) => note(l, { body, color, tags: [tag] });
  const box = (name: string, color: string, kids: Card[], at: [number, number]) =>
    collection(l, { name, color, x: at[0], y: at[1] }, kids);
  const top = y + 52,
    quick = box(
      '⚡ Quick wins',
      'mint',
      [card('Put a phone number on the sign at the car park', 'heard', 'mint')],
      [x, top],
    ),
    bets = box(
      '🚀 Big bets',
      'sky',
      [card('Tell walkers the week the berries ripen', 'heard', 'sky'), card('Take bookings online', 'guess', 'sky')],
      [x + 312, top],
    ),
    lower = top + Math.max(quick.h, bets.h) + 24,
    fills = box('🧺 Fill-ins', 'butter', [card('Say what to wear on the bog', 'heard', 'butter')], [x, lower]),
    skip = box(
      '💤 Skip for now',
      'pink',
      [card('Walks for groups of more than 12', 'guess', 'pink')],
      [x + 312, lower],
    );
  return stage(
    l,
    '3 · Choose',
    [title, quick, bets, fills, skip],
    'Which first, and what do I know versus guess? A big bet built on guesses is the riskiest card on the board.',
  );
};

const shape: Stage = (l, x, y) => {
  const map = heading(l, 'Journey map', 116, x, y);
  const step = (name: string, color: string, did: string, felt: string, good: boolean, at: number) =>
    collection(l, { name, color, x: at, y: y + 52 }, [
      note(l, { body: did, color: 'white' }),
      note(l, { body: felt, color: good ? 'mint' : 'pink' }),
    ]);
  const steps = [
    step(
      '1 · Hears berries are ripe',
      'sky',
      'Sees a friend’s photo of ripe berries, a week late',
      '😩 “Gone already?”',
      false,
      x,
    ),
    step(
      '2 · Plans the trip',
      'lilac',
      'Looks for a guided walk and finds no number',
      '😩 “Who do I even ask?”',
      false,
      x + 312,
    ),
    step(
      '3 · On the bog',
      'butter',
      'Follows the guide along the duckboards',
      '😊 Fills a tub in an hour',
      true,
      x + 624,
    ),
    step('4 · Back home', 'mint', 'Makes jam and tells friends', '😊 “Same week next year”', true, x + 936),
  ];
  const below = y + 52 + Math.max(...steps.map(s => s.h)) + 48,
    how = heading(l, 'How might we…', 143, x, below),
    heard = collection(l, { name: 'Problems we heard', color: 'pink', x, y: below + 52 }, [
      note(l, { body: 'Walkers hear the berries are ripe once they’re gone', color: 'pink' }),
      note(l, { body: 'A big group has to phone, and nobody answers on the bog', color: 'pink' }),
    ]),
    hmw = collection(l, { name: 'How might we…', color: 'butter', x: x + 312, y: below + 52 }, [
      note(l, { body: 'How might we tell walkers the ripe week has come before it’s gone?', color: 'butter' }),
      note(l, { body: 'How might we take a group of twelve without phone calls?', color: 'butter' }),
    ]);
  return stage(
    l,
    '4 · Shape',
    [map, ...steps, how, heard, hmw],
    'Who is it for, and what’s hard for them? A How might we turns a problem into a question you can answer many ways.',
  );
};

const plan: Stage = (l, x, y) => {
  const test = note(l, {
      x,
      y,
      w: 260,
      title: 'The smallest test',
      body: 'Take bookings by text for one week before building anything.',
      color: 'mint',
    }),
    list = l.card('checklist', {
      x,
      y: test.y + test.h + 24,
      w: 260,
      h: 190,
      title: 'Before the first walk',
      color: 'butter',
      items: [{ t: 'Print the walk maps' }, { t: 'Ask the cabin about dinners' }, { t: 'Find a backup guide' }],
    });
  const todo = [
      note(l, { body: 'Text last year’s walkers', color: 'butter' }),
      note(l, { body: 'Put the phone number on the sign', color: 'butter' }),
    ],
    doing = [note(l, { body: 'Choose the three ripe weeks', color: 'sky' })],
    done = [note(l, { body: 'Walk the route after the rain', color: 'mint' })];
  const kids = [...todo, ...doing, ...done];
  const kanban = collection(
    l,
    {
      name: 'Ready for the ripe week',
      color: 'white',
      x: x + 284,
      y,
      kanban: true,
      cols: 3,
      colNames: ['To do', 'Doing', 'Done'],
      colLimit: [0, 3, 0],
      colOf: Object.fromEntries([
        ...todo.map(k => [k.id, 0] as const),
        ...doing.map(k => [k.id, 1] as const),
        ...done.map(k => [k.id, 2] as const),
      ]),
    },
    kids,
  );
  return stage(
    l,
    '5 · Plan',
    [test, list, kanban],
    'What’s the smallest thing that tests it? Plan that, not the whole service.',
    'Select the checklist and give it a Due in the selection bar. Then type /due in Myra’s chat to see what’s coming up on every board.',
  );
};

const WRITE_UP = `## The problem

Walkers miss the week the cloudberries ripen. By the time they hear, the berries are gone.

## Who it’s for

People who want to pick cloudberries with a guide: on their own, as a family or as a group.

## What we’ll try

Guided walks in the ripe week, booked by text for one week before anything is built.

## How we’ll know it worked

Walkers book before the berries are gone, and fewer of them ask how to reach us.

## What we heard

| What we heard | How many said it |
| --- | --- |
| We came too late | 9 |
| We couldn’t reach anyone | 6 |
| Can our group come? | 4 |
| What do we wear on the bog? | 3 |`;

const writeUp: Stage = (l, x, y) => {
  const notes = doc(l, { x, y, title: 'The ripe-week walks', body: WRITE_UP });
  return stage(
    l,
    '6 · Write it up',
    [notes],
    'Could someone who wasn’t here follow the decision? Write the why, not only the what.',
    'Type /timer 25 write the walk notes in Myra’s chat before you start. Right-click the Doc and choose Export as PDF.',
  );
};

const handOff: Stage = (l, x, y) => {
  const idea = note(l, {
    x,
    y: y + 90,
    w: 240,
    title: 'Guided walks in the ripe week',
    body: 'Bookings for the week the cloudberries ripen, tested by text first.',
    color: 'butter',
  });
  const onward = [
    note(l, {
      w: 260,
      title: 'How it works behind the scenes',
      body: 'The Booking flow board: who does what, and where people wait.',
      color: 'sky',
    }),
    note(l, {
      w: 260,
      title: 'How it feels up front',
      body: 'The Booking screen board: what a walker sees as they book.',
      color: 'sky',
    }),
    note(l, {
      w: 260,
      title: 'Only a feeling so far?',
      body: 'The feeling of the ripe week board: a moodboard, for when there is no brief yet.',
      color: 'sky',
    }),
  ];
  column(onward, x + 340, y);
  const [flow, screen, feeling] = onward;
  if (flow && screen && feeling)
    l.wires.push(
      { id: 'grow-w1', a: idea.id, b: flow.id, arrow: true },
      { id: 'grow-w2', a: idea.id, b: screen.id, arrow: true },
      { id: 'grow-w3', a: idea.id, b: feeling.id, arrow: true, dash: true },
    );
  return stage(
    l,
    '7 · Hand off',
    [idea, ...onward],
    'How does it work behind the scenes, and how does it feel up front? Answer both before you build either for real.',
    'Describe how your own idea works in a sentence and ask Myra to draft it as a process (Myra thinks). She gives each person a lane.',
  );
};

export function growAnIdea(): StoredBoard {
  const l = board('grow');
  l.card('bigTitle', { x: 0, y: 0, w: 248, text: 'Grow an idea' });
  const intro = aside(
    l,
    'One idea, guided walks for the week the cloudberries ripen, grown in seven stages. Each stage holds the example, the question to ask of your own idea at its top right, and a Try it where there is something to do. Choose and Shape began as templates (⌥T): Impact / effort, Journey map and How might we, filled in with plain cards. A line marked (Myra thinks) needs Myra’s thinking on, which uses Claude Code.',
    { x: 0, y: 80, w: 520 },
  );
  // a row of stages, left to right from x, each after the last; returns the bottom of the tallest
  const lay = (stages: Stage[], y: number) => {
    let x = 0,
      bottom = y;
    for (const make of stages) {
      const section = make(l, x + PADS.side, y + PADS.top);
      x = section.x + section.w + GAP;
      bottom = Math.max(bottom, section.y + section.h);
    }
    return bottom;
  };
  const first = intro.y + intro.h + 70,
    second = lay([capture, cluster, choose], first) + GAP;
  lay([shape, plan, writeUp, handOff], second);
  const waiting = unsorted(l, [
    '“The berries were still hard when we came.”',
    '“Is there anywhere to park?”',
    '“My mum can’t walk far on the boardwalk.”',
    '“We got lost where the duckboards end.”',
    '“Do we need wellies?”',
  ]);
  row(waiting, 0, 0);
  return { ...stored(l, 'grow-an-idea', 'Grow an idea', 'mint'), tray: waiting };
}
