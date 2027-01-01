// node tools/run-tests.ts --host-lag 150 makes the host answer every call late, so a test that reads the page before the
// host's answer has reached it fails here and not only on a busy runner. launch() does it from outside, behind the host's
// listeners, so nothing under src/host carries a delay.
import assert from 'node:assert';

// launch() reads the variable when it loads
process.env.FENMYR_HOST_DELAY = '400';
const { launch } = await import('./support/launch.ts');

const l = await launch();
try {
  const took = await l.page.evaluate(async () => {
    const start = performance.now();
    const version = await Fenmyr.version();
    return { ms: performance.now() - start, version };
  });
  // the host's timer counts whole milliseconds, so it can end up to one early by the page's finer clock
  assert.ok(took.ms >= 399, `a call took ${took.ms.toFixed(1)} ms, not the 400 the host was told to wait`);
  assert.strictEqual(typeof took.version, 'string', 'and the host still answered it');
} finally {
  await l.close();
}
