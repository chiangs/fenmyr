import { MAX_PICTURES } from '../../shared/contextFit.ts';
import type { Chapter, TourStep } from '../app/tourPlan.ts';
import { PROTO_TOUR } from './tourSteps.ts';
import { LABELS, ONE_THING } from './welcomeWords.ts';

type Words = readonly [id: string, text: string];

const onBoard = ([id, text]: Words): TourStep => ({
  id,
  el: '[data-p="canvas"]',
  column: 'canvas',
  prefer: 'right',
  text,
});
const onInput = ([id, text]: Words): TourStep => ({ id, el: '#mcInput', prefer: 'left', text });
const onBar = ([id, text]: Words): TourStep => ({ id, el: '#pr-preview .pv-bar', prefer: 'bottom', text });
// a React preview's controls show above it once a build has asked for one, and the bar stands in until then
const onControls = ([id, text]: Words): TourStep => ({
  id,
  el: '#pr-preview .pv-knobs',
  fallback: '#pr-preview .pv-bar',
  prefer: 'bottom',
  when: c => c.controls,
  text,
});

const BOARD: readonly TourStep[] = (
  [
    [
      'board-what',
      'Say what it’s for and who uses it, in a note. Then add a screen or two. I’m best at components, single screens and short flows.',
    ],
    ['board-words', 'I read your cards as words, so write the real labels and copy. I use them as they are.'],
    [
      'board-pictures',
      `Sketches, images and wireframe screens reach me as pictures, ${MAX_PICTURES} at most. Keep a wireframe screen in view when you ask, or I get its layout and no picture.`,
    ],
    [
      'board-near',
      'Where a card sits doesn’t reach a build, nor does its colour. Put what belongs together in a section, or join it with a wire.',
    ],
    [
      'board-options',
      'Two ideas for one thing? Name them “Sign in · option A” and “Sign in · option B”. Select one, or I’ll ask which. Ask for both to switch between them.',
    ],
    ['board-label', `${LABELS} Without one, I may build something you only meant as inspiration.`],
    [
      'board-rules',
      'The rules and design cards hold what every build must follow. They win over the repo’s own files. Tag a note or a Doc #ignore to keep it out of builds.',
    ],
  ] as const
).map(onBoard);

const ASKING: readonly TourStep[] = [
  onBoard([
    'ask-select',
    'Select what matters before you ask. A build gets what’s selected, with what’s inside a selected section. With nothing selected, it gets the whole board.',
  ]),
  {
    id: 'ask-strip',
    el: '#mcSees',
    text: 'This strip shows what goes with your next message. Press × to leave something out, or + Add to bring something in.',
  },
  onInput(['ask-one', `${ONE_THING} Go screen by screen, and look at each result before you ask for the next.`]),
  {
    id: 'ask-first',
    el: '#mcList',
    text: 'Before a first build I sum up what I understood and ask about anything vague. Put me right there. It’s quicker than a second build.',
  },
  {
    id: 'ask-fit',
    el: '#mcList',
    text: 'When the board is too big to read whole, the build says what it left out. Select these cards picks those cards, so you can ask again with only them.',
  },
  onInput([
    'ask-vibe',
    'Got a feeling, not a spec? Type /vibe and what to make. I read the pictures, colours, songs and sketches, and the notes close beside them, or only what’s selected. Keep the look saves the result as a design.',
  ]),
];

const PREVIEW: readonly TourStep[] = [
  onBar([
    'prev-size',
    'Phone, Tablet and Desktop set the width, or drag the edge to any width. Open in browser opens it in your own web browser.',
  ]),
  onBar([
    'prev-point',
    'Press Point, then click something in the preview. It goes into your message, so “make this bigger” is all you need to say.',
  ]),
  onBar([
    'prev-camera',
    'The camera puts a picture of the preview on the board. Click that card later to see that version again. It needs everything committed, and offers to do that first.',
  ]),
  onControls([
    'prev-controls',
    'Want to try a colour, a size or some text yourself? Ask me for a control and it shows above the preview. Keep these values saves what you set, and Reset puts it back.',
  ]),
  onControls([
    'prev-states',
    'Ask for a control to show a state too, such as an error or an empty list. The preview then holds only what its users would see.',
  ]),
  {
    id: 'prev-errors',
    el: '#pr-preview .pv-log',
    fallback: '#pr-preview',
    prefer: 'left',
    text: 'Errors show under the preview. When a build leaves some, Fix the errors in the chat sends them back to me.',
  },
];

const BUILD: readonly TourStep[] = [
  {
    id: 'after-block',
    el: '#mcList',
    text: 'Each build leaves a block here: the cards I read, how much of my reading room they took and the files I changed. One build runs at a time.',
  },
  {
    id: 'after-buttons',
    el: '#mcList',
    text: 'Under the newest build, Undo this build puts everything back as it was before it, and Explain the code tells you how it works. Older builds don’t have them.',
  },
  {
    id: 'after-code',
    el: '[data-p="code"]',
    column: 'code',
    prefer: 'left',
    // Values is React's: a plain HTML prototype has no controls to list
    text: c =>
      `A dot marks each file my last build changed, and above a file are the cards it came from. Check there that I read the right ones.${c.controls ? ' Values lists the controls.' : ''}`,
  },
  {
    id: 'after-git',
    el: '#prGit',
    prefer: 'left',
    text: 'Commit a build you like before you ask for the next, so there’s a version to come back to. When the repo is on GitHub, Push or Pull lights up beside it when it’s the next step.',
  },
];

/** /learn's chapters on a screens prototype, in the order its list shows them. */
export const SCREENS_CHAPTERS: readonly Chapter[] = [
  { word: 'look', name: 'Look around', steps: PROTO_TOUR },
  { word: 'board', name: 'What to put on the board', steps: BOARD },
  { word: 'asking', name: 'Asking', steps: ASKING },
  { word: 'preview', name: 'The preview', built: true, steps: PREVIEW },
  { word: 'build', name: 'After a build', built: true, steps: BUILD },
];
