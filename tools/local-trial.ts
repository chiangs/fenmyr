// The trial of local models (#1227): how well models of different sizes do Myra's two first jobs on a person's own computer,
// rewriting words and small edits to a board. It sends what the app sends, through the app's own client, and keeps every
// answer, so the scoring can change without running a model again.
//
//   node tools/local-trial.ts reference              every task once on Claude. Put right or drop what it fails first
//   node tools/local-trial.ts run --pilot            one model of each class on a few tasks, in minutes
//   node tools/local-trial.ts run --stage 1          every model in the base case: about 4 hours with ten models
//   node tools/local-trial.ts run --stage 2 --best <tag>,<tag>   the variations, on the best model of each class
//   node tools/local-trial.ts pack <folder>          one compressed file of a run's folder, to attach to the issue
//
// The models are listed in tools/local-trial/models.json, or in the file after --models. What a run leaves is in
// local-trial-runs/, which git ignores, in a folder named for its day and stage. A run that is stopped goes on where it was
// when it is started again, and --fresh starts a new one. Nothing is downloaded: a model that isn't there is named.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadHost } from './local-trial/host.ts';
import { startOf } from './local-trial/machine.ts';
import { type Call, pilot, readModels, reference, stage1, stage2 } from './local-trial/matrix.ts';
import { openRaw } from './local-trial/raw.ts';
import { runReference } from './local-trial/reference.ts';
import { installed, runCalls } from './local-trial/runner.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const RUNS = path.join(ROOT, 'local-trial-runs');
const CLAUDE = 'sonnet';

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    stage: { type: 'string' },
    pilot: { type: 'boolean', default: false },
    best: { type: 'string', default: '' },
    models: { type: 'string', default: path.join(import.meta.dirname, 'local-trial', 'models.json') },
    server: { type: 'string', default: '' },
    fresh: { type: 'boolean', default: false },
  },
});
const say = (line: string) => console.log(line);

// the newest folder of a stage, or a new one
function folderFor(stage: string) {
  fs.mkdirSync(RUNS, { recursive: true });
  const day = new Date().toISOString().slice(0, 10),
    mine = new RegExp(`^\\d{4}-\\d\\d-\\d\\d(?:\\.\\d+)?-${stage}$`),
    had = fs
      .readdirSync(RUNS)
      .filter(name => mine.test(name))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
    last = had.at(-1);
  if (last && !o.fresh) return path.join(RUNS, last);
  const today = had.filter(name => name.startsWith(day)).length;
  return path.join(RUNS, `${day}${today ? `.${today + 1}` : ''}-${stage}`);
}

async function make(stage: string, callsOf: (host: Awaited<ReturnType<typeof loadHost>>) => Promise<Call[]>) {
  const dir = folderFor(stage),
    host = await loadHost(path.join(dir, 'app-data')),
    stop = new AbortController();
  if (o.server) await host.setServer(o.server);
  // the call under way is lost, and the model is let go
  process.once('SIGINT', () => stop.abort(new Error('Stopped. Start it again to go on from here.')));
  const calls = await callsOf(host),
    raw = openRaw(dir);
  say(`Into ${path.relative(process.cwd(), dir)}`);
  await (stage === 'reference' ? runReference : runCalls)(calls, {
    host,
    raw,
    signal: stop.signal,
    say,
    begin: async () => raw.begin(stage, await startOf(host)),
  });
  say('Done.');
}

const models = () => {
  const json: unknown = JSON.parse(fs.readFileSync(o.models, 'utf8'));
  return readModels(json);
};

async function main() {
  const [command, folder] = positionals;
  if (command === 'reference') return make('reference', async () => reference(CLAUDE));
  if (command === 'run' && o.pilot) return make('pilot', async () => pilot(models()));
  if (command === 'run' && o.stage === '1') return make('stage-1', async () => stage1(models()));
  if (command === 'run' && o.stage === '2')
    return make('stage-2', async host => {
      const thinks = (await installed(host)).filter(m => m.thinks).map(m => m.id),
        best = o.best.split(',').filter(Boolean);
      if (!best.length) throw new Error('Name the best model of each class: --best <tag>,<tag>');
      return stage2(models(), best, new Set(thinks));
    });
  if (command === 'pack' && folder) {
    const dir = path.resolve(folder),
      out = `${dir}.tar.gz`;
    execFileSync('tar', ['-czf', out, '--exclude=app-data', '-C', path.dirname(dir), path.basename(dir)]);
    return say(`${path.relative(process.cwd(), out)}, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
  }
  throw new Error(
    'Say what to do: reference, run --pilot, run --stage 1, run --stage 2 --best <tags>, or pack <folder>.',
  );
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
