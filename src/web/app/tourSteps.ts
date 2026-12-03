export type Counts = { cards: number; tray: number; screens: number };
export type TourStep = {
  el: string | null;
  side?: 'top' | 'left' | 'right';
  text: string;
  try?: string;
  done?: (at: Counts, now: Counts) => boolean;
};

// the tour: Myra points at each part; some steps you try for real and she notices
export const TOUR: TourStep[] = [
  {
    el: '#tools',
    side: 'left',
    text: 'These are your tools. Pick one, then click the board to place it.',
    try: 'Try it: add a note (or double-click the board).',
    done: (t, now) => now.cards > t.cards,
  },
  {
    el: '#tools [data-add="tpl"]',
    side: 'left',
    text: 'Templates live here: thinking tools you add to a board, starter boards, and a Kanban with columns you can name. Right-click a selection or the board to save your own.',
  },
  {
    el: null,
    text: 'Got an idea mid-thought? Press ⌘K, type it and press Enter. It goes to Unsorted, and you keep your place.',
    try: 'Try it: press ⌘K and jot something down.',
    done: (t, now) => now.tray > t.tray,
  },
  {
    el: '#tray',
    side: 'left',
    text: 'Unsorted holds your quick ideas. Drag one onto the board when it finds a home, or ask me to sort them all.',
    try: 'Try it: drag a berry onto the board.',
    done: (t, now) => now.tray < t.tray,
  },
  {
    el: '#side .box',
    side: 'right',
    text: 'Your boards live here. Group them into projects and folders. Right-click anything to rename, move, duplicate or delete it.',
  },
  {
    // the Wireframe button, or ··· when the panel has tucked it in there
    el: '#tools [data-add="frame"]:not(.tb-over), #tools:has([data-add="frame"].tb-over) #tbMore',
    side: 'left',
    text: 'Wireframes start here, or with W. Click the board for a phone screen, or drag any size. Select a screen and choose Pieces for nav bars, forms and whole website sections. Things snap into line as you move them.',
    try: 'Try it: press W and drag on the board.',
    done: (t, now) => now.screens > t.screens,
  },
  {
    el: '#mPill',
    side: 'top',
    text: "And that's me! Click me to chat. Ask me to sort your notes, plan a project, explore fonts, or build screens and whole landing pages. I'll take you right to whatever I make.",
  },
  {
    el: '#gearBtn',
    side: 'right',
    text: 'Everything from setup lives in Settings, and you can replay this tour there anytime. Have fun! ✦',
  },
];
