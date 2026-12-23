import type { Named } from './named.ts';

const APP = 'src/kit/process/App.tsx';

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
];
