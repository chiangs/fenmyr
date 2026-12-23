import type { Named } from './named.ts';

/** What the cards on a screens prototype name (src/web/proto/learnScreens.ts), for tests/learnNames.ts. */
export const SCREENS_NAMES: readonly Named[] = [
  { name: 'Phone, Tablet and Desktop', file: 'src/web/proto/preview.ts', code: "['phone', 'tablet', 'desktop']" },
  { name: 'Point', file: 'src/web/proto/preview.ts', code: '>Point</button>' },
  { name: 'the camera', file: 'src/web/proto/preview.ts', code: "Icon('camera'" },
  { name: 'Values', file: 'src/web/proto/code.ts', code: "f === VALUES ? 'Values'" },
  { name: 'Commit', file: 'src/web/repo/gitbar.ts', code: 'Commit</button>' },
  { name: 'Push', file: 'src/web/repo/gitbar.ts', code: "'Push to GitHub'" },
  { name: 'Pull', file: 'src/web/repo/gitbar.ts', code: '`Pull $' },
  { name: 'Undo this build', file: 'src/web/proto/buildButtons.ts', code: "label: 'Undo this build'" },
  { name: '/learn', file: 'src/web/myra/greet.ts', code: "cmd: 'learn'" },
];
