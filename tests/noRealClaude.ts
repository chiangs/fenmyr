// No app a test starts can find the Claude Code of the computer it runs on, which would ask it real questions on that
// person's account. With no stand-in, the app asks the login shell, so each app is given a shell that knows of none.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { standIn } from './support/standIn.ts';

// this one starts a page of its own in Electron, and not the app
const NOT_THE_APP = ['tests/protoSeg.ts'];
const root = path.join(import.meta.dirname, '..');
const c = checks();

await c.check('every file that starts the app gives it that shell', () => {
  const starts = ['tests', 'tools'].flatMap(dir =>
    fs
      .readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' })
      .filter(f => f.endsWith('.ts') && !f.includes('node_modules'))
      .map(f => ({ name: `${dir}/${f}`, code: fs.readFileSync(path.join(root, dir, f), 'utf8') }))
      .filter(({ code }) => /\b_?electron\.launch\(\{/.test(code)),
  );
  assert.ok(starts.length > 3, 'the files that start the app were found');
  assert.deepStrictEqual(
    starts
      .filter(({ name, code }) => !NOT_THE_APP.includes(name) && !code.includes('...NO_REAL_CLAUDE'))
      .map(f => f.name),
    [],
    'these can find a real Claude Code: add ...NO_REAL_CLAUDE from tests/support/noRealClaude.ts to their env',
  );
});

await c.check('a question asked with no stand-in ends there, though the computer has a Claude Code', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-no-claude-')),
    started = path.join(work, 'started');
  // the computer's own: a shell that finds a Claude Code, which leaves a file when it is started
  const claude = standIn(work, 'claude', 'sh', `echo "$@" >> '${started}'\n`);
  const shell = standIn(work, 'shell', 'sh', `echo '${claude}'\n`);
  const own = process.env.SHELL;
  process.env.SHELL = shell;
  const l = await launch({ settings: { ai: true } });
  try {
    const code = await l.page.evaluate(() =>
      window.Fenmyr.connections().then(({ claude }) => (claude ? 'it was found' : 'none')),
    );
    assert.strictEqual(code, 'none');
    assert.ok(!fs.existsSync(started), 'and it was never started');
  } finally {
    await l.close();
    if (own === undefined) delete process.env.SHELL;
    else process.env.SHELL = own;
    fs.rmSync(work, { recursive: true, force: true });
  }
});

c.done();
console.log('NO REAL CLAUDE OK');
