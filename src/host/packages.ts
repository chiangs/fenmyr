// Packages from npm, for a repo's prototypes to share.
import fs from 'node:fs';
import path from 'node:path';
import { PROTOTYPES } from '../shared/repos.ts';
import { repoRoot } from './prototypes.ts';
import { pathDirs, run, which } from './util.ts';

const PACKAGE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

const CANT_START = 'Fenmyr can’t start the npm on this computer. Install Node.js from nodejs.org, then try again.';

/** What to ask of the system when npm is started: whether a file is there, and where a program is. */
export type Ask = { exists: (file: string) => boolean; which: (name: string) => string | null };

type Start = { file: string; lead: string[] };

/** The program to start, and what goes before npm's own arguments, for the first npm in `found` that can be started. Node
 *  refuses to start npm.cmd without a shell, and a shell would read the arguments, so on Windows Node is started with npm's
 *  own script, from beside npm.cmd. A version manager's npm.cmd has no script beside it, and the next npm is tried. An
 *  npm.exe, and npm anywhere else, is started as it is. */
export function npmStart(platform: NodeJS.Platform, found: readonly string[], ask: Ask): Start {
  for (const npm of found) {
    if (platform !== 'win32' || npm.toLowerCase().endsWith('.exe')) return { file: npm, lead: [] };
    const folder = path.win32.dirname(npm),
      script = path.win32.join(folder, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
      beside = path.win32.join(folder, 'node.exe'),
      node = ask.exists(beside) ? beside : ask.which('node');
    if (node && ask.exists(script)) return { file: node, lead: [script] };
  }
  throw new Error(CANT_START);
}

// npm install into prototypes/, with no install scripts run, after the person said yes to these names.
export async function install(root: string, packages: string[]) {
  const repo = await repoRoot(root);
  const bad = packages.find(p => !PACKAGE.test(p));
  if (!packages.length || bad) throw new Error(`“${bad ?? ''}” isn't a package name npm accepts.`);
  const dirs = pathDirs(),
    npms = dirs.flatMap(d => which('npm', [d]) ?? []);
  if (!npms.length)
    throw new Error('npm isn’t installed on this computer. Install Node.js from nodejs.org, then try again.');
  const start = npmStart(process.platform, npms, {
    exists: fs.existsSync,
    which: name => which(name, dirs),
  });
  const prefix = path.join(repo, PROTOTYPES);
  const args = ['install', '--prefix', prefix, '--ignore-scripts', '--no-audit', '--no-fund', '--save', ...packages];
  const r = await run(start.file, [...start.lead, ...args], 300);
  if (r.code !== 0) throw new Error(r.err.toString('utf8').trim().split('\n').pop() || 'npm couldn’t install that.');
  return packages;
}
