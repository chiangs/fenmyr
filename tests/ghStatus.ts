// What Settings learns from gh about the GitHub sign-ins, in plain Node with a stand-in gh for each case: a current gh
// with and without an account, one too old for `--json`, one that stops, and one that fails with its own error (#1072).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { errorReply } from '../src/shared/hostError.ts';
import { checks } from './support/checks.ts';
import { standIn } from './support/standIn.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-gh-status-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
const { status } = await import('../src/host/gh.ts');

const PATH = process.env.PATH ?? '';
const signedIn = '{"hosts":{"github.com":[{"state":"success","active":true,"host":"github.com","login":"ann-lee"}]}}';

// a gh that answers `auth status --json hosts` with `answer` and `--version` with `version`
function gh(name: string, version: string, answer: string) {
  const bin = path.join(work, name);
  const at = standIn(
    bin,
    'gh',
    'sh',
    `case "$*" in
  "--version") echo "gh version ${version}"; echo "https://github.com/cli/cli/releases/tag/v${version}" ;;
  "auth status --json hosts") ${answer} ;;
esac
`,
  );
  process.env.PATH = `${bin}${path.delimiter}${PATH}`;
  return at;
}

const thrown = async () => {
  try {
    await status();
  } catch (e) {
    return e;
  }
  return assert.fail('status() should have thrown');
};
const wordsOf = (e: unknown) => errorReply(e).message;

const c = checks();
try {
  await c.check('a current gh lists its accounts', async () => {
    gh('current', '2.89.0 (2026-03-26)', `echo '${signedIn}'`);
    assert.deepStrictEqual(await status(), {
      kind: 'ready',
      accounts: [{ host: 'github.com', login: 'ann-lee', active: true, ok: true }],
    });
  });

  await c.check('a current gh with no account reads as signed out, not as an error', async () => {
    gh('signedOut', '2.89.0', `echo '{"hosts":{}}'; echo "You are not logged into any GitHub hosts." >&2`);
    assert.deepStrictEqual(await status(), { kind: 'ready', accounts: [] });
  });

  await c.check('a gh older than --json says its version, the one needed and where it is', async () => {
    const at = gh('old', '2.45.0 (2024-03-04)', 'echo "unknown flag: --json" >&2; exit 1');
    assert.deepStrictEqual(await status(), { kind: 'old', version: '2.45.0', needs: '2.81.0', path: at });
  });

  await c.check('a gh built from source with more after its version still reads as old', async () => {
    const at = gh('oldDev', '2.80.1-12-gabc1234', 'echo "unknown flag: --json" >&2; exit 1');
    assert.deepStrictEqual(await status(), { kind: 'old', version: '2.80.1', needs: '2.81.0', path: at });
  });

  await c.check('a current gh that fails passes on its own words, not a version', async () => {
    gh('failing', '2.89.0', 'echo "failed to read configuration: permission denied" >&2; exit 1');
    const e = await thrown();
    assert.strictEqual(errorReply(e).code, 'failed');
    assert.strictEqual(
      wordsOf(e),
      "gh couldn't check your GitHub sign-ins: failed to read configuration: permission denied",
    );
  });

  // a program ended by a signal has no exit code, which only Linux and the Mac have; Windows' stand-in is a launcher that
  // answers with the code of what it ran
  if (process.platform !== 'win32')
    await c.check('a gh that is stopped before it answers is a timeout', async () => {
      gh('stopped', '2.89.0', 'kill -TERM $$');
      const e = await thrown();
      assert.strictEqual(errorReply(e).code, 'timeout');
      assert.match(wordsOf(e), /took more than 30 seconds/);
    });

  await c.check(
    'a gh that prints something other than its list, and says nothing, is still not "too old"',
    async () => {
      gh('garbled', '2.89.0', 'echo "not json"');
      const e = await thrown();
      assert.strictEqual(wordsOf(e), "gh couldn't check your GitHub sign-ins.");
    },
  );
} finally {
  process.env.PATH = PATH;
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('GH STATUS OK');
