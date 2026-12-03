import type { TourStep } from '../app/tourPlan.ts';
import type { Lack } from '../myra/canThink.ts';

const ASK =
  "Ask for one thing at a time, like 'build the sign-in screen from my wireframe'. The strip above shows what I'll read. My note on the board says what I see and what I don't.";

// without thinking she can't build, so the step says what's missing and where to put it right
function askHere(lacks: Lack | null): string {
  switch (lacks) {
    case null:
      return ASK;
    case 'thinkingOff':
      return `${ASK} My thinking is off, so turn it on in Settings → Myra before you ask.`;
    case 'noClaude':
      return `${ASK} I can't find Claude Code yet, so connect it in Settings → Connections before you ask.`;
    default: {
      const unhandled: never = lacks;
      return unhandled;
    }
  }
}

// A prototype board's own tour: each pane and the git bar, named once in the app's words, in about half a minute.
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
    text: c => askHere(c.lacks),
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
    text: 'Every file I write is here, with a dot on the ones my last build changed. Values lists the controls I made for you.',
  },
  {
    id: 'git',
    el: '#prGit',
    prefer: 'left',
    text: 'Nothing is committed until you press Commit. When the repo is on GitHub, ··· holds Push and Pull. You can undo each build in one go ✦',
  },
];
