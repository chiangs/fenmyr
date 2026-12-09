// No module in the renderer does anything when it is imported, so start-up can't depend on the order of main.ts's imports.
// Imports every module in src/web on its own, each in a fresh worker with a page from web/index.html
// (tools/import-check-world.ts), and fails on any error, such as "Cannot access X before initialization" from an import
// cycle, and on any work started at import: a listener, an observer, a timer or frame, a custom element, a storage write,
// a fetch, a global set or the page changed. Each finding names the line that did it and how many modules reach it.
// Work belongs in an init function that src/web/main.ts calls, or in the first call that needs it.
// `--json` prints every module's outcome instead.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Effect, Outcome } from './import-check-world.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const WORLD = path.join(import.meta.dirname, 'import-check-world.ts');
// main.ts is the one module whose import is meant to start the app
const ENTRY = 'src/web/main.ts';
// a module that hangs while loading counts as a failure, not a stalled check
const LIMIT_MS = 20_000;

// Work at import that has to happen then, and why. An entry that matches nothing fails too, so the list stays true.
const ALLOWED: { where: string; what: string; why: string }[] = [
  {
    where: 'src/web/proto/prismManual.ts:',
    what: "sets the global 'Prism'",
    why: 'Prism reads it as it loads, to leave the page alone, so it is set before Prism runs, by an import',
  },
  {
    where: 'node_modules/zod/',
    what: "sets the global '__zod_global",
    why: 'zod keeps its config and its schema registry on globalThis, and starts nothing',
  },
];
const allowed = (e: Effect) => ALLOWED.find(a => e.where.startsWith(a.where) && e.what.startsWith(a.what));

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isEffect = (v: unknown): v is Effect => isRecord(v) && typeof v.what === 'string' && typeof v.where === 'string';
const isOutcome = (v: unknown): v is Outcome =>
  isRecord(v) &&
  typeof v.file === 'string' &&
  Array.isArray(v.effects) &&
  v.effects.every(isEffect) &&
  (v.error === undefined || isEffect(v.error));

function modules(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(d => {
    const rel = `${dir}/${d.name}`;
    if (d.isDirectory()) return modules(rel);
    return d.name.endsWith('.ts') && !d.name.endsWith('.d.ts') && rel !== ENTRY ? [rel] : [];
  });
}

function load(file: string): Promise<Outcome> {
  return new Promise(resolve => {
    const worker = new Worker(WORLD, { workerData: file, stdout: true, stderr: true });
    let outcome: Outcome | undefined;
    const fail = (what: string) => resolve({ file, effects: [], error: { what, where: file } });
    const limit = setTimeout(() => {
      fail(`did not finish loading in ${LIMIT_MS / 1000} s`);
      void worker.terminate();
    }, LIMIT_MS);
    // a module may leave something running in the worker; once it has answered, the worker has done its job
    worker.on('message', (m: unknown) => {
      if (isOutcome(m)) outcome = m;
      void worker.terminate();
    });
    worker.on('error', e => {
      clearTimeout(limit);
      fail(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    });
    worker.on('exit', () => {
      clearTimeout(limit);
      resolve(outcome ?? { file, effects: [], error: { what: 'exited without saying what it did', where: file } });
    });
  });
}

async function loadAll(files: string[]): Promise<Outcome[]> {
  const out: Outcome[] = [];
  let next = 0;
  const lane = async () => {
    while (next < files.length) {
      const file = files[next++];
      if (file) out.push(await load(file));
    }
  };
  // past 16 workers it is no faster: about 8 s on 32 threads, about 28 s on 4 cores
  const lanes = Math.min(os.availableParallelism(), 16);
  await Promise.all(Array.from({ length: lanes }, lane));
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

const started = performance.now();
const outcomes = await loadAll(modules('src/web').sort());
if (process.argv.includes('--json')) {
  console.log(JSON.stringify(outcomes, null, 2));
  process.exit(0);
}

// one line per thing done, however many modules reach it, with the first module imported that reached it
const found = new Map<string, { effect: Effect; files: string[] }>();
const add = (effect: Effect, file?: string) => {
  const key = `${effect.where} ${effect.what}`;
  const seen = found.get(key) ?? { effect, files: [] };
  if (file && !seen.files.includes(file)) seen.files.push(file);
  found.set(key, seen);
};
const used = new Set<(typeof ALLOWED)[number]>();
for (const o of outcomes) {
  if (o.error) add({ where: o.error.where, what: `throws ${o.error.what}` }, o.file);
  for (const e of o.effects) {
    const a = allowed(e);
    if (a) used.add(a);
    else add(e, o.file);
  }
}
for (const a of ALLOWED) {
  if (!used.has(a))
    add({ where: 'tools/import-check.ts', what: `allows "${a.what}" at ${a.where}, which nothing does` });
}

const secs = ((performance.now() - started) / 1000).toFixed(1);
if (found.size === 0) {
  console.log(`import-check: ${outcomes.length} modules import on their own and do nothing (${secs} s)`);
  process.exit(0);
}
const rows = [...found.values()].sort((a, b) => a.effect.where.localeCompare(b.effect.where));
for (const { effect, files } of rows) {
  const others = files.length > 1 ? ` and ${files.length - 1} more` : '';
  const reached = files.length ? ` (importing ${files[0]}${others})` : '';
  console.log(`${effect.where}: ${effect.what}${reached}`);
}
console.log(
  `\nimport-check: ${rows.length} problems in ${outcomes.length} modules (${secs} s). A module must do nothing when it is ` +
    'imported: move the work into an init function that src/web/main.ts calls, or into the first call that needs it.',
);
process.exit(1);
