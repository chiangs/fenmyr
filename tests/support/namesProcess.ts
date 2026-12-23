import type { Named } from './named.ts';

const APP = 'src/kit/process/App.tsx';
const TYPES = 'src/shared/cardTypes.ts';
const WIRES = 'src/web/selbar/wireBar.ts';
const READS = 'src/host/processPrompt.ts';
const NUMBERS = 'src/host/processNumbers.ts';
const VERSIONS = 'src/web/proto/compareVersions.ts';

/** What the cards on a process prototype name (src/web/proto/learnProcess.ts), for tests/learnNames.ts. */
export const PROCESS_NAMES: readonly Named[] = [
  { name: 'Walk through', file: APP, code: "label: 'Walk through'" },
  { name: 'Cases', file: APP, code: "label: 'Cases'" },
  { name: 'Time', file: APP, code: "label: 'Time'" },
  { name: 'Simulate', file: APP, code: "label: 'Simulate'" },
  { name: 'Roles', file: APP, code: "label: 'Roles'" },
  { name: 'Spec', file: APP, code: "label: 'Spec'" },
  { name: 'Try a change', file: APP, code: '            Try a change\n' },
  { name: 'Compare with', file: 'src/web/proto/compare.ts', code: '<span>Compare with</span>' },
  { name: 'Put spec on board', file: 'src/web/proto/preview.ts', code: '>Put spec on board</button>' },
  { name: 'Commit', file: 'src/web/repo/gitbar.ts', code: 'Commit</button>' },
  { name: 'Push', file: 'src/web/repo/gitbar.ts', code: "'Push to GitHub'" },
  { name: 'Pull', file: 'src/web/repo/gitbar.ts', code: '`Pull $' },
  { name: 'Undo this build', file: 'src/web/proto/buildButtons.ts', code: "label: 'Undo this build'" },
  { name: '/learn', file: 'src/web/myra/greet.ts', code: "cmd: 'learn'" },
  { name: 'note', file: TYPES, code: "label: 'Note'" },
  { name: 'Label', file: TYPES, code: "const LABEL = { key: 'label', name: 'Label' }" },
  { name: 'Title', file: TYPES, code: "const TITLE = { key: 'title', name: 'Title'" },
  { name: 'Body', file: TYPES, code: "{ key: 'body', name: 'Body'" },
  { name: 'section', file: TYPES, code: "section: { label: 'Section'" },
  { name: 'Doc', file: TYPES, code: "doc: { label: 'Doc'" },
  { name: 'Flow wire', file: WIRES, code: "['flow', 'Flow', 'goes next']" },
  { name: 'Hierarchy wire', file: WIRES, code: "['hierarchy', 'Hierarchy', 'is part of']" },
  { name: 'dashed wire', file: WIRES, code: 'Dashed wire: an optional or maybe path' },
  { name: 'Start', file: READS, code: 'A note titled Start is' },
  { name: 'End, Finish, Finished or Done', file: READS, code: 'A note titled End, Finish, Finished or Done is an end' },
  { name: 'over £1,000', file: READS, code: '"over £1,000"' },
  { name: 'rules card', file: 'src/host/prompts.ts', code: "this prototype's rules card, holds the rules" },
  { name: 'Messages', file: READS, code: 'A note or doc called Messages' },
  { name: '{amount}', file: READS, code: 'such as {amount}' },
  { name: '6 ideas a week', file: NUMBERS, code: '"6 ideas a week" is "volume"' },
  { name: 'Sent back, 35%', file: NUMBERS, code: '("Sent back, 35%"' },
  { name: 'round the clock', file: NUMBERS, code: '("round the clock"' },
  { name: 'mornings only', file: NUMBERS, code: '"part-time, mornings only"' },
  { name: 'Takes a day', file: NUMBERS, code: '"Takes a day" and' },
  { name: '2 hours of work', file: NUMBERS, code: '"2 hours of work"' },
  { name: 'waits two days for the supplier', file: NUMBERS, code: '"Waits two days for the supplier" is' },
  { name: 'handles 3 a week', file: NUMBERS, code: '("handles 3 a week"' },
  { name: 'Legal has 2 people', file: NUMBERS, code: '("Legal has 2 people"' },
  { name: 'every 4 weeks, up to 10', file: NUMBERS, code: '("every 4 weeks, up to 10 ideas"' },
  { name: 'Add your own case', file: 'src/kit/process/views/OwnCases.tsx', code: '          Add your own case\n' },
  { name: 'Update', file: 'src/web/proto/kitOffer.ts', code: '>Update</button>' },
  { name: 'Run anyway', file: 'src/kit/process/views/ReadBack.tsx', code: '          Run anyway\n' },
  { name: 'Run with the guess', file: 'src/kit/process/views/WorkAsk.tsx', code: '          Run with the guess\n' },
  { name: 'What this assumes', file: 'src/kit/process/views/SimAssumes.tsx', code: 'aria-label="What this assumes"' },
  {
    name: 'Put the guesses on the board',
    file: 'src/kit/process/views/Guesses.tsx',
    code: '        Put the guesses on the board\n',
  },
  { name: 'Waits on board', file: 'src/web/proto/waits.ts', code: '>Waits on board</button>' },
  {
    name: 'Put these on the board',
    file: 'src/kit/process/views/TryPanel.tsx',
    code: '            Put these on the board\n',
  },
  { name: 'the last build', file: VERSIONS, code: "label: 'Before the last build'" },
  { name: 'the last commit', file: VERSIONS, code: "label: 'Last commit'" },
  { name: 'a capture', file: VERSIONS, code: 'return `Capture, ' },
];
