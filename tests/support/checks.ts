import assert from 'node:assert';
import path from 'node:path';

type Hook = () => Promise<void> | void;

export type ChecksOptions = {
  /** The test's file name, for an annotation's title. The script being run by default. */
  file?: string;
  /** Runs inside each check, before it, so a failure here is the check's own. */
  before?: Hook;
  /** Runs after each check, whether it passed or not, to put the page back for the next. */
  after?: Hook;
  /** Prints `ok` or `FAIL` for each check as it ends, for a test that is slow enough to watch. */
  progress?: boolean;
};

// GitHub's workflow commands escape % and line ends in the message, and also : and , in a property.
const escapeData = (text: string) => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = (text: string) => escapeData(text).replace(/:/g, '%3A').replace(/,/g, '%2C');

// A test with many checks runs each on its own, so a run against an older build lists every check it fails, and the
// failure names the check: an annotation titled with it, a FAILED line that tools/flakes-log.ts reads, and an assertion
// that lists the names. Call done() last.
export function checks({
  file = path.basename(process.argv[1] ?? 'test'),
  before,
  after,
  progress,
}: ChecksOptions = {}) {
  const failed: { name: string; message: string }[] = [];
  let ran = 0;

  async function check(name: string, run: Hook) {
    ran++;
    try {
      await before?.();
      await run();
      if (progress) console.log(`ok    ${name}`);
    } catch (e) {
      failed.push({ name, message: e instanceof Error ? e.message : String(e) });
      if (progress) console.log(`FAIL  ${name}`);
    }
    await after?.();
  }

  function done() {
    if (!failed.length) return;
    for (const { name, message } of failed) {
      console.log(`::error title=${escapeProperty(`${file} › ${name}`)}::${escapeData(message)}`);
      console.log(`FAILED ${name}: ${message}`);
    }
    assert.fail(`${failed.length} of ${ran} checks failed:\n  ${failed.map(f => f.name).join('\n  ')}`);
  }

  return { check, done };
}
