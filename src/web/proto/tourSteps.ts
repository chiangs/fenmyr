import type { Proto } from '../../shared/repos.ts';
import type { TourStep } from '../app/tourPlan.ts';
import type { Lack } from '../myra/canThink.ts';
import { MAIN_PATH, ONE_THING } from './welcomeWords.ts';

const READS = 'The strip above shows what I’ll read.';

// without thinking she can't build, so the step says what's missing and where to put it right
function askHere(ask: string, lacks: Lack | null): string {
  switch (lacks) {
    case null:
      return ask;
    case 'thinkingOff':
      return `${ask} My thinking is off, so turn it on in Settings → Myra before you ask.`;
    case 'noClaude':
      return `${ask} I can’t find Claude Code yet, so connect it in Settings → Connections before you ask.`;
    default: {
      const unhandled: never = lacks;
      return unhandled;
    }
  }
}

const GIT =
  'Nothing is committed until you press Commit. Push or Pull lights up there when it’s the next step. Undo this build, in the chat, takes back the newest build ✦ Type /learn to go deeper.';

// A screens prototype's own tour: each pane and the git bar, named once in the app's words, in about half a minute.
export const PROTO_TOUR: readonly TourStep[] = [
  {
    id: 'board',
    el: '[data-p="canvas"]',
    column: 'canvas',
    prefer: 'right',
    text: 'This board is what I build from. Put a description, screens and pictures here. The rules and design cards hold what every build must follow.',
  },
  {
    id: 'chat',
    el: '#mcInput',
    prefer: 'left',
    text: c => askHere(`${ONE_THING} ${READS} My note on the board says what I see and what I don’t.`, c.lacks),
  },
  {
    id: 'preview',
    el: '#pr-preview .pv-bar',
    prefer: 'bottom',
    text: 'What I build runs here. Switch between Phone, Tablet and Desktop, or drag the edge. Point lets you click something to show me what you mean, and the camera puts a picture of it on the board.',
  },
  {
    id: 'code',
    el: '[data-p="code"]',
    column: 'code',
    prefer: 'left',
    text: c =>
      `Every file I write is here, with a dot on the ones my last build changed.${c.controls ? ' Values lists the controls I made for you.' : ''}`,
  },
  { id: 'git', el: '#prGit', prefer: 'left', text: GIT },
];

// A process prototype's own tour. Its views are inside the preview's frame, where the ring can't reach, so the words name
// their tabs. It has no Point, and its code column starts folded with nothing in it to shape the process by, so neither
// is in the words.
export const PROCESS_TOUR: readonly TourStep[] = [
  {
    id: 'process-board',
    el: '[data-p="canvas"]',
    column: 'canvas',
    prefer: 'right',
    text: 'This board is what I build from. One note is one step, in a section named for whoever does it. Flow wires join the steps, and the rules card holds the rules.',
  },
  {
    id: 'process-chat',
    el: '#mcInput',
    prefer: 'left',
    text: c => askHere(`${MAIN_PATH} ${READS}`, c.lacks),
  },
  {
    id: 'process-preview',
    el: '#pr-preview',
    prefer: 'left',
    text: 'Once it’s built, the process runs here. Walk through follows one case and Cases checks them all. Simulate tries many. Time, Roles and Spec show the rest.',
  },
  {
    id: 'process-try',
    el: '#pr-preview',
    prefer: 'left',
    text: 'Try a change, beside the tabs on Cases, Time, Simulate and Roles, shows what a change would do before you ask me for it. It needs no build.',
  },
  {
    id: 'process-bar',
    el: '#pr-preview .pv-bar',
    prefer: 'bottom',
    text: 'Compare with sets an earlier version against this one, case by case. Put spec on board writes the whole process out as a Doc.',
  },
  { id: 'process-git', el: '#prGit', prefer: 'left', text: GIT },
];

/** The tour of a prototype board, by what it makes. */
export const protoTourFor = (kind: Proto['kind']) => (kind === 'process' ? PROCESS_TOUR : PROTO_TOUR);
