// What the demo project's add does when something goes wrong: a file that can't be read, a picture the host keeps no file
// for, a library that can't be read, and a save that fails part of the way each leave no project, folder or board, the id
// remembered as it was, and Myra saying "I couldn't add the demo project." A picture kept before a landing that fails stays
// until the media sweep. A project someone makes while an add is under way stays, whether the add works or not.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { demoPage, FAILED } from './support/demoPage.ts';
import { launch } from './support/launch.ts';
import { stored } from './support/library.ts';
import { still } from './support/settled.ts';
import { quiet, said } from './support/zipUi.ts';

const c = checks();
const l = await launch();
const { page } = l;
const { files, serve, without, add, remembered, state } = await demoPage(l);
assert.ok(await add('fixture/'), 'one demo is there to begin with, so a failed add has something to leave alone');

await c.check('a file that can’t be read changes nothing, and Myra says so', async () => {
  const before = await state(),
    id = await remembered();
  const other = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  ).toString('base64');
  const manifest = JSON.parse(Buffer.from(files['manifest.json'] ?? '', 'base64').toString());
  const noMedia = Buffer.from(JSON.stringify({ ...manifest, media: [] })).toString('base64');
  const twoPictures = Buffer.from(JSON.stringify({ ...manifest, media: ['other.png', 'missing.png'] })).toString(
    'base64',
  );
  const cases: [string, Record<string, string>][] = [
    ['without a manifest', without(['manifest.json'])],
    ['without a board', without(['boards/fx-three.json'])],
    [
      'with a board that does not read',
      { ...files, 'boards/fx-three.json': Buffer.from('{"nope":1}').toString('base64') },
    ],
    ['with a board that names a picture the manifest does not', { ...files, 'manifest.json': noMedia }],
    ['without its picture', without(['media/pixel.png'])],
    [
      'with one picture and then another that is missing',
      { ...files, 'manifest.json': twoPictures, 'media/other.png': other },
    ],
  ];
  for (const [what, found] of cases) {
    await quiet(page);
    await serve('broken/', found);
    assert.strictEqual(await add('broken/'), null, `${what}: it answers null`);
    await said(page, FAILED);
    assert.strictEqual(await state(), before, `${what}: no project, folder, board or picture is made`);
    assert.strictEqual(await remembered(), id, `${what}: the id stays`);
  }
});

await c.check(
  'a picture the host does not keep as a file stops the add, since a board never holds it as data:',
  async () => {
    const before = await state(),
      id = await remembered();
    await page.evaluate(() => {
      const real = Fenmyr.mediaKeep;
      // as a browser answers: the picture itself, in place of the address of a file
      Fenmyr.mediaKeep = async data => data;
      Reflect.set(window, 'restoreKeep', () => {
        Fenmyr.mediaKeep = real;
      });
    });
    await quiet(page);
    assert.strictEqual(await add('fixture/'), null);
    await page.evaluate(() => Reflect.get(window, 'restoreKeep')());
    await said(page, FAILED);
    assert.strictEqual(await state(), before, 'nothing is made');
    assert.strictEqual(await remembered(), id);
  },
);

await c.check('a library that can’t be read is not added to', async () => {
  const before = await state(),
    id = await remembered();
  await page.evaluate(() => {
    const real = Fenmyr.list;
    Fenmyr.list = async () => {
      throw new Error('the folder is not there');
    };
    Reflect.set(window, 'restoreList', () => {
      Fenmyr.list = real;
    });
  });
  await quiet(page);
  assert.strictEqual(await add('fixture/'), null);
  await page.evaluate(() => Reflect.get(window, 'restoreList')());
  await said(page, FAILED);
  assert.strictEqual(await state(), before, 'nothing is made');
  assert.strictEqual(await remembered(), id);
});

await c.check('a save that fails part of the way takes back the project and what it saved', async () => {
  const before = await state(),
    id = await remembered();
  await page.evaluate(() => {
    const real = Fenmyr.save;
    let n = 0;
    Fenmyr.save = async b => {
      if (++n === 2) throw new Error('the disk is full');
      return real(b);
    };
    Reflect.set(window, 'restoreSave', () => {
      Fenmyr.save = real;
    });
  });
  await quiet(page);
  assert.strictEqual(await add('fixture/'), null);
  await page.evaluate(() => Reflect.get(window, 'restoreSave')());
  await said(page, FAILED);
  await still(page);
  assert.strictEqual(await state(), before, 'the project, its folder and the board saved before the failure are gone');
  assert.strictEqual(await remembered(), id);
});

await c.check('a project made while a failing add is under way stays', async () => {
  // a file missing, found while the add is still reading
  await serve('broken/', without(['boards/fx-three.json']));
  await page.evaluate(() => Reflect.set(window, 'lag', 300));
  const adding = page.evaluate(() => window.__fenmyr.addDemoProject('broken/'));
  await page.evaluate(() => window.__fenmyr.createProject('Made while reading'));
  assert.strictEqual(await adding, null);
  await page.evaluate(() => Reflect.set(window, 'lag', undefined));
  await said(page, FAILED);
  // a save that fails part of the way through the landing
  await page.evaluate(() => {
    const real = Fenmyr.save;
    let n = 0;
    Fenmyr.save = async b => {
      if (++n === 1) await window.__fenmyr.createProject('Made while landing');
      if (n === 2) throw new Error('the disk is full');
      return real(b);
    };
    Reflect.set(window, 'restoreSave', () => {
      Fenmyr.save = real;
    });
  });
  await quiet(page);
  assert.strictEqual(await add('fixture/'), null);
  await page.evaluate(() => Reflect.get(window, 'restoreSave')());
  await said(page, FAILED);
  await still(page);
  const names = (await stored(page)).projects.map(p => p.name);
  assert.ok(names.includes('Made while reading'), `the project made while reading is still there: ${names.join(', ')}`);
  assert.ok(names.includes('Made while landing'), `the project made while landing is still there: ${names.join(', ')}`);
  assert.ok(!names.includes('Demo project 2'), `the failed add left no project: ${names.join(', ')}`);
});

await l.close();
c.done();
