// Runs every test that starts no window, on Windows, and holds the result to tools/windows-fails.json, the ones known to
// fail there with why. It fails when another one does, and when one on the list passes, so the list only gets shorter.
//   node tools/windows-tests.ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const JOBS = '4';

const list: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/windows-fails.json'), 'utf8'));
const known = new Map<string, string>();
for (const [why, files] of Object.entries(list ?? {}))
  for (const file of Array.isArray(files) ? files : []) if (typeof file === 'string') known.set(file, why);

// nothing has changed since HEAD, so --with-node leaves only the tests that start no window
const args = ['tools/run-tests.ts', '--affected', 'HEAD', '--with-node', '--jobs', JOBS];
const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
let said = '';
child.stdout.on('data', (d: Buffer) => {
  process.stdout.write(d);
  said += d.toString('utf8');
});
await new Promise(done => child.on('close', done));

const ended = new Map([...said.matchAll(/^(tests\/\S+\.ts) (passed|failed)\b/gm)].map(m => [m[1] ?? '', m[2]]));
const failed = [...ended].filter(([, how]) => how === 'failed').map(([file]) => file);
const problems = [
  ...failed.filter(f => !known.has(f)).map(f => `${f} fails on Windows and isn't in tools/windows-fails.json`),
  ...[...known.keys()]
    .filter(f => !failed.includes(f))
    .map(f => `${f} ${ended.has(f) ? 'passes' : "didn't run"}, so take it out of tools/windows-fails.json`),
];
if (!ended.size) problems.push('no test ran');
console.log(`\n${ended.size} tests, ${failed.length} failed, ${known.size} known to.`);
for (const p of problems) console.log(process.env.GITHUB_ACTIONS === 'true' ? `::error::${p}` : p);
process.exitCode = problems.length ? 1 : 0;
