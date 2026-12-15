// A board or a template that holds its pictures is read with them in files, byte for byte what they were, and everything
// else in it as it was. The file as it was is kept 30 days. Stopped at any write, or with a disk that takes no more, the
// board still has every picture. Read again it is left alone. The host's modules, with no window.
import assert from 'node:assert';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { png } from './support/png.ts';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-old-'));
process.env.XDG_DATA_HOME = work;
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
const storage = await import('../src/host/storage.ts');
const c = checks();
const dir = (name: string) => path.join(work, 'fenmyr', name);
for (const d of ['boards', 'templates', 'media']) fs.mkdirSync(dir(d), { recursive: true });

const b64 = (type: string, n: number) => `data:${type};base64,${randomBytes(n).toString('base64')}`;
const PHOTO = b64('image/jpeg', 90_001),
  GREY = png(64, 48),
  MEMO = b64('audio/webm', 5_000),
  STILL = b64('image/jpeg', 700),
  IN_DOC = b64('image/webp', 1_234),
  SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg">é</svg>')}`;
const at = { x: 1, y: 2, w: 3, h: 4 };
const old = (id: string) => ({
  id,
  v: 4,
  name: 'Old',
  someNewField: { deep: [1, null, 'x'] },
  cards: [
    { id: 'i', type: 'image', ...at, src: PHOTO, unknownPart: 7 },
    { id: 'i2', type: 'image', ...at, src: GREY },
    { id: 'm', type: 'audio', ...at, src: MEMO, wave: [0.1, 0.2] },
    { id: 'v', type: 'video', ...at, src: 'fenmyrmedia://media/clip.mp4', poster: STILL },
    { id: 'b', type: 'box', ...at, src: SVG },
    {
      id: 'd',
      type: 'doc',
      ...at,
      doc: { type: 'doc', content: [{ type: 'image', attrs: { src: IN_DOC, alt: null } }] },
    },
    { id: 'n', type: 'note', ...at, text: `a person's words: ${GREY}` },
    { id: 'odd', type: 'image', ...at, src: 'data:image/heic;base64,AAAA' },
    { id: 'st', type: 'stamp', ...at, src: 'stamps/star.png' },
  ],
  tray: [{ id: 't', type: 'image', ...at, src: PHOTO }],
});
const bytesOf = (url: string) =>
  url.includes(';base64,')
    ? Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
    : Buffer.from(decodeURIComponent(url.slice(url.indexOf(',') + 1)));
const file = (id: string, kind = 'boards') => path.join(dir(kind), `${id}.json`);
const write = (id: string, kind = 'boards', more = {}) => {
  fs.writeFileSync(file(id, kind), JSON.stringify({ ...old(id), ...more }));
  const then = new Date('2026-01-02T03:04:05Z');
  fs.utimesSync(file(id, kind), then, then);
};
const originals = () =>
  fs.existsSync(dir('originals'))
    ? fs
        .readdirSync(dir('originals'), { recursive: true, withFileTypes: true })
        .filter(e => e.isFile())
        .map(e => path.join(e.parentPath, e.name))
    : [];
// each address in what was read, put back as the picture its file holds, so the whole can be compared with what it was
const whole = (read: unknown, was: unknown): unknown => {
  if (Array.isArray(read)) return read.map((x, i) => whole(x, Array.isArray(was) ? was[i] : undefined));
  if (typeof read === 'string' && read.startsWith('fenmyrmedia://media/') && typeof was === 'string' && was !== read) {
    const bytes = fs.readFileSync(path.join(dir('media'), path.basename(read)));
    return bytes.equals(bytesOf(was)) ? was : `other bytes: ${read}`;
  }
  if (typeof read !== 'object' || read === null) return read;
  return Object.fromEntries(Object.entries(read).map(([k, x]) => [k, whole(x, Object(was)[k])]));
};
const inside = (id: string) => (fs.readFileSync(file(id), 'utf8').match(/"(src|poster)":"data:/g) ?? []).length;

await c.check('every picture is a file with the same bytes, and all else is as it was', () => {
  write('a');
  const was = fs.readFileSync(file('a'));
  const read = storage.load('a');
  assert.deepStrictEqual(whole(read, old('a')), old('a'));
  assert.equal(JSON.stringify(read).match(/fenmyrmedia:/g)?.length, 8, 'seven moved, and the video was one already');
  assert.equal(inside('a'), 1, 'only the kind that can’t be kept stays');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file('a'), 'utf8')), read, 'and the file holds what was read');
  assert.equal(fs.readdirSync(dir('media')).length, 6, 'the photo on two cards is one file');
  assert.equal(fs.statSync(file('a')).mtime.toISOString(), '2026-01-02T03:04:05.000Z', 'its date is as it was');
  assert.equal(originals().length, 1);
  assert(fs.readFileSync(originals()[0] ?? '').equals(was), 'the file as it was is kept');
});

await c.check('read again it is left alone', () => {
  const { ino } = fs.statSync(file('a'));
  storage.load('a');
  assert.equal(fs.statSync(file('a')).ino, ino);
  assert.equal(originals().length, 1);
});

await c.check('a template is read the same way', () => {
  write('t', 'templates');
  assert.deepStrictEqual(whole(storage.templates()[0], old('t')), old('t'));
  assert.equal(originals().length, 2);
});

await c.check('stopped at any write, the board still has every picture', () => {
  const real = { write: fs.writeFileSync, rename: fs.renameSync };
  let writes = 0,
    stopAt = 0;
  const counted =
    <A extends unknown[]>(fn: (...a: A) => void) =>
    (...a: A) => {
      if (++writes >= stopAt) throw new Error('ENOSPC');
      fn(...a);
    };
  let finished = false;
  for (stopAt = 1; !finished; stopAt++) {
    fs.rmSync(dir('media'), { recursive: true, force: true });
    write('s');
    writes = 0;
    fs.writeFileSync = counted(real.write);
    fs.renameSync = counted(real.rename);
    let read: unknown;
    try {
      read = storage.load('s');
    } finally {
      fs.writeFileSync = real.write;
      fs.renameSync = real.rename;
    }
    finished = writes < stopAt;
    assert.deepStrictEqual(whole(read, old('s')), old('s'), `what is read, stopped at write ${stopAt}`);
    const left: unknown = JSON.parse(fs.readFileSync(file('s'), 'utf8'));
    assert.deepStrictEqual(whole(left, old('s')), old('s'), `and the file, stopped at write ${stopAt}`);
    assert.deepStrictEqual(whole(storage.load('s'), old('s')), old('s'), 'the next read has them all');
  }
  assert(stopAt > 10, `it was stopped ${stopAt} times`);
});

await c.check('an original goes after 30 days, and until then what it names is kept', () => {
  fs.rmSync(dir('originals'), { recursive: true });
  fs.rmSync(dir('boards'), { recursive: true });
  fs.mkdirSync(dir('boards'));
  const days = (f: string, n: number) => {
    const then = new Date(Date.now() - n * 86400 * 1000);
    fs.utimesSync(f, then, then);
  };
  fs.writeFileSync(path.join(dir('media'), 'clip.mp4'), 'video');
  days(path.join(dir('media'), 'clip.mp4'), 60);
  for (const f of fs.readdirSync(dir('templates'))) fs.rmSync(file(path.basename(f, '.json'), 'templates'));
  write('k');
  storage.load('k');
  storage.remove('k');
  days(originals()[0] ?? '', 29);
  storage.sweepMedia([]);
  assert.equal(originals().length, 1);
  assert(fs.existsSync(path.join(dir('media'), 'clip.mp4')), 'the video only the original names');
  days(originals()[0] ?? '', 31);
  storage.sweepMedia([]);
  assert.deepEqual(originals(), []);
  assert(!fs.existsSync(path.join(dir('media'), 'clip.mp4')));
});

c.done();
