import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CDPSession } from 'playwright';
import { bigBoard, everyOfflineCard } from './fixtures/boards.ts';
import { launch, ROOT } from './support/launch.ts';
import { OTHER_BUILD, type PageErrors } from './support/pageErrors.ts';
import { type DocMetrics, docBoard, measureDoc } from './support/perfDoc.ts';
import { measureTyping, saved, type Task, type TypingMetrics } from './support/perfTyping.ts';
import { build, checkout } from './support/ref.ts';
import { still } from './support/settled.ts';

type Metrics = DocMetrics &
  TypingMetrics & {
    openMs: number;
    openTaskMs: number;
    dragTaskMsPerMove: number;
    zoomTaskMsPerStep: number;
    editTaskMs: number;
    findTaskMs: number;
    findScriptMs: number;
    heapMB: number;
    appMB: number;
    mainMB: number;
    windowMB: number;
  };
const RUNS = Number(process.env.PERF_RUNS ?? 5);
// several times the cards of a big board in daily use, so a cost that grows with the board shows before anyone's board
// reaches it; PERF_CARDS=n times another size, with a highlighter stroke for every five cards
const CARDS = Number(process.env.PERF_CARDS ?? 1000);
// PERF_CARD_STYLE=raised or splash draws the cards in that Card style; a side that has no such setting draws them Flat
const CARD_STYLE = process.env.PERF_CARD_STYLE;
// PERF_SMOOTH=1 draws the app without the matte finish, as a side that has no such setting draws it
const SMOOTH = process.env.PERF_SMOOTH === '1';

// PERF_LINKED=1 puts the big board in a project linked to a repo, so each save writes the repo's file
const LINKED = process.env.PERF_LINKED === '1';

function linkedData() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-perf-')),
    repo = path.join(data, 'repo');
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  fs.mkdirSync(path.join(data, 'fenmyr'), { recursive: true });
  const lib = {
    projects: [{ id: 'perf', name: 'Perf', repo: { path: repo } }],
    folders: [{ id: 'perfBig', name: 'Big', project: 'perf' }],
    order: {},
  };
  fs.writeFileSync(path.join(data, 'fenmyr', 'folders.json'), JSON.stringify(lib));
  return data;
}

async function metric(cdp: CDPSession, name: string) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const found = metrics.find(m => m.name === name);
  if (!found) throw new Error(`Chromium reported no ${name}`);
  return found.value;
}

// ScriptDuration is the part of TaskDuration spent in script. A find's task time is mostly style and paint for the cards it
// dims, which hides what Find itself computes, so findScriptMs reads that part alone.
async function mainThread(
  cdp: CDPSession,
  act: () => Promise<unknown>,
  counter: 'TaskDuration' | 'ScriptDuration' = 'TaskDuration',
) {
  const before = await metric(cdp, counter);
  await act();
  return ((await metric(cdp, counter)) - before) * 1000;
}

// Memory per process as PSS: pages shared between Chromium's processes are split between them rather than counted in
// each, so the sum is what the app really costs. /proc is Linux only; elsewhere it falls back to the working set.
function pssMB(pid: number, workingSetKB: number) {
  try {
    const kb = fs.readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8').match(/^Pss:\s+(\d+) kB/m)?.[1];
    if (kb) return Number(kb) / 1024;
  } catch {}
  return workingSetKB / 1024;
}

async function measure(dir: string, pageErrors?: PageErrors): Promise<Metrics> {
  // with highlighters on it: each blends with what is under it, which a board of notes alone doesn't measure
  const big = { ...bigBoard(CARDS, 10, Math.round(CARDS / 5)), ...(LINKED ? { folder: 'perfBig' } : {}) };
  const data = LINKED ? linkedData() : undefined;
  const l = await launch({
    dir,
    boards: [everyOfflineCard(), big, docBoard()],
    open: 'every',
    settings: { ...(CARD_STYLE ? { cardStyle: CARD_STYLE } : {}), ...(SMOOTH ? { matte: false } : {}) },
    pageErrors,
    data,
  });
  const { page, app } = l;
  const cdp = await app.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const task: Task = (act, counter) => mainThread(cdp, act, counter);

  let openMs = 0;
  const openTaskMs = await mainThread(cdp, async () => {
    openMs = await page.evaluate(async n => {
      const t = performance.now();
      await window.__fenmyr.openBoard('big');
      while (document.querySelectorAll('#cards .card').length < n) await new Promise(r => setTimeout(r, 5));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - t;
    }, big.cards.length);
  });
  await page.waitForTimeout(1200);
  await page.keyboard.press('Control+0');
  await page.waitForTimeout(500);

  const pick = () =>
    page.evaluate(() => {
      const stage = document.getElementById('stage')?.getBoundingClientRect();
      if (!stage) throw new Error('the board has no stage');
      for (const el of document.querySelectorAll<HTMLElement>('#cards .card.note')) {
        const r = el.getBoundingClientRect();
        if (
          r.left > stage.left + 260 &&
          r.right < stage.left + 980 &&
          r.top > stage.top + 90 &&
          r.bottom < stage.top + 710
        )
          return { x: r.left + 20, y: r.top + 12 };
      }
      const world = document.getElementById('world');
      const view = world ? getComputedStyle(world).transform : 'no world';
      const zoom = document.getElementById('zoom')?.textContent;
      throw new Error(`no note in view to drag at ${view} ${zoom}`);
    });
  const MOVES = 60;
  const p = await pick();
  const dragTask = await mainThread(cdp, async () => {
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 180, p.y + 90, { steps: MOVES });
    await page.mouse.up();
    await frames();
  });

  const STEPS = 10;
  const zooms: string[] = [];
  await page.mouse.move(720, 450);
  const zoomTask = await mainThread(cdp, async () => {
    await page.keyboard.down('Control');
    for (let i = 0; i < STEPS; i++) {
      await page.mouse.wheel(0, i < STEPS / 2 ? -120 : 120);
      await frames();
      zooms.push(await page.evaluate(() => document.getElementById('zoom')?.textContent ?? ''));
    }
    await page.keyboard.up('Control');
    await page.waitForFunction(() => !document.getElementById('stage')?.classList.contains('moving'));
  });
  if (new Set(zooms).size < STEPS / 2) throw new Error(`zoom did not step: ${zooms.join(' ')}`);
  await page.keyboard.press('Control+0');

  await page.waitForTimeout(800);
  const editTaskMs = await mainThread(cdp, async () => {
    for (let i = 0; i < 16; i++) {
      const q = await pick();
      const d = i % 2 ? -1 : 1;
      await page.mouse.move(q.x, q.y);
      await page.mouse.down();
      await page.mouse.move(q.x + 12 * d, q.y + 6 * d, { steps: 3 });
      await page.mouse.up();
      await saved(page);
    }
  });
  await cdp.send('HeapProfiler.collectGarbage');
  const heapMB = (await metric(cdp, 'JSHeapUsedSize')) / 2 ** 20;
  // The app's main process is collected as the page is, so mainMB is what it holds and not the garbage its last
  // collection happened to leave: that swings by 10 MB with when V8 last chose to collect, not with what is kept.
  await app.evaluate(() => {
    process.getBuiltinModule('node:v8').setFlagsFromString('--expose-gc');
    const gc: unknown = process.getBuiltinModule('node:vm').runInNewContext('gc'),
      callable = (f: unknown): f is () => void => typeof f === 'function';
    if (!callable(gc)) throw new Error('the main process has no gc() to call');
    gc();
  });
  await page.waitForTimeout(1000);
  const procs = (
    await app.evaluate(({ app }) =>
      app.getAppMetrics().map(p => ({ pid: p.pid, type: p.type, kb: p.memory.workingSetSize })),
    )
  ).map(p => ({ type: p.type, mb: pssMB(p.pid, p.kb) }));
  const sum = (type?: string) => procs.filter(p => !type || p.type === type).reduce((n, p) => n + p.mb, 0);

  // After the memory is read, so typing can't change it, and before Find. The chat is closed again, so Find opens it as it
  // always did.
  const typing = await measureTyping(page, task);

  // After the memory is read, so Find's work can't change it. The bar is opened outside the timing: that is the chat's work.
  await page.keyboard.press('Control+f');
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await still(page);
  await page.fill('#mcInput', '/find qqqq');
  await page.press('#mcInput', 'Enter');
  await page.waitForFunction(() => document.getElementById('findBar')?.checkVisibility());
  const counted = () => page.evaluate(() => document.getElementById('fbCount')?.textContent ?? '');
  let findTaskMs = 0,
    findScriptMs = 0;
  // each query gives a different count from the one before, which is how the page says its answer is in. A hit then glides
  // the board to it, a 260 ms animation that costs the same whatever Find matched, so it is waited out and not timed. The
  // bar's first run, above, has read every card once, so these are the finds after it and not the first.
  for (const q of ['idea', 'number 4', 'zq', 'list']) {
    const was = await counted();
    findScriptMs += await mainThread(
      cdp,
      async () => {
        findTaskMs += await mainThread(cdp, async () => {
          await page.fill('#fbQ', q);
          await page.waitForFunction(was => document.getElementById('fbCount')?.textContent !== was, was);
        });
      },
      'ScriptDuration',
    );
    await page.waitForFunction(() => !document.getElementById('stage')?.classList.contains('moving'));
  }
  // Last, on its own board: it leaves the board Find and the rest were measured on. The doc viewer's desk is glass, which
  // is where a doc would get slower. A key typed into it is timed there too.
  const doc = await measureDoc(page, app, task);
  await l.close();
  if (data) fs.rmSync(data, { recursive: true, force: true });
  return {
    ...doc,
    ...typing,
    openMs,
    openTaskMs,
    dragTaskMsPerMove: dragTask / MOVES,
    zoomTaskMsPerStep: zoomTask / STEPS,
    editTaskMs,
    findTaskMs,
    findScriptMs,
    heapMB,
    appMB: sum(),
    mainMB: sum('Browser'),
    windowMB: sum('Tab'),
  };
}

const METRICS = [
  'openMs',
  'openTaskMs',
  'dragTaskMsPerMove',
  'zoomTaskMsPerStep',
  'editTaskMs',
  'findTaskMs',
  'findScriptMs',
  'heapMB',
  'appMB',
  'mainMB',
  'windowMB',
  'docOpenMs',
  'docOpenTaskMs',
  'docScrollMsPerFrame',
  'docScrollTaskMsPerFrame',
  'docWideScrollMsPerFrame',
  'docWideScrollTaskMsPerFrame',
  'docResizeTaskMs',
  'docKeyTaskMs',
  'docKeyP95Ms',
  'noteKeyTaskMs',
  'noteKeyP95Ms',
  'noteKeyScriptMs',
  'notePauseTaskMs',
  'titleKeyTaskMs',
  'titleKeyP95Ms',
  'listKeyTaskMs',
  'listKeyP95Ms',
  'chatKeyTaskMs',
  'chatKeyP95Ms',
] as const;
const SLOWER = 1.1;
type Spread = { median: number; min: number; max: number };
const clearlyWorse = (head: Spread, base: Spread) => head.median > base.median * SLOWER && head.min > base.max;

const round = (n: number) => +n.toFixed(2);
function spread(xs: number[]): Spread {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
  return { median: round(mid), min: round(Math.min(...xs)), max: round(Math.max(...xs)) };
}
function summary(runs: Metrics[]): Record<keyof Metrics, Spread> {
  const of = (k: keyof Metrics) => spread(runs.map(r => r[k]));
  return {
    openMs: of('openMs'),
    openTaskMs: of('openTaskMs'),
    dragTaskMsPerMove: of('dragTaskMsPerMove'),
    zoomTaskMsPerStep: of('zoomTaskMsPerStep'),
    editTaskMs: of('editTaskMs'),
    findTaskMs: of('findTaskMs'),
    findScriptMs: of('findScriptMs'),
    heapMB: of('heapMB'),
    appMB: of('appMB'),
    mainMB: of('mainMB'),
    windowMB: of('windowMB'),
    docOpenMs: of('docOpenMs'),
    docOpenTaskMs: of('docOpenTaskMs'),
    docScrollMsPerFrame: of('docScrollMsPerFrame'),
    docScrollTaskMsPerFrame: of('docScrollTaskMsPerFrame'),
    docWideScrollMsPerFrame: of('docWideScrollMsPerFrame'),
    docWideScrollTaskMsPerFrame: of('docWideScrollTaskMsPerFrame'),
    docResizeTaskMs: of('docResizeTaskMs'),
    docKeyTaskMs: of('docKeyTaskMs'),
    docKeyP95Ms: of('docKeyP95Ms'),
    noteKeyTaskMs: of('noteKeyTaskMs'),
    noteKeyP95Ms: of('noteKeyP95Ms'),
    noteKeyScriptMs: of('noteKeyScriptMs'),
    notePauseTaskMs: of('notePauseTaskMs'),
    titleKeyTaskMs: of('titleKeyTaskMs'),
    titleKeyP95Ms: of('titleKeyP95Ms'),
    listKeyTaskMs: of('listKeyTaskMs'),
    listKeyP95Ms: of('listKeyP95Ms'),
    chatKeyTaskMs: of('chatKeyTaskMs'),
    chatKeyP95Ms: of('chatKeyP95Ms'),
  };
}

const ref = process.argv[2];
const base = ref ? checkout(ref) : null;
if (!base) build(ROOT);
const headRuns: Metrics[] = [];
const baseRuns: Metrics[] = [];
try {
  for (let i = 0; i < RUNS; i++) {
    headRuns.push(await measure(ROOT));
    if (base) baseRuns.push(await measure(base.dir, OTHER_BUILD));
  }
} finally {
  base?.remove();
}
const head = summary(headRuns);
console.log(JSON.stringify({ runs: RUNS, head, ...(ref ? { [ref]: summary(baseRuns) } : {}) }, null, 1));
if (ref) {
  const was = summary(baseRuns);
  const worse = METRICS.filter(k => clearlyWorse(head[k], was[k]));
  console.log(worse.length ? `PERF WORSE: ${worse.join(', ')}` : 'PERF OK');
  process.exit(worse.length ? 1 : 0);
}
