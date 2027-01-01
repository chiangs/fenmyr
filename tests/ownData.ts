// The test runner gives each test a data folder of its own, so one that writes where the app keeps its files never
// reaches the person's, and says what was written there. Plain Node, with no window.
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { withOwnData } from '../tools/own-data.ts';
import { checks } from './support/checks.ts';

// an address, since Windows' own paths are not ones `import` takes
const paths = new URL('../src/host/paths.ts', import.meta.url).href;
const c = checks();

await c.check('the host’s files are in the folder it is given, and what was written is named', async () => {
  let given = '';
  const { result, left } = await withOwnData(async env => {
    given = env.XDG_DATA_HOME;
    const script = `const { default: P } = await import(${JSON.stringify(paths)});
      const fs = await import('node:fs');
      fs.mkdirSync(P.support, { recursive: true });
      fs.writeFileSync(P.usageFile, '[]');
      console.log(P.usageFile);`;
    return spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: { ...process.env, ...env },
    });
  });
  assert.strictEqual(result.stdout.trim(), path.join(given, 'fenmyr', 'usage.json'), result.stderr);
  assert.deepStrictEqual(left, ['usage.json']);
  assert.strictEqual(fs.existsSync(given), false, 'and the folder is gone after');
});

await c.check('a run that writes nothing leaves nothing to name', async () => {
  assert.deepStrictEqual((await withOwnData(async () => 'ran')).left, []);
});

c.done();
console.log('OWN DATA OK');
