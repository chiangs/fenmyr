// Moving something to the computer's trash. Windows won't move a folder while any program holds a file or a folder in it,
// such as a git that is reading the repo's status, so there it is tried again for about two seconds.
import { unwatch } from './boardWatch.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

/** What moves a file or folder with `move`, trying again on Windows. The platform and the wait are the test's to set. */
export function trashWith(move: (at: string) => Promise<void>, platform = process.platform, wait = pause) {
  return async (at: string) => {
    for (let left = platform === 'win32' ? 7 : 0; ; left--)
      try {
        // a folder this app watches is one it holds
        if (platform === 'win32') unwatch(at);
        return await move(at);
      } catch (e) {
        if (!left) {
          log('not-trashed', thrownFields(e));
          throw e;
        }
        await wait(250);
      }
  };
}
