// What the host says to the log (log.ts) when something outside a call goes wrong: an error nobody caught, a window
// process that died or stopped answering. Each hook adds a line and changes nothing else about what Electron does.
import { app, type BrowserWindow, crashReporter } from 'electron';
import { appBuild } from './appBuild.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import { win } from './windowState.ts';

// A page that crashes again at once after a reload would loop; the second time within this long it is left as it is
const RELOAD_GAP_MS = 10_000;
let lastReload = 0;

/** Native crashes (the host, the GPU, a page's process) leave a minidump on this computer, in Chromium's Crashpad folder
 *  (`app.getPath('crashDumps')`, ~/.config/Fenmyr/Crashpad on Linux, with the dump under pending/), and nothing is sent
 *  anywhere. It is started before `ready`, as Electron asks. The dump can hold memory, so it stays out of logs/, the
 *  folder a person sends with a report. */
export const startCrashReporter = () => crashReporter.start({ uploadToServer: false });

export function watchHost() {
  const b = appBuild();
  log('start', {
    version: b.version,
    commit: b.short,
    changes: b.changes,
    install: b.install,
    platform: b.platform,
    arch: b.arch,
    electron: b.electron,
    chrome: b.chrome,
  });
  // Not 'uncaughtException': a handler of that name replaces Electron's own, which shows the error to the person and
  // keeps the app running. The monitor is told of the same error first and changes nothing.
  process.on('uncaughtExceptionMonitor', (err, origin) => log('uncaught', { origin, ...thrownFields(err) }));
  // Node's default for a rejection nobody handled is a warning on stderr. A handler of our own ends that, so the same
  // warning is written here.
  process.on('unhandledRejection', reason => {
    log('unhandled-rejection', thrownFields(reason));
    console.error('Unhandled promise rejection:', reason);
  });
  app.on('render-process-gone', (_e, wc, d) => {
    // only the app's own page comes back: a window that exports a picture or a PDF is gone for good, and a page that
    // exited cleanly was told to
    const reload =
      d.reason !== 'clean-exit' &&
      !wc.isDestroyed() &&
      wc === win?.webContents &&
      Date.now() - lastReload > RELOAD_GAP_MS;
    log('render-gone', { reason: d.reason, exitCode: d.exitCode, reloaded: reload });
    if (!reload) return;
    lastReload = Date.now();
    wc.reload();
  });
  app.on('child-process-gone', (_e, d) =>
    log('child-gone', {
      processType: d.type,
      reason: d.reason,
      exitCode: d.exitCode,
      name: d.name,
      serviceName: d.serviceName,
    }),
  );
  // a start with no quit before it is how a crash shows in the log
  app.on('will-quit', () => log('quit'));
}

export function watchWindow(w: BrowserWindow) {
  w.on('unresponsive', () => log('unresponsive'));
  w.on('responsive', () => log('responsive'));
}
