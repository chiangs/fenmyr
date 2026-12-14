// A picture kept as a file: named by what is in it, so the same picture is one file, and whole, so a board can let go of
// its own copy. No app runs here; paths.ts reads XDG_DATA_HOME, so it is set before mediaKeep.ts is imported.
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { errorReply } from '../src/shared/hostError.ts';
import { checks } from './support/checks.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-keep-'));
process.env.XDG_DATA_HOME = root;
const { keepMedia } = await import('../src/host/mediaKeep.ts');
const { sweepMedia } = await import('../src/host/storage.ts');
const { default: P } = await import('../src/host/paths.ts');
for (const d of [P.boardsDir, P.templatesDir]) fs.mkdirSync(d, { recursive: true });

const c = checks();
const url = (type: string, bytes: Buffer) => `data:${type};base64,${bytes.toString('base64')}`;
const fileOf = (address: string) => path.join(P.mediaDir, address.replace('fenmyrmedia://media/', ''));
const files = () => fs.readdirSync(P.mediaDir).sort();
const picture = crypto.randomBytes(300_001);

await c.check('a picture is one file named by its content, byte for byte', () => {
  const address = keepMedia(url('image/png', picture)),
    hash = crypto.createHash('sha256').update(picture).digest('hex');
  assert.equal(address, `fenmyrmedia://media/${hash}.png`);
  assert(fs.readFileSync(fileOf(address)).equals(picture));
  assert.equal(keepMedia(url('image/png', picture)), address);
  assert.deepEqual(files(), [`${hash}.png`]);
});

await c.check('a recording keeps its type behind the codec, and an svg that is words is kept too', () => {
  assert.match(keepMedia(url('audio/webm;codecs=opus', Buffer.from('sound'))), /\.weba$/);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>é</text></svg>',
    address = keepMedia(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  assert.equal(fs.readFileSync(fileOf(address), 'utf8'), svg);
});

await c.check('what is no whole picture is refused and leaves no file', () => {
  const before = files(),
    whole = url('image/png', picture);
  for (const bad of [
    '',
    'https://example.com/a.png',
    'data:text/html,<b>hi</b>',
    'data:image/png;base64,',
    `${whole.slice(0, 5000)}!${whole.slice(5000)}`,
    `${whole.slice(0, 5000)}=${whole.slice(5000)}`,
    'data:image/svg+xml,%E0%A4%A',
  ])
    assert.throws(
      () => keepMedia(bad),
      e => errorReply(e).code === 'bad-args',
      bad.slice(0, 40),
    );
  assert.deepEqual(files(), before);
});

await c.check('a file that was damaged on the disk is written again', () => {
  const file = fileOf(keepMedia(url('image/png', picture)));
  fs.writeFileSync(file, picture.subarray(0, 100));
  keepMedia(url('image/png', picture));
  assert(fs.readFileSync(file).equals(picture));
});

await c.check('an old unused file that is kept again outlives the sweep', () => {
  const file = fileOf(keepMedia(url('image/png', picture))),
    old = new Date(Date.now() - 5 * 86400 * 1000);
  fs.utimesSync(file, old, old);
  keepMedia(url('image/png', picture));
  sweepMedia([]);
  assert(fs.existsSync(file));
  fs.utimesSync(file, old, old);
  sweepMedia([]);
  assert(!fs.existsSync(file), 'and goes once it is old and still unused');
});

fs.rmSync(root, { recursive: true, force: true });
c.done();
