// The trial of local models (#1227): how well models of different sizes do Myra's two first jobs on a person's own computer,
// rewriting words and small edits to a board. It sends what the app sends, through the app's own client, and keeps every
// answer, so the scoring can change without running a model again.
//
//   node tools/local-trial.ts reference              every task once on Claude. Put right or drop what it fails first
//   node tools/local-trial.ts run --pilot            one model of each class on a few tasks, in minutes
//   node tools/local-trial.ts run --stage 1          every model in the base case: about 4 hours with ten models
//   node tools/local-trial.ts run --stage 2 [--best <tag>,<tag>]   the variations, on the best model of each class
//   node tools/local-trial.ts score <folder>...      how each model did, and what was wrong with what it got wrong
//   node tools/local-trial.ts summary <folder>... [--judged <judge folder>]
//                                                    writes tools/local-trial/summary.json, which says what to recommend
//   node tools/local-trial.ts judge <folder>... --rewrites <tag>,<tag> --notes <tag>,<tag>
//                                                    whether the right answers of these models are any good, by Claude, and
//                                                    what that comes to. Started again, it asks only what is left
//   node tools/local-trial.ts sample <judge folder>  sample.md in that folder, for a person to mark. judge then counts it
//   node tools/local-trial.ts pack <folder>          one compressed file of a run's folder, to attach to the issue
//
// The models are listed in tools/local-trial/models.json, or in the file after --models. What a run leaves is in
// local-trial-runs/, which git ignores, or in the folder after --into, in one named for its day and stage. A run that is
// stopped goes on where it was when it is started again, as is one that asked something that has changed since, and --fresh
// starts a new one. Stage 2 takes the best models from the summary of stage 1 when none are named, and a model after
// --think-once thinks for one round and not five. Nothing is downloaded: a model that isn't there is named.
//
// Add --serve <folder> to every run that counts, with the folder Ollama keeps its models in (/var/lib/ollama, or
// ~/.ollama/models). It starts a server for the run with the settings Ollama comes with, whatever the one on this computer is
// set to, and stops it afterwards. --server <address> uses one that is running.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { isRecord } from '../src/shared/model.ts';
import { agreementOf, pickFor, readMarks, sampleText } from './local-trial/handMarks.ts';
import { loadHost } from './local-trial/host.ts';
import { answersOf, runJudge, type Tags, verdictsIn } from './local-trial/judge.ts';
import { onTheCard, startOf } from './local-trial/machine.ts';
import { type Call, pilot, readModels, reference, stage1, stage2 } from './local-trial/matrix.ts';
import { SETTINGS, serve } from './local-trial/plainServer.ts';
import { openRaw, type Run } from './local-trial/raw.ts';
import { runReference } from './local-trial/reference.ts';
import { installed, runCalls } from './local-trial/runner.ts';
import { onlyOnce, type Row, rowsOf, summaryOf } from './local-trial/summary.ts';
import { judgedFigures } from './local-trial/verdicts.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLAUDE = 'sonnet';
const SUMMARY = path.join(import.meta.dirname, 'local-trial', 'summary.json');

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    stage: { type: 'string' },
    pilot: { type: 'boolean', default: false },
    best: { type: 'string', default: '' },
    'think-once': { type: 'string', default: '' },
    rewrites: { type: 'string', default: '' },
    notes: { type: 'string', default: '' },
    judged: { type: 'string', default: '' },
    models: { type: 'string', default: path.join(import.meta.dirname, 'local-trial', 'models.json') },
    server: { type: 'string', default: '' },
    serve: { type: 'string', default: '' },
    fresh: { type: 'boolean', default: false },
    into: { type: 'string', default: path.join(ROOT, 'local-trial-runs') },
  },
});
const RUNS = path.resolve(o.into);
const say = (line: string) => console.log(line);
const tagsIn = (list: string) => list.split(',').filter(Boolean);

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
  if (o.serve && o.server)
    throw new Error('Name a server with --server, or a folder of models with --serve, not both.');
  const dir = folderFor(stage),
    raw = openRaw(dir),
    last = raw.about()?.starts.at(-1);
  if (last && !!last.machine.settings !== !!o.serve)
    throw new Error(
      `This run was begun ${o.serve ? 'without' : 'with'} --serve, and its figures can't be mixed. Go on as it was begun, or add --fresh to start anew.`,
    );
  const host = await loadHost(path.join(dir, 'app-data')),
    stop = new AbortController();
  // the call under way is lost, and the model is let go. However often it is told, since it is on its way already.
  for (const how of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(how, () => stop.abort(new Error('Stopped. Start it again to go on from here.')));
  const own = o.serve ? await serve(path.resolve(o.serve), path.join(dir, 'server'), stop.signal) : undefined,
    address = own?.address ?? o.server;
  try {
    if (address) await host.setServer(address);
    const calls = await callsOf(host);
    say(`Into ${path.relative(process.cwd(), dir)}`);
    await (stage === 'reference' ? runReference : runCalls)(calls, {
      host,
      raw,
      signal: stop.signal,
      say,
      begin: async () => raw.begin(stage, await startOf(host, own && SETTINGS)),
      onTheCard,
      spilled: own?.spilled,
    });
  } finally {
    await own?.stop();
  }
  say('Done.');
}

const models = () => {
  if (!fs.existsSync(o.models)) throw new Error(`There is no list of models at ${o.models}. Name one with --models.`);
  const json: unknown = JSON.parse(fs.readFileSync(o.models, 'utf8'));
  return readModels(json);
};

function bestSoFar(): string[] {
  if (!fs.existsSync(SUMMARY)) return [];
  const json: unknown = JSON.parse(fs.readFileSync(SUMMARY, 'utf8'));
  return isRecord(json) && Array.isArray(json.best) ? json.best.filter(tag => typeof tag === 'string') : [];
}

// with its tenths, since 84.5% is short of 85
const percent = (n: number) => `${Math.round(n * 1000) / 10}%`;
const seconds = (ms: number | undefined) => (ms === undefined ? 'no time' : `${(ms / 1000).toFixed(1)} s`);
function report(r: Row) {
  const { window, prompt, think, temperature } = r.way,
    { rate, low, high } = r.right,
    way = `${window}, ${prompt} prompt, ${think ? 'thinking, ' : ''}temperature ${temperature}`;
  say(`\n${r.tag}, ${r.job}, ${way}`);
  const memory = r.gb === undefined ? '' : `, ${r.gb.toFixed(1)} GB`,
    off = (r.onCard ?? 1) < 1 ? `, only ${percent(r.onCard ?? 0)} of it on the graphics card` : '';
  say(
    `  ${r.calls} calls, right ${percent(rate)} (${percent(low)} to ${percent(high)}), usable ${percent(r.usable.rate)}, done in ${seconds(r.done)}, first word ${seconds(r.first)}${memory}${off}`,
  );
  say(r.short.length ? `  short of the bar in: ${r.short.join(', ')}` : '  reaches the bar');
  for (const [task, whys] of Object.entries(r.misses))
    say(
      `  ${task}: ${Object.entries(whys)
        .map(([why, n]) => `${why} (${n})`)
        .join(', ')}`,
    );
}

// the answers in these folders, all to what is asked today
function keptIn(folders: readonly string[]) {
  const kept = folders.map(dir => {
      if (!fs.existsSync(path.join(dir, 'runs.jsonl'))) throw new Error(`${dir} has no runs in it.`);
      return openRaw(dir);
    }),
    runs = kept.flatMap(raw => raw.runs);
  onlyOnce(runs);
  return { kept, runs, old: [...new Set(kept.flatMap(raw => raw.outdated()))] };
}

const SAMPLE = 'sample.md';
function judgedIn(dir: string, runs: readonly Run[], tags: Tags) {
  const verdicts = verdictsIn(dir),
    sample = path.join(dir, SAMPLE),
    marks = fs.existsSync(sample) ? readMarks(fs.readFileSync(sample, 'utf8'), verdicts) : undefined;
  return {
    ...judgedFigures(runs, tags, verdicts),
    ...(marks?.size ? { byHand: agreementOf(marks, verdicts) } : {}),
  };
}
const judgedTags = (): Tags => {
  const tags = { rewrite: tagsIn(o.rewrites), ask: tagsIn(o.notes) };
  if (!tags.rewrite.length && !tags.ask.length)
    throw new Error('Name the models to judge: --rewrites <tag>,<tag> --notes <tag>,<tag>');
  return tags;
};
const FIGURES = 'figures.json';
// as the judge left them, since Claude's own answers are among them and a summary is made of the local models' alone
function figuresIn(dir: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(dir, FIGURES), 'utf8'));
}
async function judge({ runs, old }: ReturnType<typeof keptIn>) {
  const tags = judgedTags(),
    nobody = [...tags.rewrite, ...tags.ask].filter(tag => !runs.some(r => r.tag === tag));
  if (nobody.length) throw new Error(`There are no answers of ${nobody.join(', ')} in these folders.`);
  if (old.length) say(`Left out, since what is asked changed since they were answered: ${old.join(', ')}`);
  const answers = answersOf(runs, tags),
    dir = folderFor('judge'),
    host = await loadHost(path.join(dir, 'app-data')),
    stop = new AbortController();
  process.on('SIGINT', () => stop.abort(new Error('Stopped. Start it again to go on from here.')));
  say(`Into ${path.relative(process.cwd(), dir)}`);
  await runJudge(answers, { host, dir, signal: stop.signal, say });
  const figures = judgedIn(dir, runs, tags),
    { rows, planted, steady, lengthPull, byHand } = figures;
  fs.writeFileSync(path.join(dir, FIGURES), `${JSON.stringify(figures, null, 2)}\n`);
  for (const { tag, job, calls, kept, score, short } of rows) {
    say(
      `\n${tag}, ${job === 'ask' ? 'new notes' : 'rewrites'}: ${calls} answers, score ${score?.toFixed(1) ?? 'none'} of 5`,
    );
    const spread = runs.some(r => r.tag === tag && r.run > 1)
      ? `${percent(kept.low)} to ${percent(kept.high)}`
      : 'run once';
    say(`  right and worth keeping ${percent(kept.rate)} (${spread})`);
    for (const [task, { answers, why }] of Object.entries(short)) say(`  ${task} (${answers}): ${why}`);
  }
  say(`\nPut there to be failed: ${planted.answers}, and ${planted.passed} passed.`);
  say(
    `Both rounds agree on ${steady === undefined ? 'nothing' : percent(steady)}. Score against length, from -1 to 1: ${lengthPull.rewrite.toFixed(2)} for rewrites, ${lengthPull.ask.toFixed(2)} for notes.`,
  );
  if (byHand)
    say(
      `Marked by hand: ${byHand.marked}, the judge agrees on ${byHand.agreed}, is milder on ${byHand.judgeMilder} and stricter on ${byHand.judgeStricter}. Half of these are ones it wouldn't keep.`,
    );
}

async function main() {
  const [command, folder, ...more] = positionals;
  if (command === 'reference' && o.serve) throw new Error('The reference runs on Claude, and needs no server.');
  if (command === 'reference') return make('reference', async () => reference(CLAUDE));
  if (command === 'run' && o.pilot) return make('pilot', async () => pilot(models()));
  if (command === 'run' && o.stage === '1') return make('stage-1', async () => stage1(models()));
  if (command === 'run' && o.stage === '2')
    return make('stage-2', async host => {
      const thinks = (await installed(host)).filter(m => m.thinks).map(m => m.id),
        best = o.best ? tagsIn(o.best) : bestSoFar();
      if (!best.length) throw new Error('Write the summary of stage 1 first, or name the models: --best <tag>,<tag>');
      const once = tagsIn(o['think-once']),
        other = once.filter(tag => !best.includes(tag));
      if (other.length) throw new Error(`${other.join(', ')} isn't one of the models this runs.`);
      return stage2(models(), best, new Set(thinks), new Set(once));
    });
  if ((command === 'score' || command === 'summary') && folder) {
    const { kept, runs, old } = keptIn([folder, ...more]);
    if (old.length)
      throw new Error(
        `What is asked in ${old.join(', ')} changed since this was run. Start the newest run again to ask only that, or add --fresh to ask everything.`,
      );
    if (command === 'score') return rowsOf(runs).forEach(report);
    const summary = {
      ...summaryOf(
        kept.flatMap(raw => raw.about() ?? []),
        runs,
        models(),
      ),
      ...(o.judged ? { judged: figuresIn(o.judged) } : {}),
    };
    fs.writeFileSync(SUMMARY, `${JSON.stringify(summary, null, 2)}\n`);
    // it is committed, and check:fast holds it to the repo's formatter like any other JSON
    execFileSync(path.join(ROOT, 'node_modules', '.bin', 'biome'), ['format', '--write', SUMMARY], { stdio: 'pipe' });
    return say(`Edits: ${summary.edits}. Best of each size: ${summary.best.join(', ') || 'none yet'}.`);
  }
  if (command === 'judge' && folder) return judge(keptIn([folder, ...more]));
  if (command === 'sample' && folder) {
    const file = path.join(folder, SAMPLE);
    if (fs.existsSync(file)) throw new Error(`${file} is there already, and may have marks in it.`);
    fs.writeFileSync(file, sampleText(pickFor(verdictsIn(folder), 40)));
    return say(file);
  }
  if (command === 'pack' && folder) {
    const dir = path.resolve(folder),
      out = `${dir}.tar.gz`;
    execFileSync('tar', [
      '-czf',
      out,
      '--exclude=app-data',
      '--exclude=server',
      '-C',
      path.dirname(dir),
      path.basename(dir),
    ]);
    return say(`${path.relative(process.cwd(), out)}, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
  }
  throw new Error(
    'Say what to do: reference, run --pilot, run --stage 1, run --stage 2, score, summary, judge, sample or pack <folder>.',
  );
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
