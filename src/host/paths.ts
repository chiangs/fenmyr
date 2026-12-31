import os from 'node:os';
import path from 'node:path';

/** The folder Fenmyr keeps everything in. On Windows it is the one that stays on this computer: the other, which Electron
 *  keeps the page's settings in, can follow a person's account to another and take the boards along. */
export function dataFolder(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string) {
  const windows = platform === 'win32',
    { join } = windows ? path.win32 : path.posix;
  if (env.XDG_DATA_HOME) return join(env.XDG_DATA_HOME, 'fenmyr');
  if (windows) return join(env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'Fenmyr');
  return join(home, '.local/share', 'fenmyr');
}

const support = dataFolder(process.platform, process.env, os.homedir());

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
  // where the Ollama server is, when it isn't at its usual address: per computer
  localServerFile: path.join(support, 'local-server.json'),
  // the version each of Claude's families last answered as, and its window: per computer too
  modelsRanFile: path.join(support, 'models-ran.json'),
  foldersFile: path.join(support, 'folders.json'),
  // how far this computer has read each linked repo's boards (repoReadAt.ts): its own, never in a repo
  repoReadFile: path.join(support, 'repo-read.json'),
  // the repos a project was linked to and hasn't read since (repoReadAt.ts)
  repoAgainFile: path.join(support, 'repo-again.json'),
  windowFile: path.join(support, 'window.json'),
  pendingDir: path.join(support, 'pending-update'),
  whisperDir: path.join(support, 'whisper'),
  updateLog: path.join(support, 'update.log'),
  // the build and the installer of an update that began, until its end is known (src/host/updateEnded.ts)
  updateBegan: path.join(support, 'update-began.json'),
  // what the host and the page write about what went wrong, for a person to send with a bug report (src/host/log.ts)
  logsDir: path.join(support, 'logs'),
};
