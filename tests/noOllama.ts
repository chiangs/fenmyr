// Nothing that starts the app in a test or a tool can reach an Ollama server on the computer it runs on: each points it
// somewhere else first. With a real one in reach, what Myra's menu lists would depend on whose computer it is.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

// this one starts a page of its own in Electron, and not the app
const NOT_THE_APP = ['tests/protoSeg.ts'];

const root = path.join(import.meta.dirname, '..');
const starts = ['tests', 'tools'].flatMap(dir =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter(f => f.endsWith('.ts') && !f.includes('node_modules'))
    .map(f => ({ name: `${dir}/${f}`, code: fs.readFileSync(path.join(root, dir, f), 'utf8') }))
    .filter(({ code }) => /\b_?electron\.launch\(\{/.test(code)),
);
assert.ok(starts.length > 3, 'the files that start the app were found');
assert.deepStrictEqual(
  starts.filter(({ name, code }) => !NOT_THE_APP.includes(name) && !code.includes('noOllama(')).map(f => f.name),
  [],
  'these start the app where it can reach a real Ollama: call noOllama(data) from tests/support/noOllama.ts first',
);
console.log(`NO OLLAMA OK: ${starts.length} files`);
