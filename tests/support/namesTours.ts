import type { Named } from './named.ts';

const PAGE = 'web/index.html';
const MENU = 'src/web/library/rowMenu.ts';

/** What the core tour names (src/web/app/tourSteps.ts), for tests/learnNames.ts. */
export const TOUR_NAMES: readonly Named[] = [
  { name: 'Unsorted', file: PAGE, code: '<span class="label">Unsorted</span>' },
  { name: '+ Project', file: PAGE, code: '<span class="plus">+</span> Project</button>' },
  { name: 'rename', file: MENU, code: 'data-m="ren">Rename</button>' },
  { name: 'move', file: MENU, code: 'data-m="move">Move to…</button>' },
  { name: 'delete', file: MENU, code: 'class="danger">Delete</button>' },
  { name: 'Settings', file: PAGE, code: 'id="gearBtn" aria-label="Settings"' },
  { name: 'Layout', file: PAGE, code: 'data-tab="layout">Layout</button>' },
  { name: 'Take the tour', file: PAGE, code: 'id="redoTour">Take the tour ✦</button>' },
  { name: 'About', file: PAGE, code: 'data-tab="about">About</button>' },
];

/** What setup names in its sentences (#onboard in web/index.html). Its Settings paths are held by tests/settingsPaths.ts. */
export const SETUP_NAMES: readonly Named[] = [
  { name: 'check again', file: PAGE, code: 'id="recheck">check again</button>' },
  { name: 'Settings (⌘,), the ⚙ next to Fenmyr', file: PAGE, code: 'id="gearBtn" aria-label="Settings"' },
  { name: 'this tour', file: PAGE, code: 'id="redoTour">Take the tour ✦</button>' },
];
