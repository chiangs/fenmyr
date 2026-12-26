// The tool that draws the demo's pictures: each svg in a folder comes out at the size it states as a WebP of the same name,
// drawn by the app's own page. And the size it reads from the svg's root.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { drawArt, sizeOfSvg } from '../tools/demo/art.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

const c = checks();
const l = await launch();
const { page } = l;

await c.check('art draws each svg at the size it states as a WebP of the same name', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-demo-art-')),
    from = path.join(dir, 'svg'),
    to = path.join(dir, 'webp');
  fs.mkdirSync(from);
  fs.writeFileSync(
    path.join(from, 'dot.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30" viewBox="0 0 40 30"><rect width="40" height="30" fill="#3a7d44"/></svg>',
  );
  fs.writeFileSync(path.join(from, 'readme.txt'), 'not a picture');
  assert.deepStrictEqual(await drawArt(page, from, to), ['dot.webp']);
  assert.deepStrictEqual(fs.readdirSync(to), ['dot.webp'], 'and nothing else');
  const webp = fs.readFileSync(path.join(to, 'dot.webp'));
  assert.deepStrictEqual([webp.toString('ascii', 0, 4), webp.toString('ascii', 8, 12)], ['RIFF', 'WEBP']);
  const kind = webp.toString('ascii', 12, 16),
    size =
      kind === 'VP8X'
        ? [1 + webp.readUIntLE(24, 3), 1 + webp.readUIntLE(27, 3)]
        : [webp.readUInt16LE(26) & 0x3fff, webp.readUInt16LE(28) & 0x3fff];
  assert.deepStrictEqual(size, [40, 30], 'at the size the svg states');
  assert.deepStrictEqual(sizeOfSvg('<svg width="800px" height="400">'), { w: 800, h: 400 });
  assert.throws(() => sizeOfSvg('<svg viewBox="0 0 10 10">'), /states no width and height/);
  fs.rmSync(dir, { recursive: true, force: true });
});

await l.close();
c.done();
