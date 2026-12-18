// The process kit's sum and the tool that keeps its version in step with it. The sum leaves out the kit's data files and
// follows its code; tools/kit-stamp.ts raises the version once for each change and --check fails on a stale sum. The
// tool runs on a copy of the kit in a temporary folder, never on the kit itself.
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kitSum, readKit } from '../src/host/kitSum.ts';
import { checks } from './support/checks.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const KIT = path.join(ROOT, 'src', 'kit', 'process');
const TOOL = path.join(ROOT, 'tools', 'kit-stamp.ts');
const c = checks();

const files = readKit(KIT);
const sum = kitSum(files);
const code = 'engine/flow.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-stamp-'));
const copy = path.join(tmp, 'process');
fs.cpSync(KIT, copy, { recursive: true });
const tool = (...args: string[]) => spawnSync(process.execPath, [TOOL, '--kit', copy, ...args], { encoding: 'utf8' });
const stamp = () => {
  const parsed: unknown = JSON.parse(fs.readFileSync(path.join(copy, 'kit.json'), 'utf8'));
  assert.ok(typeof parsed === 'object' && parsed !== null);
  const out: Record<string, unknown> = { ...parsed };
  return out;
};
const versionOf = () => stamp().v;
const edit = (line: string) => fs.appendFileSync(path.join(copy, code), `${line}\n`);

try {
  await c.check('the sum leaves out kit.json, flow.json and tweaks.json', () => {
    for (const data of ['kit.json', 'flow.json', 'tweaks.json']) {
      assert.ok(data in files, `the kit has ${data}`);
      assert.equal(kitSum({ ...files, [data]: `${files[data]} changed` }), sum, `changing ${data}`);
      const { [data]: _, ...without } = files;
      assert.equal(kitSum(without), sum, `leaving out ${data}`);
    }
  });

  await c.check('changing, adding or removing a code file changes the sum', () => {
    assert.notEqual(kitSum({ ...files, [code]: `${files[code]}// x\n` }), sum, 'a changed file');
    assert.notEqual(kitSum({ ...files, 'engine/new.ts': '' }), sum, 'an added file');
    const { [code]: _, ...without } = files;
    assert.notEqual(kitSum(without), sum, 'a removed file');
    const moved = Object.fromEntries(
      Object.entries(files).map(([f, text]) => [f === code ? 'engine/flow2.ts' : f, text]),
    );
    assert.notEqual(kitSum(moved), sum, 'a renamed file');
  });

  await c.check('the sum is the same with \\r\\n line ends and in any key order', () => {
    const crlf = Object.fromEntries(Object.entries(files).map(([f, text]) => [f, text.replace(/\n/g, '\r\n')]));
    assert.equal(kitSum(crlf), sum);
    assert.equal(kitSum(Object.fromEntries(Object.entries(files).reverse())), sum);
  });

  await c.check('readKit gives paths with / and skips dot files', () => {
    assert.ok(code in files, `readKit lists ${code}`);
    fs.writeFileSync(path.join(copy, 'engine', '.DS_Store'), 'x');
    assert.equal(kitSum(readKit(copy)), sum);
  });

  await c.check('a kit.json with no sum is given one at its version', () => {
    fs.writeFileSync(path.join(copy, 'kit.json'), '{ "v": 1 }\n');
    assert.notEqual(tool('--check').status, 0, '--check fails with no sum');
    assert.equal(tool().status, 0);
    assert.deepEqual(stamp(), { v: 1, sum });
    assert.equal(tool('--check').status, 0, '--check passes once stamped');
  });

  await c.check('--check fails on a stale sum and names the fix', () => {
    edit('// a change');
    const run = tool('--check');
    assert.equal(run.status, 1);
    assert.match(run.stderr, /run node tools\/kit-stamp\.ts/);
    assert.equal(versionOf(), 1, '--check writes nothing');
  });

  await c.check('the tool raises v once for each change to the code, never for none', () => {
    assert.equal(tool().status, 0);
    assert.equal(versionOf(), 2, 'after the first change');
    assert.equal(tool().status, 0);
    assert.equal(versionOf(), 2, 'run again with no change');
    assert.equal(tool('--check').status, 0, '--check passes once stamped');
    edit('// another change');
    assert.equal(tool().status, 0);
    assert.deepEqual(stamp(), { v: 3, sum: kitSum(readKit(copy)) });
    fs.writeFileSync(path.join(copy, 'flow.json'), '{}\n');
    assert.equal(tool().status, 0);
    assert.equal(versionOf(), 3, 'a change to flow.json alone');
  });

  await c.check('the tool keeps kit.json’s other keys and refuses a version below 1', () => {
    fs.writeFileSync(path.join(copy, 'kit.json'), JSON.stringify({ v: 3, sum: 'old', note: 'kept' }));
    assert.equal(tool().status, 0);
    assert.deepEqual(stamp(), { v: 4, sum: kitSum(readKit(copy)), note: 'kept' });
    fs.writeFileSync(path.join(copy, 'kit.json'), JSON.stringify({ v: 0, sum: 'old' }));
    assert.notEqual(tool().status, 0);
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
c.done();
