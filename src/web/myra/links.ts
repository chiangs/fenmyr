import type { SayAction } from './say.ts';

/** The step-by-step page for connecting Claude Code. */
export const GUIDE = 'https://github.com/chiangs/fenmyr#connections';

/** The web demo's way to the desktop app, and the buttons under her lines there. */
export const getApp = () => Fenmyr.openURL(Fenmyr.getURL || 'https://github.com/chiangs/fenmyr/releases/latest');
export const DL: SayAction[] = [
  { label: 'Download Fenmyr ✦', run: getApp },
  { label: 'Keep playing', quiet: true, run: () => {} },
];
