import type { TourStep } from './tourPlan.ts';

// the tour: Myra points at each part; some steps you try for real and she notices
export const TOUR: readonly TourStep[] = [
  {
    id: 'tools',
    el: '#tools',
    prefer: 'left',
    text: 'These are your tools. Pick one, then click the board to place it.',
    try: { text: 'Try it: add a note (or double-click the board).', done: (from, now) => now.cards > from.cards },
  },
  {
    id: 'templates',
    el: '#tools [data-add="tpl"]:not(.tb-over)',
    fallback: '#tools:has([data-add="tpl"].tb-over) #tbMore',
    prefer: 'left',
    text: 'Templates live here: thinking tools you add to a board, starter boards, and a Kanban with columns you can name. Right-click a selection or the board to save your own.',
  },
  {
    id: 'capture',
    el: null,
    text: 'Got an idea mid-thought? Press ⌘K, type it and press Enter. It goes to Unsorted, and you keep your place.',
    try: { text: 'Try it: press ⌘K and jot something down.', done: (from, now) => now.tray > from.tray },
  },
  {
    id: 'unsorted',
    el: '#tray',
    prefer: 'left',
    text: 'Unsorted holds your quick ideas. Drag one onto the board when it finds a home, or ask me to sort them all.',
    // only while an idea shows there: nothing is added to the board for you
    try: {
      text: 'Try it: drag a berry onto the board.',
      ready: now => now.trayShown > 0,
      done: (from, now) => now.tray < from.tray,
    },
  },
  {
    id: 'boards',
    el: '#side .box',
    prefer: 'right',
    text: 'Your boards live here. Group them into projects and folders. Right-click anything to rename, move, duplicate or delete it.',
  },
  {
    id: 'wireframe',
    el: '#tools [data-add="frame"]:not(.tb-over)',
    fallback: '#tools:has([data-add="frame"].tb-over) #tbMore',
    prefer: 'left',
    text: 'Wireframes start here, or with W. Click the board for a phone screen, or drag any size. Select a screen and choose Pieces for nav bars, forms and whole website sections. Things snap into line as you move them.',
    try: { text: 'Try it: press W and drag on the board.', done: (from, now) => now.screens > from.screens },
  },
  {
    id: 'myra',
    el: '#mPill',
    // on a prototype board she is docked in the chat column, and her pill is hidden
    when: c => !c.proto,
    prefer: 'top',
    // without thinking she promises only what works without it
    text: c =>
      c.canThink
        ? "And that's me! Click me to chat. Ask me to sort your notes, plan a project, explore fonts, or build screens and whole landing pages. I'll take you right to whatever I make."
        : "And that's me! Without my thinking I can still tidy notes, set timers, find things and add templates. Type / in my chat to see how.",
  },
  {
    id: 'settings',
    el: '#gearBtn',
    prefer: 'right',
    text: 'Everything from setup lives in Settings, and you can replay this tour there anytime. Have fun! ✦',
  },
];
