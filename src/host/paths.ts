import os from 'node:os';
import path from 'node:path';

const xdg = (v: string, fallback: string) => process.env[v] || path.join(os.homedir(), fallback);
const support = path.join(xdg('XDG_DATA_HOME', '.local/share'), 'fenmyr');

export default {
  support,
  boardsDir: path.join(support, 'boards'),
  mediaDir: path.join(support, 'media'),
  // this computer's part of each board whose home is a linked project's repo (src/shared/herePart.ts)
  hereDir: path.join(support, 'here'),
  vaultsFile: path.join(support, 'vaults.json'),
  templatesDir: path.join(support, 'templates'),
  // boards and templates as they were before their pictures moved to files (src/host/oldPictures.ts)
  originalsDir: path.join(support, 'originals'),
  // a linked repo's boards not committed yet, held here while git resets its fenmyr/ folder (src/host/aside.ts)
  asideDir: path.join(support, 'aside'),
  usageFile: path.join(support, 'usage.json'),
  // the window Claude Code last reported for its default model: per computer, never part of a board or the settings
  defaultWindowFile: path.join(support, 'default-window.json'),
  foldersFile: path.join(support, 'folders.json'),
  // how far this computer has read each linked repo's boards (repoReadAt.ts): its own, never in a repo
  repoReadFile: path.join(support, 'repo-read.json'),
  windowFile: path.join(support, 'window.json'),
  pendingDir: path.join(support, 'pending-update'),
  whisperDir: path.join(support, 'whisper'),
  updateLog: path.join(support, 'update.log'),
  // what the host and the page write about what went wrong, for a person to send with a bug report (src/host/log.ts)
  logsDir: path.join(support, 'logs'),
};
