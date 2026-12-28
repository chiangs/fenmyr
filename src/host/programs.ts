// Where programs are looked for, and how one is started and stopped, on each system. Nothing here touches the system: each
// function takes the machine it answers for, so Windows' answers are tested on any computer. util.ts does the rest.
import path from 'node:path';

export type Machine = { platform: NodeJS.Platform; env: NodeJS.ProcessEnv; home: string };

const PATHEXT = '.COM;.EXE;.BAT;.CMD';

// Windows ignores the case of a variable's name and usually says `Path`, but a copy of process.env doesn't ignore it
const read = (env: NodeJS.ProcessEnv, name: string) =>
  env[name] ?? Object.entries(env).find(([k]) => k.toUpperCase() === name.toUpperCase())?.[1];

/** The folders PATH names. Windows' often ends in `;`, and an empty folder there would mean the one Fenmyr runs in. */
export const pathEntries = ({ platform, env }: Machine) =>
  platform === 'win32'
    ? (read(env, 'PATH') ?? '').split(path.win32.delimiter).filter(Boolean)
    : (env.PATH || '').split(path.posix.delimiter);

/** The files that would be the program `name`, in the order they are tried. On Windows only a name with an ending can be
 *  started, and npm's folder also holds an `npm` with none, so that one is never named. */
export function candidates(name: string, dirs: readonly string[], { platform, env }: Machine): string[] {
  if (platform !== 'win32') return dirs.map(d => path.posix.join(d, name));
  const endings = (read(env, 'PATHEXT') || PATHEXT).toLowerCase().split(';').filter(Boolean);
  const names = endings.some(e => name.toLowerCase().endsWith(e)) ? [name] : endings.map(e => name + e);
  return dirs.flatMap(d => names.map(n => path.win32.join(d, n)));
}

/** Where programs are looked for. An app opened from the desktop gets a short PATH, and one opened before a program was
 *  installed gets an old one, so the usual install spots are added. */
export function programDirs(machine: Machine): string[] {
  const { platform, env, home } = machine;
  if (platform !== 'win32')
    return [...pathEntries(machine), `${home}/.local/bin`, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'].filter(
      Boolean,
    );
  const under = (name: string, ...folders: string[]) => {
    const base = read(env, name);
    return folders.flatMap(f => (base ? [path.win32.join(base, f)] : []));
  };
  return [
    ...pathEntries(machine),
    path.win32.join(home, '.local\\bin'),
    ...under('LOCALAPPDATA', 'Programs\\Fenmyr-node', 'Programs\\Git\\cmd'),
    ...under('ProgramFiles', 'Git\\cmd', 'nodejs', 'GitHub CLI'),
    ...under('LOCALAPPDATA', 'Microsoft\\WinGet\\Links'),
    // whisper.cpp comes from Scoop, which puts what it installs here
    path.win32.join(home, 'scoop\\shims'),
  ];
}

/** What a program gets as its environment: this one's, with every folder above on its PATH, under that one name. */
export function programEnv(machine: Machine): NodeJS.ProcessEnv {
  const { platform, env } = machine;
  if (platform !== 'win32') return { ...env, PATH: programDirs(machine).join(path.posix.delimiter) };
  const rest = Object.entries(env).filter(([k]) => k.toUpperCase() !== 'PATH');
  return { ...Object.fromEntries(rest), PATH: programDirs(machine).join(path.win32.delimiter) };
}

/** A program is its own process group, so one signal reaches what it started in turn (an MCP server, an npm script) and
 *  not just the program itself. Windows has no such groups, and there a detached program would open a console window. */
export const startOptions = (platform: NodeJS.Platform) =>
  platform === 'win32' ? { windowsHide: true } : { detached: true };

/** Windows' own command to end programs and all that they started. It is named by its full path, since a bare name is
 *  looked for in the current folder first. */
export const taskkill = (pids: readonly number[], env: NodeJS.ProcessEnv) => ({
  file: path.win32.join(read(env, 'SystemRoot') || 'C:\\Windows', 'System32\\taskkill.exe'),
  args: [...pids.flatMap(pid => ['/PID', String(pid)]), '/T', '/F'],
});
