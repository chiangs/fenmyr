import type { Chapter } from '../app/tourPlan.ts';
import { PROCESS_TOUR } from './tourSteps.ts';
import { FLOW_WIRES, MAIN_PATH } from './welcomeWords.ts';

// A process's views are inside the preview's frame, where the ring can't reach, so a card about one rings the whole preview
// and names its tab. Nothing switches tabs: a walk changes nothing.

/** /learn's chapters on a process prototype, in the order its list shows them. */
export const PROCESS_CHAPTERS: readonly Chapter[] = [
  { word: 'look', name: 'Look around', steps: PROCESS_TOUR },
  {
    word: 'steps',
    name: 'Steps and wires',
    steps: [
      {
        id: 'steps-note',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'One note is one step. Its Label says who does it, its Title what happens and its Body the details. A section with a person’s name does the Label’s job for every step in it.',
      },
      {
        id: 'steps-ends',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'Call the first note Start, and the last one End, Finish, Finished or Done. Nobody does an end, so give work that happens there a note of its own before it.',
      },
      {
        id: 'steps-wires',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: `${FLOW_WIRES} When two ways fit, the one whose card sits higher is taken, then the one further left.`,
      },
      {
        id: 'steps-dashed',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'A dashed wire is optional, taken only when someone chooses it, so give the step another way on. A Hierarchy wire hangs a part off a step, such as a check inside it.',
      },
      {
        id: 'steps-rules',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'Write each rule in the rules card so a case can break it, like “over £1,000 needs a director”. A Doc called Messages says who is told what, with details like {amount}.',
      },
    ],
  },
  {
    word: 'numbers',
    name: 'Numbers',
    steps: [
      {
        id: 'num-why',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'Numbers let Simulate try the process with many cases. Write each on the card it’s about. One that no card gives is marked as a guess.',
      },
      {
        id: 'num-volume',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'Say how many come in, like “6 ideas a week”. Without it, Simulate asks you before it runs. On a wire, say how often that way is taken, like “Sent back, 35%”.',
      },
      {
        id: 'num-when',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'Say when they come in, like “round the clock”, and when someone works, like “mornings only”. If no card says, I guess office hours, and cases come in while the first person works.',
      },
      {
        id: 'num-time',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: '“Takes a day” is how long a step lasts. “2 hours of work” is how much of that keeps someone busy, and “waits two days for the supplier” keeps nobody busy.',
      },
      {
        id: 'num-limit',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'What can a person take on? Say one of these for each: “handles 3 a week”, “Legal has 2 people” or “every 4 weeks, up to 10”.',
      },
      {
        id: 'num-target',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'In any note, say how long the whole process should take and how long it takes today. Time sets a case against both, and Simulate says when it’s far from today’s.',
      },
    ],
  },
  {
    word: 'asking',
    name: 'Asking and the first build',
    steps: [
      {
        id: 'first-start',
        el: '#mcInput',
        prefer: 'left',
        text: `${MAIN_PATH} Add the rest once that runs.`,
      },
      {
        id: 'first-select',
        el: '[data-p="canvas"]',
        column: 'canvas',
        prefer: 'right',
        text: 'Select what matters first. I build from what’s selected, with what’s inside a selected section, or from everything when nothing is.',
      },
      {
        id: 'first-sum',
        el: '#mcList',
        prefer: 'left',
        text: 'First I sum up the people, steps, decisions, messages and rules. I ask about a step nobody does, a split with no words and a way that never ends.',
      },
      {
        id: 'first-numbers',
        el: '#mcList',
        prefer: 'left',
        text: 'I may also ask, once, how many cases come in, what people can take on and how much is work. Answer here if that’s quicker. A number you give me in the chat counts as said, not as a guess.',
      },
      {
        id: 'first-change',
        el: '#mcInput',
        prefer: 'left',
        text: 'After that, ask for one change at a time. I change what you name and what your changed cards say, and leave the rest of the process as it was.',
      },
    ],
  },
  {
    word: 'views',
    name: 'The preview’s views',
    built: true,
    steps: [
      {
        id: 'view-cases',
        el: '#pr-preview',
        prefer: 'left',
        text: 'It opens on Cases: each case’s path, its end and any rule it breaks. Add your own case with the end you expect. It checks how I read the board, and I never change it.',
      },
      {
        id: 'view-walk',
        el: '#pr-preview',
        prefer: 'left',
        text: 'Walk through takes one case a step at a time, so you can see who does what and what they’re told.',
      },
      {
        id: 'view-time',
        el: '#pr-preview',
        prefer: 'left',
        text: 'Time shows where a case’s time goes and what would save the most.',
      },
      {
        id: 'view-roles',
        el: '#pr-preview',
        prefer: 'left',
        text: 'Roles shows who carries what over the cases that ran, and what the shape of the process gets wrong.',
      },
      {
        id: 'view-spec',
        el: '#pr-preview .pv-bar',
        prefer: 'bottom',
        text: 'Spec writes the whole process out. Put spec on board keeps a copy as a Doc. Editing the copy changes nothing, so ask me for changes.',
      },
    ],
  },
  {
    word: 'simulate',
    name: 'Simulate and changes',
    built: true,
    steps: [
      {
        id: 'sim-check',
        el: '#pr-preview',
        prefer: 'left',
        text: 'Press Update if the bar offers a newer process engine. Simulate then asks if I read the board right and, when people share a step, how much is work. Run anyway skips the first, Run with the guess the second.',
      },
      {
        id: 'sim-range',
        el: '#pr-preview',
        prefer: 'left',
        text: 'The results are from a model, run many times with different luck. The range shows that luck. It doesn’t show how sure your numbers are.',
      },
      {
        id: 'sim-guess',
        el: '#pr-preview',
        prefer: 'left',
        text: 'What this assumes lists the numbers and marks the guesses. Put the guesses on the board turns them into questions for the people who know.',
      },
      {
        id: 'sim-waits',
        el: '#pr-preview .pv-bar',
        prefer: 'bottom',
        text: 'After a run, Waits on board shows on your cards how long cases wait at each step.',
      },
      {
        id: 'sim-try',
        el: '#pr-preview',
        prefer: 'left',
        text: 'Try a change shows what a change would do, with no build. Put these on the board asks me to make the changes you’re trying, on the cards and then in the process.',
      },
      {
        id: 'sim-compare',
        el: '#pr-preview .pv-bar',
        prefer: 'bottom',
        text: 'Compare with sets an earlier version against this one, case by case: the one before the last build, the last commit or a capture. Commit before a big change, so there’s a version to set the new one against.',
      },
    ],
  },
];
