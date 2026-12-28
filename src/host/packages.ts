// Packages from npm, for a repo's prototypes to share.
import path from 'node:path';
import { PROTOTYPES } from '../shared/repos.ts';
import { repoRoot } from './prototypes.ts';
import { pathDirs, run, which } from './util.ts';

const PACKAGE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

// npm install into prototypes/, with no install scripts run, after the person said yes to these names.
export async function install(root: string, packages: string[]) {
  const repo = await repoRoot(root);
  const bad = packages.find(p => !PACKAGE.test(p));
  if (!packages.length || bad) throw new Error(`“${bad ?? ''}” isn't a package name npm accepts.`);
  const npm = which('npm', pathDirs());
  if (!npm) throw new Error('npm isn’t installed on this computer. Install Node.js from nodejs.org, then try again.');
  const prefix = path.join(repo, PROTOTYPES);
  const r = await run(
    npm,
    ['install', '--prefix', prefix, '--ignore-scripts', '--no-audit', '--no-fund', '--save', ...packages],
    300,
  );
  if (r.code !== 0) throw new Error(r.err.toString('utf8').trim().split('\n').pop() || 'npm couldn’t install that.');
  return packages;
}
