import fs from 'node:fs';
import os from 'node:os';
import { run } from './util.ts';

const home = os.homedir();
const isExe = (f: string) => {
  try {
    fs.accessSync(f, fs.constants.X_OK);
    return fs.statSync(f).isFile();
  } catch {
    return false;
  }
};

// looked up again when it's missing (at most every 20 seconds, since asking the shell is slow),
// so installing Claude Code while Fenmyr is open just works
let found: string | null = null,
  missingSince = 0,
  looking: Promise<string | null> | null = null;
export async function claudePath(): Promise<string | null> {
  if (found && isExe(found)) return found;
  if (Date.now() - missingSince < 20000) return null;
  looking ??= findClaude()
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
async function findClaude(): Promise<string | null> {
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
  const hit = spots.find(isExe);
  if (hit) return hit;
  // the person's own shell (with their config) knows where else it might be; the time limit is for slow shells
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
