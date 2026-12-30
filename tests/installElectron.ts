// install.sh runs Fenmyr on the Electron its package.json pins, by major version (#876). The system's Electron is used
// only when it is that major version, under its versioned name (electron45) or as plain electron; otherwise Fenmyr gets
// a copy of its own from npm, and a copy of another version is replaced. An update reads the version after it pulls, so
// a pull that moves Fenmyr to a newer Electron gets that one. The private copy's folder is a project of its own, since npm
// in a folder with no package.json installs into a folder above it, such as npm's global packages, and removes what it
// finds there. The real script runs against a bare repo standing in for
// GitHub, with Electron, npm and pacman replaced by programs that only report what they were asked.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { ROOT } from './support/launch.ts';
import { makeRepo } from './support/updateRepo.ts';

const c = checks();
const r = makeRepo();
const home = path.join(r.tmp, 'home');
const bin = path.join(r.tmp, 'bin');
const npmLog = path.join(r.tmp, 'npm.log');
const lib = path.join(home, '.local/lib/fenmyr');
const privateCopy = path.join(lib, 'electron/node_modules/electron');
fs.mkdirSync(home);
fs.mkdirSync(bin);

const program = (name: string, body: string) =>
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
// an Electron on the PATH that says it is this version
const electronAt = (name: string, version: string) => program(name, `[ "$1" = --version ] && echo v${version}\nexit 0`);
// npm logs what it is asked, and an install of electron@x leaves a copy of x where npm would
program(
  'npm',
  `echo "$*" >> "${npmLog}"
case "$*" in install*electron@*)
  # npm in a folder with no package.json would install into one above it, as real npm does
  [ -f package.json ] || { echo "npm: no package.json in $PWD" >&2; exit 1; }
  v="$(printf '%s' "$*" | sed 's/.*electron@//')"
  mkdir -p node_modules/electron/dist
  printf '{ "version": "%s" }\\n' "$v" > node_modules/electron/package.json
  printf '#!/bin/sh\\nexit 0\\n' > node_modules/electron/dist/electron
  chmod +x node_modules/electron/dist/electron;;
esac
exit 0`,
);
program('pacman', 'exit 1');

const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(r.repo, file)), { recursive: true });
  fs.writeFileSync(path.join(r.repo, file), text);
};
const pin = (version: string) => {
  put('package.json', JSON.stringify({ version: '1.0.0', devDependencies: { electron: version } }));
  r.git('add', '-A');
  r.git('commit', '-qm', `electron ${version}`);
  r.git('push', '-q');
};
fs.copyFileSync(path.join(ROOT, 'install.sh'), path.join(r.repo, 'install.sh'));
fs.chmodSync(path.join(r.repo, 'install.sh'), 0o755);
for (const file of [
  'LICENSE',
  'NOTICE',
  'THIRD-PARTY-NOTICES.md',
  'dist/main.cjs',
  'web/index.html',
  'assets/icon.png',
  'packaging/fenmyr.desktop',
])
  put(file, 'x\n');
pin('45.6.1');

// only the stand-ins and what the script itself needs, so no Electron or pacman of this machine's is found
const tools = [
  'bash',
  'sh',
  'git',
  'node',
  'sed',
  'head',
  'grep',
  'cp',
  'rm',
  'mv',
  'mkdir',
  'chmod',
  'cat',
  'dirname',
  'printf',
  'uname',
  'seq',
  'pkill',
  'pgrep',
  'ps',
  'sleep',
  'tr',
  'cut',
  'env',
];
const sysBin = path.join(r.tmp, 'sysbin');
fs.mkdirSync(sysBin);
for (const tool of tools) {
  const where = spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).stdout.trim();
  if (where.startsWith('/')) fs.symlinkSync(where, path.join(sysBin, tool));
}

const install = (...args: string[]) => {
  fs.rmSync(npmLog, { force: true });
  const run = spawnSync('bash', [path.join(r.repo, 'install.sh'), '--no-open', '--yes', ...args], {
    env: { HOME: home, PATH: `${bin}:${sysBin}`, XDG_DATA_HOME: path.join(home, '.local/share') },
    encoding: 'utf8',
  });
  if (run.status !== 0) throw new Error(`install.sh failed: ${run.stdout}\n${run.stderr}`);
  return run.stdout;
};
const recorded = () => {
  const json: unknown = JSON.parse(fs.readFileSync(path.join(lib, 'app/install.json'), 'utf8'));
  return json && typeof json === 'object' && 'electron' in json ? json.electron : undefined;
};
const launcher = () => fs.readFileSync(path.join(home, '.local/bin/fenmyr'), 'utf8');
const npmInstalls = () =>
  fs.existsSync(npmLog)
    ? fs
        .readFileSync(npmLog, 'utf8')
        .split('\n')
        .filter(line => line.startsWith('install'))
    : [];
const reset = () => {
  for (const name of fs.readdirSync(bin)) if (name.startsWith('electron')) fs.rmSync(path.join(bin, name));
  fs.rmSync(path.join(lib, 'electron'), { recursive: true, force: true });
};
const expectEq = (got: unknown, want: unknown, what: string) => {
  if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
};

await c.check('a system Electron of the version Fenmyr needs is used, with nothing downloaded', async () => {
  reset();
  electronAt('electron', '45.2.0');
  install();
  expectEq(recorded(), path.join(bin, 'electron'), 'install.json records');
  if (!launcher().includes(`exec "${path.join(bin, 'electron')}"`))
    throw new Error(`the launcher runs another: ${launcher()}`);
  expectEq(npmInstalls().length, 0, 'npm installs');
});

await c.check('an older system Electron is passed over for a copy of the pinned version, and says why', async () => {
  reset();
  electronAt('electron', '44.11.2');
  const out = install();
  expectEq(recorded(), path.join(privateCopy, 'dist/electron'), 'install.json records');
  if (!launcher().includes(path.join(privateCopy, 'dist/electron')))
    throw new Error(`the launcher runs another: ${launcher()}`);
  expectEq(npmInstalls().join(';'), 'install --no-audit --no-fund --loglevel=error electron@45.6.1', 'npm installs');
  if (!/version 44, and Fenmyr needs 45/.test(out)) throw new Error(`it doesn't say why: ${out}`);
});

await c.check('a versioned system Electron (electron45) wins over a plain electron of another version', async () => {
  reset();
  electronAt('electron', '44.11.2');
  electronAt('electron45', '45.0.1');
  install();
  expectEq(recorded(), path.join(bin, 'electron45'), 'install.json records');
  expectEq(npmInstalls().length, 0, 'npm installs');
});

await c.check('a copy of its own at the pinned version is kept, and one of another version is replaced', async () => {
  reset();
  install();
  expectEq(npmInstalls().length, 1, 'the first install downloads it once');
  install();
  expectEq(npmInstalls().length, 0, 'a second install with the same pin downloads nothing');
  fs.writeFileSync(path.join(privateCopy, 'package.json'), '{ "version": "44.9.1" }\n');
  install();
  expectEq(
    npmInstalls().join(';'),
    'install --no-audit --no-fund --loglevel=error electron@45.6.1',
    'an old copy is replaced',
  );
});

await c.check('an update reads the version it pulled, not the one it had', async () => {
  reset();
  electronAt('electron', '45.2.0');
  install();
  expectEq(recorded(), path.join(bin, 'electron'), 'before the update, the system Electron');
  // main moves to Electron 46, and the clone gets it only by the update's pull
  const other = path.join(r.tmp, 'other');
  spawnSync('git', ['clone', '-q', r.origin, other]);
  fs.writeFileSync(
    path.join(other, 'package.json'),
    JSON.stringify({ version: '1.0.0', devDependencies: { electron: '46.0.0' } }),
  );
  spawnSync('git', ['-C', other, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'electron 46']);
  spawnSync('git', ['-C', other, 'push', '-q']);
  install('--update');
  expectEq(recorded(), path.join(privateCopy, 'dist/electron'), 'after the update');
  expectEq(npmInstalls().join(';'), 'install --no-audit --no-fund --loglevel=error electron@46.0.0', 'npm installs');
});

r.remove();
c.done();
