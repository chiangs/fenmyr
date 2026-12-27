// tools/idle-probe.ts --away reads 0 for a window at rest: it waits for the frame loop that going away wakes to stop
// before it counts. A loop that never stops is reported at the wait's limit, and doesn't hang it.
import assert from 'node:assert';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { countFrames, untilFramesStop } from '../tools/idleRest.ts';
import { checks } from './support/checks.ts';
import { launch, ROOT } from './support/launch.ts';

const c = checks();
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

await c.check('the probe reads 0 for a window at rest', async () => {
  const probe = ['tools/idle-probe.ts', '--away', '--json', '--secs', '2'];
  const { stdout } = await promisify(execFile)(process.execPath, probe, { cwd: ROOT });
  const report: unknown = JSON.parse(stdout);
  assert.ok(isRecord(report), 'the probe prints an object');
  const { rest, rafTotal, rafPerSec, lastRafMs, tracePerSec } = report;
  const trace = isRecord(tracePerSec) ? tracePerSec : {};
  const read = {
    stopped: isRecord(rest) ? rest.stopped : undefined,
    rafTotal,
    rafPerSec,
    lastRafMs,
    DrawFrame: trace.DrawFrame,
    // the burst's own frames show in these two and not in DrawFrame, so they say whether the trace holds the wait too
    BeginMainThreadFrame: trace.BeginMainThreadFrame,
    Commit: trace.Commit,
  };
  const atRest = {
    stopped: true,
    rafTotal: 0,
    rafPerSec: 0,
    lastRafMs: null,
    DrawFrame: 0,
    BeginMainThreadFrame: 0,
    Commit: 0,
  };
  assert.deepStrictEqual(read, atRest, `the probe read ${JSON.stringify(read)}`);
});

// calm, as Myra otherwise draws all the time in a watched window, and the page would never stop by itself
const l = await launch({ settings: { myraCalm: 'calm' }, prepare: countFrames });
try {
  await c.check('a frame loop that never stops is reported at the limit, and one that ends is waited out', async () => {
    const loop = await l.page.evaluateHandle(() => {
      const state = { on: true };
      const tick = () => {
        if (state.on) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return state;
    });
    const running = await untilFramesStop(l.page, { quietMs: 300, limitMs: 1200 });
    assert.strictEqual(running.stopped, false, 'the loop is still running at the limit');
    assert.ok(running.waitedMs >= 1200, `it waited ${running.waitedMs} ms, less than its limit`);
    await loop.evaluate(state => {
      state.on = false;
    });
    const ended = await untilFramesStop(l.page, { quietMs: 300 });
    assert.strictEqual(ended.stopped, true, 'the loop has ended');
  });
} finally {
  await l.close();
}
c.done();
console.log('idleProbeRest ok');
