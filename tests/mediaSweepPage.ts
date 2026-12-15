// The clean-up the page asks for as it starts: an old media file nothing uses goes, and one that only the page knows of,
// in the cards last copied or on the stamp wheel, stays.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from './support/launch.ts';

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-sweep-page-')),
  media = path.join(data, 'fenmyr', 'media'),
  old = new Date(Date.now() - 5 * 86400 * 1000),
  left = () => fs.readdirSync(media).sort();
fs.mkdirSync(media, { recursive: true });
for (const name of ['copied.png', 'stamp.png', 'unused.png']) {
  fs.writeFileSync(path.join(media, name), 'x');
  fs.utimesSync(path.join(media, name), old, old);
}

const l = await launch({
  data,
  prepare: async context => {
    await context.addInitScript(() => {
      const src = (name: string) => `fenmyrmedia://media/${name}`;
      localStorage.setItem('fenmyr:clip', JSON.stringify({ cards: [{ type: 'image', src: src('copied.png') }] }));
      localStorage.setItem('fenmyr:wheel', JSON.stringify([{ src: src('stamp.png') }]));
    });
  },
});
const end = Date.now() + 20_000;
// sleeps on purpose: the file goes on the disk, where the page has nothing to wait on
while (left().includes('unused.png') && Date.now() < end) await new Promise(r => setTimeout(r, 100));
assert.deepEqual(left(), ['copied.png', 'stamp.png']);
await l.close();
fs.rmSync(data, { recursive: true, force: true });
