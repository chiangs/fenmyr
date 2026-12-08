// Swaps the fixed sleeps in test files for a wait on the page's state and keeps a swap only when the file still
// passes, so no sleep is changed by hand and each change that stays has been run. It finds the sleeps with
// tools/sleeps.ts: `page.waitForTimeout(ms)` and `settle(page, ms)` become the lighter wait,
// `quiet(page, { motion: false })` and `settle(page, { motion: false })` (tests/support/settled.ts: no short timer of the
// app pending, no change waiting to be written), and where that fails, the heavier one that also waits for animations
// to end, `quiet(page)` and `settle(page)`. The lighter comes first because a sleep of 300 ms swapped for the wait for a
// new card's 1.8 s pop makes a test slower than it was. It leaves alone a sleep marked `// sleeps on purpose`
// (tools/sleeps.ts does not report it), a promise on setTimeout or T.wait (they name no page), a file that opens no page
// with launch() (the timer count is put on the page there), and a sleep that sits just above an assertion about
// something that does not happen: the page is quiet sooner than the sleep ended, so a test that slept to see nothing
// change in that time would stop looking, and still pass.
//
// For each file it tries every swappable sleep at once, then, if the file fails, each half on its own, and so on down to
// single sleeps, so a file with 18 sleeps and no hidden dependency is one proof, not 18. A proof is
//   node tools/run-tests.ts <file> --repeat 5 --lag 50
// the way CI's burn-in runs a new test, and the file as it is is proved first, the same way. A proof fails too when it
// passes slower than that first one (by more than 12% and a second), since a wait that makes a test slower than the sleep
// it replaced is no gain: quiet() waits out every timer, and a test that slept 40 ms between key presses can wait 400.
// What a proof leaves on disk is the last state that passed: a failing swap is put back, and a file that fails before any
// swap is left as it was and said so. When every file is done it runs `node tools/budget.ts --write`, which lowers
// fixedSleeps to what is left.
//
//   node tools/sleep-migrate.ts tests/zoom.ts tests/docs.ts      the named files
//   node tools/sleep-migrate.ts --top 20                         the 20 files with the most sleeps to swap
//   node tools/sleep-migrate.ts --dry --top 20                   what it would try, and what it holds back, changing nothing
//   --jobs 4      files at a time (each file's proofs stay in a row; more at once is a harsher proof)
//   --repeat n    runs of each proof (5)          --lag ms    the CSS delay of each run (50)
//   --proofs n    most proofs for one file (10, the first being the file as it is), so a file that
//                 fails everywhere is not tried for ever
//   --no-budget   leave the budget alone, for a run beside another
//
// A swap that passes proves the test still passes; it cannot show the sleep was not hiding a bug. A swap that fails and
// was meant to wait on something the page does later than quiet() sees, such as a reply over the bridge, is listed with
// the line it failed on: wait on what the reply shows instead of putting the sleep back.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { declaresQuiet, render, type Sleep, type Swap, swappable } from './sleepSwap.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const BIOME = path.join(ROOT, 'node_modules/@biomejs/biome/bin/biome');
// a swap may make a run this much longer than the file's own, plus a second, which is what two proofs of one
// file differ by on a machine running four at once
const SLOWER = 0.12;
const SLOWER_S = 1;
type Options = { jobs: number; repeat: number; lag: number; proofs: number; dry: boolean; budget: boolean };
type Rejected = { line: number; style: string; why: string };
type Report = {
  file: string;
  swapped: number;
  // how many of the swapped wait for motion as well
  heavy: number;
  left: number;
  held: number[];
  rejected: Rejected[];
  note: string;
  // the average run of the file as it was, and of the last proof that passed
  before: number;
  seconds: number;
};

function format(abs: string) {
  spawnSync(process.execPath, [BIOME, 'check', '--write', abs], { cwd: ROOT, stdio: 'ignore' });
}

// what to read of a failed proof: the lines that say which check or wait it was
function excerpt(output: string): string {
  const lines = output.split('\n').map(l => l.trim());
  const named = lines.filter(l => /^(FAILED|FAIL |.*(AssertionError|TimeoutError|not quiet|Error:))/.test(l));
  return (named.length ? named : lines.filter(Boolean).slice(-3)).slice(0, 2).join(' | ').slice(0, 300);
}

function prove(file: string, { repeat, lag }: Options): Promise<{ ok: boolean; why: string; seconds: number }> {
  return new Promise(resolve => {
    const out: Buffer[] = [];
    const child = spawn(
      process.execPath,
      ['tools/run-tests.ts', file, '--repeat', String(repeat), '--lag', String(lag)],
      {
        cwd: ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    child.stdout.on('data', (d: Buffer) => out.push(d));
    child.stderr.on('data', (d: Buffer) => out.push(d));
    child.on('close', code => {
      const text = Buffer.concat(out).toString();
      const times = [...text.matchAll(/passed in ([\d.]+)s/g)].map(m => Number(m[1]));
      const seconds = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
      resolve({ ok: code === 0, why: code === 0 ? '' : excerpt(text), seconds });
    });
  });
}

const restore = new Map<string, () => void>();
for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    for (const back of restore.values()) back();
    process.exit(1);
  });

// quiet() reads the timer count that launch() puts on its page, so a page opened some other way has none; and the file
// must not have a name of its own that the import of quiet would clash with
function whySkipped(file: string, text: string, sleeps: Sleep[]): string {
  if (!/(?<![\w.])launch\(/.test(text)) return 'it opens no page with launch()';
  if (sleeps.some(x => x.style === 'waitForTimeout') && declaresQuiet(file, text))
    return 'the file has a name quiet of its own';
  return '';
}

async function migrate(file: string, options: Options): Promise<Report> {
  const abs = path.join(ROOT, file);
  const original = fs.readFileSync(abs, 'utf8');
  const { all, held } = swappable(file, original);
  const report: Report = {
    file,
    swapped: 0,
    heavy: 0,
    left: 0,
    held: held.map(s => s.line),
    rejected: [],
    note: '',
    before: 0,
    seconds: 0,
  };
  const skipped = whySkipped(file, original, all);
  if (skipped) return { ...report, left: all.length, note: skipped };
  if (options.dry || !all.length) return { ...report, left: all.length };

  let accepted: Swap[] = [];
  const apply = (picked: Swap[]) => {
    fs.writeFileSync(abs, render(file, original, picked));
    if (picked.length) format(abs);
  };
  restore.set(file, () => apply(accepted));
  // the file as it is, before any swap: it must pass, and what a run of it takes is what a swap must not go over
  const before = await prove(file, options);
  if (!before.ok) {
    restore.delete(file);
    return { ...report, left: all.length, note: `fails before any swap: ${before.why}` };
  }
  const limit = before.seconds * (1 + SLOWER) + SLOWER_S;
  report.before = before.seconds;
  let proofs = 1;
  // Tries the group at one level on top of what is accepted. A group that fails, or passes slower than the file was, is
  // cut in halves, and a single sleep that fails moves from the wait that leaves motion alone to the one that waits for it,
  // and only then stays. A wait that makes the test slower than the sleep it replaced is no gain, so a slow pass counts
  // as a failure and the heavier wait is not tried.
  const attempt = async (group: Swap[]): Promise<void> => {
    if (report.note) return;
    if (proofs >= options.proofs) {
      report.note = `stopped after ${proofs} proofs, the rest are untried`;
      return;
    }
    proofs++;
    apply([...accepted, ...group]);
    const run = await prove(file, options);
    const slow = run.ok && run.seconds > limit;
    if (run.ok && !slow) {
      accepted = [...accepted, ...group];
      report.seconds = run.seconds;
      return;
    }
    apply(accepted);
    const [only] = group;
    if (only && group.length === 1) {
      if (only.level === 0 && !slow) return attempt([{ sleep: only.sleep, level: 1 }]);
      const why = slow
        ? `passes, but slower: runs of ${run.seconds.toFixed(1)} s against ${before.seconds.toFixed(1)} s`
        : run.why;
      report.rejected.push({ line: only.sleep.line, style: only.sleep.style, why });
      return;
    }
    const mid = group.length >> 1;
    await attempt(group.slice(0, mid));
    await attempt(group.slice(mid));
  };
  try {
    await attempt(all.map(sleep => ({ sleep, level: 0 })));
  } finally {
    apply(accepted);
    restore.delete(file);
  }
  return {
    ...report,
    swapped: accepted.length,
    heavy: accepted.filter(w => w.level === 1).length,
    left: all.length - accepted.length,
  };
}

function show(r: Report) {
  const waits = r.swapped
    ? ` (${r.heavy} wait for motion too, runs of ${r.seconds.toFixed(1)} s, ${r.before.toFixed(1)} s before)`
    : '';
  const head = `${r.file}: ${r.swapped} swapped${waits}, ${r.left} left, ${r.held.length} held for review`;
  console.log(r.note ? `${head} (${r.note})` : head);
  if (r.held.length) console.log(`  held, they read as waiting for nothing to happen: lines ${r.held.join(', ')}`);
  for (const x of r.rejected) console.log(`  line ${x.line} ${x.style} stays: ${x.why}`);
}

function parseArgs(args: string[]): { files: string[]; top: number; options: Options } {
  const options: Options = { jobs: 1, repeat: 5, lag: 50, proofs: 10, dry: false, budget: true };
  const files: string[] = [];
  let top = 0;
  const number = (flag: string, v: string | undefined) => {
    if (!/^\d+$/.test(v ?? '')) throw new Error(`${flag} takes a whole number, not ${v}`);
    return Number(v);
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (a === '--dry') options.dry = true;
    else if (a === '--no-budget') options.budget = false;
    else if (a === '--jobs') options.jobs = number(a, args[++i]);
    else if (a === '--repeat') options.repeat = number(a, args[++i]);
    else if (a === '--lag') options.lag = number(a, args[++i]);
    else if (a === '--proofs') options.proofs = number(a, args[++i]);
    else if (a === '--top') top = number(a, args[++i]);
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else files.push(`tests/${path.basename(a).replace(/\.ts$/, '')}.ts`);
  }
  return { files, top, options };
}

// the files in tests/ that have sleeps to swap, the most first
function busiest(count: number): string[] {
  const dir = path.join(ROOT, 'tests');
  const rows = fs
    .readdirSync(dir)
    .filter(f => f.endsWith('.ts'))
    .map(f => {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      const { all } = swappable(`tests/${f}`, text);
      return { file: `tests/${f}`, n: whySkipped(`tests/${f}`, text, all) ? 0 : all.length };
    })
    .filter(r => r.n > 0)
    .sort((a, b) => b.n - a.n || a.file.localeCompare(b.file));
  return rows.slice(0, count).map(r => r.file);
}

const { files: named, top, options } = parseArgs(process.argv.slice(2));
const files = named.length ? named : busiest(top || 20);
const queue = [...files];
const reports: Report[] = [];
await Promise.all(
  Array.from({ length: Math.max(1, options.jobs) }, async () => {
    for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
      const report = await migrate(file, options);
      reports.push(report);
      show(report);
    }
  }),
);
const sum = (pick: (r: Report) => number) => reports.reduce((n, r) => n + pick(r), 0);
console.log(
  `\n${reports.length} files: ${sum(r => r.swapped)} sleeps swapped, ${sum(r => r.left)} left, ${sum(r => r.held.length)} held`,
);
if (!options.dry && options.budget)
  spawnSync(process.execPath, ['tools/budget.ts', '--write'], { cwd: ROOT, stdio: 'inherit' });
