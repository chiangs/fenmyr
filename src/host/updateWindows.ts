import path from 'node:path';
import { powershell } from './winFonts.ts';

/** How Update now starts install.ps1: moving to the release `to`, or with none getting the newest Fenmyr. Not detached,
 *  since PowerShell with no console ends at once with code 0 and does nothing. Windows then ends it with Fenmyr. Once
 *  it has the new version it hands over to a second PowerShell, which goes on; quitting before that ends the update with
 *  nothing installed. It starts in the clone, because Windows won't rename a
 *  folder a program was started in, and the installer renames the app's. */
export const windowsInstaller = (clone: string, to: string | null, env: NodeJS.ProcessEnv) => ({
  program: powershell(env),
  args: [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    path.win32.join(clone, 'install.ps1'),
    ...(to ? ['-To', to] : ['-Update']),
  ],
  options: { cwd: clone, windowsHide: true },
});
