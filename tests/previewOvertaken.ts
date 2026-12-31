// A preview's draw that a newer one has overtaken stops reading the prototype's files, and an installed package's.
// Refresh is pressed twice with the first draw's reads held back: once they are let go, the first draw asks for nothing
// more, the second reads each file once, the page shows and no error does.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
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
const c = checks();

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.writeFileSync(path.join(repo, file), text);
};
const dirOf = () =>
  page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return b.kind === 'prototype' ? b.proto.dir : '';
  });

// Opens a prototype and waits until its page shows. The opening draw builds for a while with no call to the host pending,
// which quiet() can't see, and its reads would count with the ones the test watches.
async function openDrawn(options: NonNullable<Parameters<typeof openPrototype>[2]>) {
  await openPrototype(page, repo, options);
  await page.frameLocator('#pr-preview iframe').locator('h1').first().waitFor({ timeout: 30000 });
}

// Presses Refresh twice with every read held from the moment the first draw asks for `at`, and says what was asked for.
async function twice(at: string) {
  await quiet(page);
  await page.evaluate(at => {
    const { protoRead, protoModule } = window.Fenmyr,
      asked: string[] = [];
    let letGo = () => {};
    const held = new Promise<void>(done => {
      letGo = done;
    });
    window.__overtaken = { asked, letGo };
    let holding = false;
    const ask = (file: string) => {
      asked.push(file);
      holding ||= file === at;
      return holding ? held : Promise.resolve();
    };
    window.Fenmyr.protoRead = o => ask(o.file).then(() => protoRead(o));
    window.Fenmyr.protoModule = o => ask(o.file).then(() => protoModule(o));
  }, at);
  await page.click('[data-pv="refresh"]');
  await page.waitForFunction(at => window.__overtaken.asked.includes(at), at);
  await page.click('[data-pv="refresh"]');
  await page.evaluate(() => window.__overtaken.letGo());
  await page.frameLocator('#pr-preview iframe').getByRole('heading', { name: 'Pay now' }).waitFor({ timeout: 20000 });
  await quiet(page);
  assert.strictEqual(await page.locator('#pr-preview .pv-error').isVisible(), false, 'no error shows');
  assert.strictEqual(await page.locator('#pr-preview .pv-log .error').count(), 0, 'and none is logged');
  return page.evaluate(() => window.__overtaken.asked);
}
const count = (asked: string[], file: string) => asked.filter(f => f === file).length;

try {
  await c.check('the prototype’s own files', async () => {
    await openDrawn({ id: 'ph', name: 'Plain', stack: 'html' });
    write(
      `${await dirOf()}/index.html`,
      '<!doctype html><title>Plain</title><link rel="stylesheet" href="style.css"><h1>Pay now</h1><script src="script.js"></script>',
    );
    // the code pane reads index.html too, as the file it shows, so the files counted are the other two
    const asked = await twice('index.html');
    assert.strictEqual(count(asked, 'style.css'), 1, `only the newer draw reads the styles: ${asked.join(', ')}`);
    assert.strictEqual(count(asked, 'script.js'), 1, `and the script: ${asked.join(', ')}`);
  });
  await c.check('an installed package’s files', async () => {
    write('prototypes/node_modules/tiny/package.json', '{ "name": "tiny", "main": "index.js" }');
    write('prototypes/node_modules/tiny/index.js', "export { words } from './words.js';");
    write('prototypes/node_modules/tiny/words.js', "export const words = 'Pay now';");
    await openDrawn({ id: 'pr', name: 'Shop' });
    write(
      `${await dirOf()}/src/App.tsx`,
      "import { words } from 'tiny';\nexport function App() {\n  return <h1>{words}</h1>;\n}\n",
    );
    const asked = await twice('tiny/package.json');
    assert.strictEqual(count(asked, 'tiny/words.js'), 1, `only the newer draw reads on: ${asked.join(', ')}`);
  });
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('PREVIEW OVERTAKEN OK');
