// Measures what an idle Fenmyr window does in a second, so a change that claims to make it draw less can be rerun by a
// reviewer. It opens the app on the example board with an ordinary install's settings (motion and tilt on, which the
// test launcher turns off), waits for it to settle, then watches it for --secs seconds and prints, per second:
//   - rAF callbacks, in total and by call site (the line and column in web/dist/app.js)
//   - canvas draws (fillRect, clearRect, drawImage), by canvas
//   - the animations that are running, with their target, iteration count and whether the target is visible
//   - main-thread work from the trace: Paint, Commit, UpdateLayoutTree, UpdateLayerTree, Layout, BeginMainThreadFrame
//   - compositor frames: DrawFrame. This is the number that counts a CSS animation running on the compositor, such as one
//     on `transform` or `opacity`, which asks the main thread for nothing and so shows as 0 rAF and 0 Paint while the GPU
//     and the display still run at full rate. A probe that reads only main-thread counts misses it.
//   - main-thread busy %, from the page's own task time (tracing adds a little to it, the same on both sides of a change)
//   npm run build && node tools/idle-probe.ts [--variant default|calm|motionOff] [--away] [--secs 5] [--json] [--display]
// --variant picks Myra's setting: default is an ordinary install, calm sets Myra to Calm, motionOff turns Motion off.
// --away backdates the last input by ten minutes and has the away signal check (the test hooks that do both), then waits
//   for the pill and stamps to finish the cycle they are in, up to 8 s, before it measures: what it prints is the resting window.
// --json prints one JSON object in place of the lines.
// --display opens on the real screen and GPU instead of the headless one (so a window appears for a few seconds) and adds
//   CPU % and idle wakeups/s of the renderer and GPU processes over the window, from Electron's own process metrics.
//   Headless has no GPU process, so those readings only mean something here. A window the desktop hides or does not
//   draw can show less than one in front, so leave it uncovered while it runs.
import { parseArgs } from 'node:util';
import { launch } from '../tests/support/launch.ts';

const VARIANTS = ['default', 'calm', 'motionOff'] as const;
type Variant = (typeof VARIANTS)[number];
const isVariant = (v: string): v is Variant => VARIANTS.some(x => x === v);

type Counts = { raf: number; sites: Record<string, number>; draws: Record<string, number> };
declare global {
  interface Window {
    __idleProbe: Counts;
  }
}

const SETTINGS: Record<Variant, Record<string, unknown>> = {
  default: {},
  calm: { myraCalm: 'calm' },
  motionOff: { motion: false },
};

// what the trace counts: the name of an event and the label it prints under
const TRACE = {
  Paint: 'Paint',
  Commit: 'Commit',
  UpdateLayoutTree: 'UpdateLayoutTree',
  UpdateLayerTree: 'UpdateLayerTree',
  Layout: 'Layout',
  BeginMainThreadFrame: 'BeginMainThreadFrame',
  DrawFrame: 'DrawFrame',
};
// the categories that carry them: the timeline for the main thread, and its frame category for DrawFrame. The viz, cc and
// benchmark categories add nothing this prints and, switched on, make the page run about 80 more rAF callbacks a second.
const CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
].join(',');

const { values: args } = parseArgs({
  options: {
    variant: { type: 'string', default: 'default' },
    away: { type: 'boolean', default: false },
    secs: { type: 'string', default: '5' },
    json: { type: 'boolean', default: false },
    display: { type: 'boolean', default: false },
  },
  strict: true,
});
if (!isVariant(args.variant)) throw new Error(`--variant takes ${VARIANTS.join(', ')}, not "${args.variant}"`);
const variant = args.variant;
const secs = Number(args.secs);
if (!Number.isFinite(secs) || secs <= 0)
  throw new Error(`--secs takes a number of seconds above 0, not "${args.secs}"`);

const isEvent = (x: unknown): x is { name: string } =>
  typeof x === 'object' && x !== null && 'name' in x && typeof x.name === 'string';

const L = await launch({ display: args.display, settings: { motion: true, tilt: true, ...SETTINGS[variant] } });
try {
  const { app, page } = L;
  await app.context().addInitScript(() => {
    const counts: Counts = { raf: 0, sites: {}, draws: {} };
    window.__idleProbe = counts;
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => {
      const site = (new Error().stack ?? '')
        .split('\n')
        .slice(2, 4)
        .map(l =>
          l
            .trim()
            .replace(/^at /, '')
            .replace(/\(?file:.*\/web\//, '('),
        )
        .join(' < ');
      counts.sites[site] = (counts.sites[site] ?? 0) + 1;
      return request(t => {
        counts.raf++;
        cb(t);
      });
    };
    const ctx = CanvasRenderingContext2D.prototype;
    for (const name of ['fillRect', 'clearRect', 'drawImage'] as const) {
      const real: (...a: never[]) => void = ctx[name];
      ctx[name] = function (this: CanvasRenderingContext2D, ...a: never[]) {
        const id = this.canvas.id || this.canvas.className || '(anon)';
        counts.draws[id] = (counts.draws[id] ?? 0) + 1;
        return real.apply(this, a);
      };
    }
  });
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  // sleeps on purpose: start-up work (the fit, fonts, the first reactions) is over by then, and nothing says when
  await page.waitForTimeout(3000);
  if (args.away) {
    await page.evaluate(() => {
      window.__fenmyr.bdActive(10 * 60_000);
      window.__fenmyr.awayCheck();
    });
    await page.waitForFunction(() => document.body.classList.contains('away'), null, { timeout: 15000 });
  }

  const cdp = await app.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async () =>
    Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const processes = () =>
    app.evaluate(({ app }) =>
      app.getAppMetrics().map(p => ({ type: p.type, cpu: p.cpu.percentCPUUsage, wakeups: p.cpu.idleWakeupsPerSecond })),
    );

  const events: { name: string }[] = [];
  cdp.on('Tracing.dataCollected', d => {
    for (const e of d.value) if (isEvent(e)) events.push(e);
  });
  const traced = new Promise(r => cdp.once('Tracing.tracingComplete', r));
  // Electron reports a process's CPU since its last call, so this one starts the window the second call reads
  await processes();
  await cdp.send('Tracing.start', { categories: CATEGORIES, transferMode: 'ReportEvents' });
  // The counts start here, after tracing is on and before the wait, and end before tracing is stopped, so the time
  // tracing takes to start and to flush is not in a window that is divided by the seconds waited.
  const before = await metrics();
  await page.evaluate(() => {
    const p = window.__idleProbe;
    p.raf = 0;
    for (const k of Object.keys(p.sites)) delete p.sites[k];
    for (const k of Object.keys(p.draws)) delete p.draws[k];
  });
  // sleeps on purpose: the window is the measurement
  await page.waitForTimeout(secs * 1000);
  // the counts first, and the metrics at once after them: reading the animations below runs style and layout, which is
  // work the page does for the probe and not for itself
  const counted = await page.evaluate(() => {
    const { raf, sites, draws } = window.__idleProbe;
    return { raf, sites: { ...sites }, draws: { ...draws } };
  });
  const after = await metrics();
  const procs = await processes();
  await cdp.send('Tracing.end');
  await traced;
  const seen = await page.evaluate(() => {
    const canvases = [...document.querySelectorAll('canvas')].map(c => ({
      id: c.id || c.className,
      visible: c.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    }));
    const animations = document
      .getAnimations()
      .filter(a => a.playState === 'running')
      .map(a => {
        const target =
          a.effect instanceof KeyframeEffect && a.effect.target instanceof Element ? a.effect.target : null;
        return {
          name: a instanceof CSSAnimation ? a.animationName : 'transition',
          iterations: String(a.effect?.getTiming().iterations),
          target: target ? `${target.tagName.toLowerCase()}#${target.id}.${[...target.classList].join('.')}` : '?',
          visible: target?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ?? false,
        };
      });
    return { canvases, animations };
  });
  // the seconds the counts cover, by the browser's own clock, in place of the seconds asked for
  const span = (after.Timestamp ?? 0) - (before.Timestamp ?? 0) || secs;

  const per = (n: number) => Math.round((n / span) * 10) / 10;
  const byName = (name: string) => events.filter(e => e.name === name).length;
  const grew = (key: string) => (after[key] ?? 0) - (before[key] ?? 0);
  const rank = (m: Record<string, number>) =>
    Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => ({ name: k, perSec: per(n) }));
  const report = {
    variant,
    away: args.away,
    secs,
    display: args.display,
    rafPerSec: per(counted.raf),
    rafSites: rank(counted.sites).slice(0, 8),
    canvasDrawsPerSec: rank(counted.draws),
    canvases: seen.canvases,
    runningAnimations: seen.animations,
    tracePerSec: Object.fromEntries(Object.entries(TRACE).map(([label, name]) => [label, per(byName(name))])),
    mainThread: {
      busyPercent: Math.round((grew('TaskDuration') / span) * 100 * 100) / 100,
      scriptMsPerSec: Math.round((grew('ScriptDuration') / span) * 10000) / 10,
      styleRecalcsPerSec: per(grew('RecalcStyleCount')),
      layoutsPerSec: per(grew('LayoutCount')),
    },
    processes: args.display
      ? procs
          .filter(p => p.type === 'Tab' || p.type === 'GPU')
          .map(p => ({
            type: p.type === 'Tab' ? 'renderer' : 'gpu',
            cpuPercent: Math.round(p.cpu * 10) / 10,
            wakeupsPerSec: p.wakeups,
          }))
      : undefined,
  };

  if (args.json) console.log(JSON.stringify(report));
  else {
    console.log(`== ${variant}${args.away ? ' away' : ''}${args.display ? ' display' : ' headless'}, ${secs} s`);
    console.log('rAF callbacks/s', report.rafPerSec);
    for (const s of report.rafSites) console.log('  ', s.perSec, s.name);
    console.log('canvas draw calls/s', Object.fromEntries(report.canvasDrawsPerSec.map(d => [d.name, d.perSec])));
    console.log('canvases', JSON.stringify(report.canvases));
    console.log('running animations', JSON.stringify(report.runningAnimations));
    console.log('trace/s', report.tracePerSec);
    const m = report.mainThread;
    console.log(
      'main thread busy %',
      m.busyPercent,
      'script ms/s',
      m.scriptMsPerSec,
      'style recalcs/s',
      m.styleRecalcsPerSec,
      'layouts/s',
      m.layoutsPerSec,
    );
    if (report.processes)
      for (const p of report.processes) console.log(p.type, `CPU ${p.cpuPercent}%`, 'idle wakeups/s', p.wakeupsPerSec);
  }
} finally {
  await L.close();
}
