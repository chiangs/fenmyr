import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import { run } from './util.ts';

/** What the search reads of the computer, so a test can describe one it isn't running on. */
export type Computer = {
  platform: NodeJS.Platform;
  home: string;
  env: Record<string, string | undefined>;
  isExe: (file: string) => boolean;
};

const isExe = (f: string) => {
  try {
    fs.accessSync(f, fs.constants.X_OK);
    return fs.statSync(f).isFile();
  } catch {
    return false;
  }
};
const here: Computer = { platform: process.platform, home: os.homedir(), env: process.env, isExe };

// looked up again when it's missing (at most every 20 seconds, since asking the shell is slow),
// so installing Claude Code while Fenmyr is open just works
let found: string | null = null,
  missingSince = 0,
  looking: Promise<string | null> | null = null;
export async function claudePath(): Promise<string | null> {
  if (found && isExe(found)) return found;
  if (Date.now() - missingSince < 20000) return null;
  looking ??= findClaude(here, askShell)
    .then(p => {
      found = p;
      missingSince = p ? 0 : Date.now();
      return p;
    })
    .finally(() => {
      looking = null;
    });
  return looking;
}

/** Where Claude Code is. `ask` asks the person's own shell, which Windows has none of. */
export async function findClaude(on: Computer, ask: () => Promise<string | null>): Promise<string | null> {
  if (on.platform === 'win32') return windowsPlaces(on).find(on.isExe) ?? null;
  return unixPlaces(on.home).find(on.isExe) ?? ask();
}

const inside = (dir: string | undefined, ...rest: string[]) => (dir ? [path.win32.join(dir, ...rest)] : []);
// only full paths: a relative one would start whatever has the name in the folder Fenmyr was opened from
const onPath = (on: Computer, name: string) =>
  (on.env.PATH ?? '')
    .split(';')
    .filter(dir => path.win32.isAbsolute(dir))
    .map(dir => path.win32.join(dir, name));

const windowsPlaces = (on: Computer) => [
  ...inside(on.home, '.local', 'bin', 'claude.exe'),
  ...inside(on.home, '.claude', 'local', 'claude.exe'),
  ...inside(on.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'claude.exe'),
  ...onPath(on, 'claude.exe'),
];

/** Why Claude Code can't be started when the only one here is npm's `claude.cmd`, which Node refuses to start without a
 *  shell. Null when that isn't what is wrong. */
export function onlyNpmClaude(on: Computer = here): HostError | null {
  if (on.platform !== 'win32') return null;
  const places = [...inside(on.env.APPDATA, 'npm', 'claude.cmd'), ...onPath(on, 'claude.cmd')];
  if (!places.some(on.isExe)) return null;
  return new HostError(
    'no-claude',
    'I found Claude Code installed with npm, which I can’t start on Windows. Install the native one: in PowerShell, run irm https://claude.ai/install.ps1 | iex, then try again.',
  );
}

function unixPlaces(home: string) {
  const spots = [
    `${home}/.local/bin/claude`,
    `${home}/.claude/local/claude`,
    '/usr/bin/claude',
    '/usr/local/bin/claude',
    '/opt/homebrew/bin/claude',
    `${home}/.npm-global/bin/claude`,
    `${home}/.volta/bin/claude`,
    `${home}/.bun/bin/claude`,
  ];
  try {
    const nvm = `${home}/.nvm/versions/node`;
    spots.push(
      ...fs
        .readdirSync(nvm)
        .sort()
        .reverse()
        .map(v => `${nvm}/${v}/bin/claude`),
    );
    // ignores on purpose: no nvm folder is one place fewer to look in
  } catch {}
  return spots;
}

// the person's own shell (with their config) knows where else it might be; the time limit is for slow shells
async function askShell(): Promise<string | null> {
  const shell = process.env.SHELL || '/bin/bash';
  for (const args of [
    ['-l', '-c', 'command -v claude'],
    ['-l', '-i', '-c', 'command -v claude'],
  ]) {
    const r = await run(shell, args, 6);
    const p = r.out
      .toString('utf8')
      .split('\n')
      .map(s => s.trim())
      .filter(s => s.startsWith('/'))
      .pop();
    if (p && isExe(p)) return p;
  }
  return null;
}
