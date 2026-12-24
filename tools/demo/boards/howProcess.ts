// Board 5 of the demo project, How process prototypes work, inside Booking flow: the ideas behind a running process, each
// with the booking flow's own example and the view to look in. The tour and /learn on a prototype board say where things
// are and how to use them, so this board keeps to the why: why a model needs its waits and work said, how to read a range,
// and what Simulate can't know. Its two Docs are headings and what each will say; their words come later.
import { IGNORE_TAG } from '../../../src/shared/ignoreTag.ts';
import type { StoredBoard } from '../../../src/shared/model.ts';
import { board, row, stored } from '../lay.ts';
import { type Idea, path } from './explain.ts';
import { aside, doc } from './kit.ts';

const IDEAS: Idea[] = [
  {
    name: 'Why run a process?',
    idea: 'A drawing of a process hides what only shows when it runs: a step nobody does, a message that promises what the flow can’t keep, a week when everyone comes at once.',
    here: 'On paper the full day is one extra step. Run through the ripe weeks, the cabin is the whole problem: dinners queue for weeks while the walks keep up.',
  },
  {
    name: 'From board to flow',
    idea: 'A model knows only what the board says. Every number written on a card is one nobody has to guess, so the person who does the work should be the one to write it.',
    here: 'Each step says how long it takes and how much of that is work, and the Numbers note says how many come in. That is why the brief has more words than a drawing.',
    look: 'Spec, which writes out what Myra read.',
  },
  {
    name: 'One case at a time',
    idea: 'Follow one case before you trust many. A case that goes the wrong way once goes the wrong way in every run.',
    here: 'A group of 11 who want the full day meets every exception at once: a second guide, the deposit, the cabin. Follow it, then change one detail and follow it again.',
    look: 'Walk through and Cases.',
  },
  {
    name: 'Where the time goes',
    idea: 'Most of a case’s time is waiting, not work. A step of a few minutes can hold a case for a day when the person does it only at certain hours.',
    here: 'Accepting a walk is a few minutes of the guide’s work, but the guide reads requests only in the evening. A request sent at breakfast waits all day.',
    look: 'Time.',
  },
  {
    name: 'Many cases at once',
    idea: 'When many cases come in, anyone with a limit forms a line, and the line grows far faster than they get busier. The run is repeated with different luck, so the answer is a range: read its middle, and its width as how much luck matters.',
    here: 'The walks keep up. The dinners don’t: one sitting an evening, three evenings a week, and a third of walkers want one.',
    look: 'Simulate and Roles.',
  },
  {
    name: 'Known or guessed',
    idea: 'Every number the board doesn’t say is a guess, and marked as one. Change a guess: if the answer moves a lot, that guess is a question to take to someone who knows. Some things a model can’t know at all, such as a guide falling ill.',
    here: 'The brief never says how often the weather moves a walk or how many cancel late. Simulate guesses both, and says so.',
    look: 'What this assumes.',
  },
  {
    name: 'Try a change',
    idea: 'Try a change against the same cases and compare: what it saves, what it costs, who gets busier. A change that helps one person can load another.',
    here: 'Try a second sitting at the cabin, full days on fewer dates, or a cap on full days each week. Each eases the cabin in its own way and costs something else.',
    look: 'Try a change and Compare with.',
  },
  {
    name: 'Hand it on',
    idea: 'A running process is a sketch of the real one. Its spec is the written result, for whoever builds the real thing.',
    here: 'The spec says who does each step, what each message says, and which rules every case keeps: the guide never sees payment.',
    look: 'Spec.',
  },
  {
    name: 'What to ask Myra next',
    idea: 'Once the flow runs, ask about what surprised you. Each of these needs Myra’s thinking on (Myra thinks).',
    here: '“Why do the dinners queue?”\n“Give me a control for dinners a night.”\n“What if the guide also answers at lunchtime?”',
  },
];

const READING = `This Doc is still to be written. Each heading says what it will cover.

## A model of your board, not a forecast

What a run is, why “faster in most runs” means runs of this model, and why a model is checked against how things go today before a change is trusted.

## Most of the time is waiting

Work against waiting, and flow efficiency: the share of a case’s time that someone works on it.

## Why lines grow faster than you expect

Why a wait grows far faster than the work as someone gets busier (Kingman), and how the cases in hand, how fast they come and how long each takes are tied (Little’s law).

## Things vary, so answers are ranges

How to read a range, and what it does and doesn’t show.

## Working hours

Why a day’s work started late in the afternoon finishes tomorrow, and how each person’s hours change a wait.

## Guesses, and which ones matter

Why the first number written down pulls what follows towards it (anchoring), and how to test the guesses that move the answer most.

## What it leaves out

Each limit of the model, as the process kit states it.

## Further reading

The sources, one line each on what to read it for.`;

const CHECKED = `This Doc is still to be written. Each heading says what it will cover.

## When, and what was checked

The date of the check, and the version of the process kit it checked.

## How it was checked

The research the simulation was set against, and the boards it was run on.

## What it found

In plain words, with the check’s own figures.

## What changed

What was put right in the kit after it.

## What is still open

What the model still gets wrong or leaves out.

## Sources

Each source, one line each.`;

export function howProcess(): StoredBoard {
  const l = board('process');
  l.card('bigTitle', { x: 0, y: 0, text: 'How process prototypes work' });
  aside(
    l,
    'The ideas behind a process prototype, with the Booking flow as the example. On the prototype board itself, type /tour to see where things are, and type /learn on the prototype board for short chapters on using each part. This board keeps to the why: why a model needs its waits and work said, how to read a range, and what Simulate can’t know.',
    { x: 0, y: 80, w: 560, title: 'Read me' },
  );
  const sections = path(l, IDEAS, 0, 330, 'booking flow', 5),
    bottom = Math.max(...sections.map(s => s.y + s.h));
  const docs = [
    doc(l, { title: 'Reading a simulation', body: READING, tags: [IGNORE_TAG] }),
    doc(l, { title: 'How the simulation was checked', body: CHECKED, tags: [IGNORE_TAG] }),
  ];
  row(docs, 0, bottom + 100, 32);
  return stored(l, 'how-process', 'How process prototypes work', 'sky');
}
