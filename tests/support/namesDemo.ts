import type { Named } from './named.ts';

const PAGE = 'web/index.html';
const APP = 'src/kit/process/App.tsx';
const TYPES = 'src/shared/cardTypes.ts';
const GREET = 'src/web/myra/greet.ts';
const GIT = 'src/web/repo/gitbar.ts';
const PREVIEW = 'src/web/proto/preview.ts';
const BUILD_BUTTONS = 'src/web/proto/buildButtons.ts';
const KNOBS = 'src/web/proto/knobs.ts';
const READS = 'src/host/processPrompt.ts';
const TOOLS = 'src/web/ui/toolbarTable.ts';
const FRAMEWORKS = 'src/web/content/frameworks.ts';

/** What the boards of the demo project name (web/demo/boards/), for tests/demoNames.ts: the tools, buttons, views, templates,
 *  slash commands, shortcuts and menu items a sentence on a board sends a person to, and the words it uses for a card or a
 *  part of one. "Add the demo project" is Home's button and Settings → About's. */
export const DEMO_NAMES: readonly Named[] = [
  // where a person finds things
  { name: 'Unsorted', file: PAGE, code: '<span class="label">Unsorted</span>' },
  { name: 'Home', file: PAGE, code: 'data-tip="Home: all projects"' },
  { name: 'Add the demo project', file: PAGE, code: 'hidden>Add the demo project</button>' },
  {
    name: 'Settings → About → Add the demo project',
    file: PAGE,
    code: 'id="addExample">Add the demo project</button>',
  },
  { name: 'Delete', file: 'src/web/library/rowMenu.ts', code: 'class="danger">Delete</button>' },
  { name: 'selection bar', file: 'tools/shortcuts-doc.ts', code: '## The selection bar' },
  { name: 'Myra’s chat', file: 'src/web/library/homeTiles.ts', code: 'or type /board in Myra’s chat.' },
  { name: 'Myra’s thinking', file: PAGE, code: "<b>Myra's thinking (AI)</b>" },
  { name: 'Prototype this', file: 'src/web/selbar/end.ts', code: '>Prototype this</button>' },
  { name: 'Pull colours', file: 'src/web/canvas/cardMarkup.ts', code: '<span>Pull colours</span>' },
  { name: 'Export as PDF', file: 'src/web/features/export.ts', code: "label: 'Export as PDF'" },

  // templates, shortcuts and slash commands
  { name: 'Templates', file: TOOLS, code: "label: 'Templates'" },
  { name: '⌥T', file: TOOLS, code: "key: '⌥T'" },
  { name: '⌘K', file: 'src/web/input/keymap.ts', code: "keys: '⌘K', does: 'Quick capture'" },
  { name: 'Impact / effort', file: FRAMEWORKS, code: "name: 'Impact / effort'," },
  { name: 'Journey map', file: FRAMEWORKS, code: "name: 'Journey map'," },
  { name: 'How might we', file: FRAMEWORKS, code: "name: 'How might we'," },
  { name: 'Swim lanes', file: 'src/web/features/templateList.ts', code: "['Org chart', 'Flow chart', 'Swim lanes']" },
  { name: '/due', file: GREET, code: "cmd: 'due'" },
  { name: '/timer', file: GREET, code: "cmd: 'timer'" },
  { name: '/vibe', file: GREET, code: "cmd: 'vibe'" },
  { name: '/learn', file: GREET, code: "cmd: 'learn'" },
  { name: '/tour', file: GREET, code: "cmd: 'tour'" },

  // a process prototype's views and buttons, and how it reads the board
  { name: 'Walk through', file: APP, code: "label: 'Walk through'" },
  { name: 'Cases', file: APP, code: "label: 'Cases'" },
  { name: 'Time', file: APP, code: "label: 'Time'" },
  { name: 'Simulate', file: APP, code: "label: 'Simulate'" },
  { name: 'Roles', file: APP, code: "label: 'Roles'" },
  { name: 'Spec', file: APP, code: "label: 'Spec'" },
  { name: 'What this assumes', file: 'src/kit/process/views/SimAssumes.tsx', code: 'aria-label="What this assumes"' },
  { name: 'Try a change', file: APP, code: '            Try a change\n' },
  { name: 'Compare with', file: 'src/web/proto/compare.ts', code: '<span>Compare with</span>' },
  { name: 'Start', file: READS, code: 'A note titled Start is' },
  { name: 'End', file: READS, code: 'A note titled End, Finish, Finished or Done is an end' },
  { name: 'Messages', file: READS, code: 'A note or doc called Messages' },
  { name: 'dashed wire', file: 'src/web/selbar/wireBar.ts', code: 'Dashed wire: an optional or maybe path' },
  {
    name: 'the main path and one decision',
    file: 'src/web/proto/welcomeWords.ts',
    code: 'Start with the main path and one decision',
  },

  // a screen prototype's buttons and the look it keeps
  { name: 'Point', file: PREVIEW, code: '>Point</button>' },
  { name: 'the camera', file: PREVIEW, code: "Icon('camera'" },
  { name: 'Values', file: 'src/web/proto/code.ts', code: "f === VALUES ? 'Values'" },
  { name: 'Keep these values', file: KNOBS, code: '>Keep these values</button>' },
  { name: 'Undo this build', file: BUILD_BUTTONS, code: "label: 'Undo this build'" },
  { name: 'Commit', file: GIT, code: 'Commit</button>' },
  { name: 'Push', file: GIT, code: "'Push to GitHub'" },
  { name: 'Explain the code', file: BUILD_BUTTONS, code: "label: 'Explain the code'" },
  { name: 'Use these names', file: 'src/web/myra/sketchAsk.ts', code: "label: 'Use these names'" },
  { name: 'Keep the look', file: 'src/web/proto/keepLook.ts', code: "label: 'Keep the look'" },
  { name: 'Design tokens', file: 'src/web/proto/keepLook.ts', code: "const TOKENS_TITLE = 'Design tokens'" },
  { name: '#ignore', file: 'src/shared/ignoreTag.ts', code: "IGNORE_TAG = 'ignore'" },

  // a card and what each part of it is called
  { name: 'note', file: TYPES, code: "label: 'Note'" },
  { name: 'checklist', file: TYPES, code: "label: 'Checklist'" },
  { name: 'Doc', file: TYPES, code: "doc: { label: 'Doc'" },
  { name: 'Link card', file: TYPES, code: "link: { label: 'Link'" },
  { name: 'label', file: TYPES, code: "const LABEL = { key: 'label', name: 'Label' }" },
  { name: 'Due', file: TYPES, code: "const DUE = { key: 'due', name: 'Due' }" },
  { name: 'Rules', file: TYPES, code: "GUIDE_ROLES = ['rules', 'design']" },
  { name: 'Design', file: TYPES, code: "GUIDE_ROLES = ['rules', 'design']" },
];
