// Only a server on this computer can be the local model's: which addresses pass, which one is read from the file, and
// which one setServer keeps. No window, and nothing is ever sent to the usual address.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HostError } from '../src/shared/hostError.ts';
import { checks } from './support/checks.ts';
import { ollamaStandIn } from './support/ollamaStandIn.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-ollama-address-')));
process.env.HOME = work;
process.env.USERPROFILE = work;
process.env.XDG_DATA_HOME = work;
const file = path.join(work, 'fenmyr', 'local-server.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
const server = await ollamaStandIn();
server.models([{ tag: 'm', window: 8_000 }]);
const keep = (text: string) => fs.writeFileSync(file, text);
keep(JSON.stringify({ address: server.address }));

const { checkAddress } = await import('../src/host/ollama.ts');
const { serverAddress, setServer } = await import('../src/host/localModels.ts');

const USUAL = 'http://127.0.0.1:11434';
const host = (address: string) => new URL(address).host;
const badArgs = (e: unknown) => e instanceof HostError && e.code === 'bad-args';

const here = [
  'http://localhost',
  'https://localhost',
  'http://localhost:11434',
  'http://localhost/',
  'http://127.0.0.1:11434',
  'http://127.0.0.1:11434/',
  '  http://127.0.0.1:11434  ',
  'https://127.0.0.1:443',
  'http://127.9.8.7:1',
  'http://127.255.255.254',
  'http://[::1]',
  'http://[::1]:11434/',
  'https://[::1]:8080',
];
const elsewhere = [
  'http://192.168.1.5:11434',
  'https://example.com',
  'http://0.0.0.0:11434',
  'http://10.0.0.1',
  'http://128.0.0.1',
  'http://[::2]',
  'http://[::]',
  'http://localhost.example.com',
  'http://127.0.0.1.example.com',
  'http://127.example.com',
  'http://notlocalhost',
  'http://my-localhost',
  'http://1127.0.0.1.example',
  'http://127.0.0.1@example.com',
  'http://localhost@example.com',
  'http://example.com#@localhost',
  'http://example.com?@localhost',
  'http://user@localhost',
  'http://user:secret@127.0.0.1:11434',
  'http://:secret@localhost',
  'file:///tmp/ollama',
  'file://localhost/',
  'ftp://localhost',
  'ws://localhost:11434',
  'http://localhost/api',
  'http://localhost:11434/v1/',
  'http://localhost//',
  'http://localhost/?',
  'http://localhost?a=1',
  'http://localhost/#',
  'http://localhost#top',
  'localhost:11434',
  '127.0.0.1:11434',
  'words',
  'the server on this computer',
  '',
  '   ',
];

const c = checks();
await c.check('an address on this computer passes, with its scheme and port', () => {
  for (const given of here) {
    const got = checkAddress(given),
      meant = new URL(given.trim());
    assert.strictEqual(got.protocol, meant.protocol, given);
    assert.strictEqual(got.host, meant.host, given);
  }
});
await c.check('anything else is bad-args', () => {
  for (const given of elsewhere) assert.throws(() => checkAddress(given), badArgs, JSON.stringify(given));
});
await c.check('another spelling of 127.0.0.1 is bad-args or comes back as 127.0.0.1', () => {
  for (const given of ['http://2130706433', 'http://0x7f.1', 'http://127.1', 'http://0177.0.0.1']) {
    let got: URL;
    try {
      got = checkAddress(given);
    } catch (e) {
      assert.ok(badArgs(e), `${given}: ${String(e)}`);
      continue;
    }
    assert.strictEqual(got.hostname, '127.0.0.1', given);
  }
});
await c.check('the address is the file’s', () => {
  for (const address of [server.address, 'http://localhost:1234', 'http://[::1]:5']) {
    keep(JSON.stringify({ address }));
    assert.strictEqual(serverAddress().host, host(address));
  }
});
await c.check('and the usual one when the file is missing, damaged or names another computer', () => {
  fs.rmSync(file, { force: true });
  assert.strictEqual(serverAddress().origin, USUAL, 'no file');
  const damaged = [
    '',
    '{',
    'null',
    '[]',
    '"http://localhost:1"',
    '{}',
    '{"address":5}',
    '{"address":["http://localhost:1"]}',
    '{"address":""}',
    '{"address":"http://192.168.1.5:11434"}',
    '{"address":"http://127.0.0.1@example.com"}',
    '{"address":"http://localhost/api"}',
  ];
  for (const text of damaged) {
    keep(text);
    assert.strictEqual(serverAddress().origin, USUAL, text);
  }
});
// '' is left out: it removes the file and then asks the usual address, which a test must never call
await c.check('setServer keeps an address on this computer, and says what answers there', async () => {
  fs.rmSync(file, { force: true });
  const state = await setServer(server.address);
  assert.strictEqual(host(state.address), host(server.address));
  assert.deepStrictEqual({ answers: state.answers, models: state.models }, { answers: true, models: 1 });
  assert.strictEqual(serverAddress().host, host(server.address));
  assert.ok(fs.readFileSync(file, 'utf8').includes(host(server.address)), 'it is in the file');
});
await c.check('setServer refuses a bad one as bad-args, and the old one stays', async () => {
  await setServer(server.address);
  const before = fs.readFileSync(file, 'utf8');
  for (const bad of [
    'http://192.0.2.1:1',
    'http://localhost.example.com:1',
    'http://localhost:1/api',
    'words',
    '  x',
  ]) {
    await assert.rejects(async () => setServer(bad), badArgs, bad);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), before, bad);
    assert.strictEqual(serverAddress().host, host(server.address), bad);
  }
});
await server.close();
fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('OLLAMA ADDRESS OK');
