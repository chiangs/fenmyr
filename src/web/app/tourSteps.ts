import type { Lack } from '../myra/canThink.ts';
import type { TourStep } from './tourPlan.ts';

function myraSays(lacks: Lack | null): string {
  switch (lacks) {
    case null:
      return "And that's me! Press M or click me to chat. Ask me to sort notes, plan a project or build screens. Type / to see what else I can do.";
    case 'thinkingOff':
      return "And that's me! Without thinking I can tidy notes, set timers, find things and add templates. Type / to see how. Turn on my thinking in Settings → Myra and I can plan and build too.";
    case 'noClaude':
      return "And that's me! I can't find Claude Code yet, so for now I can tidy notes, set timers, find things and add templates. Type / to see how. Connect it in Settings → Connections and I can plan and build too.";
    default: {
      const unhandled: never = lacks;
      return unhandled;
    }
  }
}

// the core tour: the tools, wires, Unsorted, your boards, Myra and Settings, in about a minute. Some steps you try for
// real and she notices.
export const TOUR: readonly TourStep[] = [
  {
    id: 'tools',
    el: '#tools',
    prefer: 'left',
    text: 'These are your tools, in four groups: writing, structure, media and drawing. Pick one, then click the board. Hover a tool for its name and key.',
    try: { text: 'Try it: add a note, or double-click the board.', done: (from, now) => now.cards > from.cards },
  },
  {
    id: 'connect',
    // the newest card's dot, which the tour shows while this step is on (web/style.css), else any card in sight
    el: '#cards .card:last-child .knob',
    fallback: '#cards .card',
    prefer: 'right',
    text: "Drag from the dot on a card's edge to another card to join them with a wire. Wires follow the cards when you move them.",
    try: {
      text: 'Try it: wire two cards together.',
      ready: now => now.cards >= 2,
      done: (from, now) => now.wires > from.wires,
    },
  },
  {
    id: 'capture',
    el: '#tray',
    also: '.rail [data-rail="tray"]',
    fallback: null,
    prefer: 'left',
    text: 'Got an idea mid-thought? Press ⌘K, type it and press Enter. It goes to Unsorted and you keep your place. Drag it onto the board when it finds a home.',
    try: { text: 'Try it: press ⌘K and jot something down.', done: (from, now) => now.tray > from.tray },
  },
  {
    id: 'boards',
    el: '#side .box',
    // a prototype board folds the column into a rail, whose first button opens the boards
    also: '#rail [data-rail="boards"]',
    prefer: 'right',
    folded: 'The side is folded, so your boards are behind this button.',
    text: 'Your boards live here, inside projects and folders. + Project starts a new one. Right-click a board or a folder to rename, move or delete it.',
  },
  {
    id: 'myra',
    el: '#mPill',
    // on a prototype board she is docked in the chat column, and her pill is hidden
    when: c => !c.proto,
    prefer: 'top',
    // without thinking she promises only what works without it, and says where to put right what's missing
    text: c => myraSays(c.lacks),
    // the step after closes the chat again
    try: { text: 'Try it: press M.', done: (from, now) => now.chat && !from.chat },
  },
  {
    id: 'settings',
    el: '#gearBtn',
    // folded into the rail with the boards, and found there
    also: '#rail [data-rail="boards"]',
    prefer: 'right',
    folded: 'The side is folded, so Settings is behind this button.',
    text: 'Settings has everything from setup. Layout switches panels and tools on and off. Take the tour again from About. Have fun! ✦',
  },
];
