import path from 'node:path';
import { standIn } from './standIn.ts';

/** Makes `home` this process's home and data folder, with a Claude Code in it that runs `script` (CommonJS). Call it
 *  before the host modules load: they read the home folder as they do. */
export function claudeStandIn(home: string, script: string) {
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  process.env.XDG_DATA_HOME = home;
  standIn(path.join(home, '.local', 'bin'), 'claude', 'node', script);
}
