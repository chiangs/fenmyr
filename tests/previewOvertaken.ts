// A preview's draw that a newer one has overtaken stops reading the prototype's files. Refresh is pressed twice with the
// first draw's reads held back: once they are let go, the first draw asks for nothing more, the second reads each file
// once, the page shows and no error does.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

declare global {
  interface Window {
    __overtaken: { asked: string[]; letGo: () => void };
  }
}

const { work, repo } = freshRepo('fenmyr-overtaken-');
const l = await launch();
const { page } = l;
try {
  await openPrototype(page, repo, { stack: 'html' });
  const dir = await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return b.kind === 'prototype' ? b.proto.dir : '';
  });
  fs.writeFileSync(
    path.join(repo, dir, 'index.html'),
    '<!doctype html><title>Checkout</title><link rel="stylesheet" href="style.css"><h1>Pay now</h1><script src="script.js"></script>',
  );
  await quiet(page);
  const count = (asked: string[], file: string) => asked.filter(f => f === file).length;

  // the code pane reads index.html too, as the file it shows, so the files counted below are the other two
  await page.evaluate(() => {
    const real = window.Fenmyr.protoRead,
      asked: string[] = [];
    let letGo = () => {};
    const held = new Promise<void>(done => {
      letGo = done;
    });
    window.__overtaken = { asked, letGo };
    window.Fenmyr.protoRead = o => {
      asked.push(o.file);
      return held.then(() => real(o));
    };
  });
  const asked = () => page.evaluate(() => window.__overtaken.asked);
  await page.click('[data-pv="refresh"]');
  await page.waitForFunction(() => window.__overtaken.asked.includes('index.html'));
  await page.click('[data-pv="refresh"]');
  await page.evaluate(() => window.__overtaken.letGo());
  await page.frameLocator('#pr-preview iframe').getByRole('heading', { name: 'Pay now' }).waitFor({ timeout: 20000 });
  await quiet(page);
  const all = await asked();
  assert.strictEqual(count(all, 'style.css'), 1, `only the newer draw reads the styles: ${all.join(', ')}`);
  assert.strictEqual(count(all, 'script.js'), 1, `and the script: ${all.join(', ')}`);
  assert.strictEqual(await page.locator('#pr-preview .pv-error').isVisible(), false, 'no error shows');
  assert.strictEqual(await page.locator('#pr-preview .pv-log .error').count(), 0, 'and none is logged');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('PREVIEW OVERTAKEN OK');
