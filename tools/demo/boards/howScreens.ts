// Board 7 of the demo project, How screen prototypes work, inside Booking screen: the ideas behind a clickable prototype,
// each with the booking screen's own example and where to look. The tour and /learn on a prototype board say where things
// are and how to use them, so this board keeps to the why. Its Doc on testing with people is drawn from the research.
import { IGNORE_TAG } from '../../../src/shared/ignoreTag.ts';
import type { StoredBoard } from '../../../src/shared/model.ts';
import { board, stored } from '../lay.ts';
import { type Idea, path } from './explain.ts';
import { aside, doc } from './kit.ts';

const IDEAS: Idea[] = [
  {
    name: 'Why click it?',
    idea: 'A picture shows what a screen looks like. A prototype shows what it is like to use, which is what people react to. It answers best for single screens and short flows, not a whole app.',
    here: 'Does a full date feel like a dead end? Can a walker book in under a minute? Only clicking through tells you.',
  },
  {
    name: 'What Myra builds from',
    idea: 'Myra builds from what is selected, or the whole board when nothing is. Pictures, sketches and screens reach her as pictures. A label says what a card is for, and arrows give screens their order. She can’t hear a recording, watch a video or open a link in a build.',
    here: 'That is why the screens are wired in order and each reference has a label: “reference: mood” is a feeling to follow, not a screen to build.',
    look: 'The cards each build read, listed under it.',
  },
  {
    name: 'Sketches with parts',
    idea: 'A sketch can say more than its strokes. Name some strokes of a named sketch and the builder gets each part with its place. Two sketches named alike before “ · ” are alternatives, and Myra asks which to build. She can guess names for a sketch nobody named.',
    here: 'Pick a date has a list and a calendar, and the list names its Date rows, Walk or Full day and Weather line. The rough sketch by Booked is left unnamed on purpose.',
    look: 'Use these names, when Myra guesses.',
  },
  {
    name: 'Rules and Design',
    idea: 'Rules say what must be true. Design says how it looks. A board’s Rules and Design win over the files every prototype in the repo shares, and each can leave the repo’s own out when this prototype is different.',
    here: 'The brief’s Rules carry the Booking flow’s cancelling words, so the screen keeps the flow’s promise. Its Design gives each colour one job.',
  },
  {
    name: 'One thing, then steer',
    idea: 'A build of one screen is quicker to judge than a build of five. Ask for one thing, look, then say what is wrong. Pointing at a part says “this” better than words.',
    here: '“Build Pick a date from my wireframe”, then “make the spaces left easier to see”, pointing at a row.',
    look: 'Point, in the preview.',
  },
  {
    name: 'Controls to move',
    idea: 'Some choices are quicker to make by hand than to describe. Ask for a control, move it until it looks right, and keep the value. The values list is a note for whoever builds it for real.',
    here: 'A control for the corner size, or for how many places left turns the row red.',
    look: 'Keep these values, and Values.',
  },
  {
    name: 'Versions',
    idea: 'A version you can go back to makes it safe to try something bold. A picture of the preview is tied to its version, so two pictures side by side compare two designs.',
    here: 'Commit the list, try the calendar, take a picture of each, and put them side by side.',
    look: 'Undo this build, Commit and the camera.',
  },
  {
    name: 'Hand it on',
    idea: 'A prototype is a question answered, not the product. Each file names the cards it came from, so the next person can see why it is as it is.',
    here: 'The file for Pick a date names the wireframe and the list sketch it came from.',
    look: 'Explain the code, and Push when the repo is on GitHub.',
  },
  {
    name: 'What to ask Myra next',
    idea: 'Once a screen runs, ask for the next one, or for a control. Each of these needs Myra’s thinking on (Myra thinks).',
    here: '“Build the Date full screen.”\n“Give me a control for spaces left.”\n“Make Pay the deposit work with the keyboard alone.”',
  },
];

const TESTING = `## What a prototype is for

A prototype tests one of three things: the part it plays in someone’s life, how it looks and feels, or how it could be made. Know which one you are testing before you show it (Houde and Hill, What do prototypes prototype?, 1997).

## How rough it should be

A rough prototype draws comments on the idea. A polished one draws comments on the details. Keep it as rough as the question allows (Buxton, Sketching User Experiences, 2007).

## A few people, often

Test with a few people at a time, and test again after each change: the same problems show up again and again, so a handful of people finds most of them (Nielsen and Landauer, 1993).

## Think aloud

Ask people to say what they are thinking as they use it, and watch what they do rather than what they say they would do (Krug, Rocket Surgery Made Easy, 2009).

## In the booking screen

Three walkers book a full day on the prototype. Two miss the line about cancelling, so it moves above the button. That is why it sits there in the brief.`;

export function howScreens(): StoredBoard {
  const l = board('screens');
  l.card('bigTitle', { x: 0, y: 0, w: 552, text: 'How screen prototypes work' });
  aside(
    l,
    'The ideas behind a screen prototype, with the Booking screen as the example. The prototype board’s own tour and /learn show where things are and how to use them. This board keeps to the why: what a clickable prototype answers that a picture can’t, and how to steer, keep and hand on what Myra builds.',
    { x: 0, y: 80, w: 560, title: 'Read me' },
  );
  const sections = path(l, IDEAS, 0, 330, 'booking screen', 5),
    bottom = Math.max(...sections.map(s => s.y + s.h));
  doc(l, { x: 0, y: bottom + 100, title: 'Testing a prototype with people', body: TESTING, tags: [IGNORE_TAG] });
  return stored(l, 'how-screens', 'How screen prototypes work', 'sky');
}
