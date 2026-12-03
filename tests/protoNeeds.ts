// A prototype needs Myra's thinking and Claude Code. Without either, every way in says so in one dialog before any
// project, folder or board is made, and putting it right goes on to the repo step: Templates → Prototype, and a new
// board in a prototyping folder. The Prototype row says what it needs.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { type Launched, launch } from './support/launch.ts';
import { SEEDED, seedLibrary, stored } from './support/library.ts';
import { still } from './support/settled.ts';

const PROTOTYPES = { id: 'pf', name: 'Prototypes', project: 'p1', open: true, kind: 'prototyping' as const };
const OFF = 'My thinking is off. I build prototypes with Claude Code, so I need it on before we start.';
const MISSING = 'I build prototypes with Claude Code, and I can’t find it on this computer.';
const GUIDE = 'https://github.com/chiangs/fenmyr#connections';
// GitHub makes the anchor from the README's heading, so renaming the heading breaks the link silently
const README = fs.readFileSync(path.join(import.meta.dirname, '..', 'README.md'), 'utf8');
assert.match(README, /^## Connections$/m, 'the README has no "## Connections" heading for Show me how to connect');

async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}

// Board a is in Shop, a project with no repo, so going on from the dialog reaches the repo step, which makes nothing
async function start(opts: Parameters<typeof launch>[0]): Promise<Launched> {
  const l = await launch({ boards: SEEDED, open: 'a', ...opts });
  await seedLibrary(l.page, [PROTOTYPES]);
  await l.page.evaluate(() => {
    const opened: string[] = [];
    Reflect.set(window, 'opened', opened);
    window.Fenmyr.openURL = async (url: string) => {
      opened.push(url);
      return true;
    };
  });
  return l;
}

// the first look for Claude Code at start is over once the Claude Code row says whether it is ready
const checked = (page: Page, found: boolean) =>
  page.waitForFunction(
    found =>
      [...document.querySelectorAll('#conns .conn')].some(
        r =>
          r.textContent?.startsWith('Claude Code') &&
          !r.textContent.includes('checking') &&
          r.classList.contains('on') === found,
      ),
    found,
  );

const dialog = (page: Page) =>
  page.evaluate(() => {
    const d = document.querySelector('.tdlg.pn');
    return d
      ? {
          text: d.querySelector('.pn-say')?.textContent ?? '',
          buttons: [...d.querySelectorAll('button')].map(b => b.textContent ?? ''),
          focused: document.activeElement?.textContent ?? '',
        }
      : null;
  });

const counts = async (page: Page) => {
  const s = await stored(page);
  return { projects: s.projects.length, folders: s.folders.length, boards: s.boards.length };
};

async function fromTemplates(page: Page) {
  await page.click('#tools [data-add="tpl"]');
  await page.waitForFunction(() => document.getElementById('tplPick')?.classList.contains('on'));
  await still(page);
  await page.click('#tplPick [data-prototype]');
}

async function fromFolder(page: Page) {
  const head = '#boards .node.folder:has(.fname:text-is("Prototypes")) .node-head';
  await page.hover(head);
  await page.click(`${head} [data-a="add"]`);
}

const thinking = (page: Page) =>
  page.evaluate(() => ({
    saved: JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}').ai,
    switches: [...document.querySelectorAll<HTMLInputElement>('[data-set="ai"]')].map(t => t.checked),
  }));

// Thinking off, with the stand-in Claude Code found
const off = await start({ claude: true, settings: { ai: false } });
try {
  const { page } = off;
  await checked(page, true);
  const before = await counts(page);

  await check('the Prototype row says what a prototype needs', async () => {
    await page.click('#tools [data-add="tpl"]');
    await page.waitForFunction(() => document.getElementById('tplPick')?.classList.contains('on'));
    const line = await page.textContent('#tplPick [data-prototype] small');
    assert.strictEqual(
      line,
      'A clickable prototype Myra codes from your screens and notes. Needs Claude Code and git. GitHub is optional.',
    );
    await page.click('#tools [data-add="tpl"]');
    await page.waitForFunction(() => !document.getElementById('tplPick')?.classList.contains('on'));
  });

  await check('Templates → Prototype with thinking off asks first and makes nothing', async () => {
    await fromTemplates(page);
    await page.waitForSelector('.tdlg.pn');
    assert.deepStrictEqual(await dialog(page), {
      text: OFF,
      buttons: ['Cancel', 'Turn on my thinking'],
      focused: 'Turn on my thinking',
    });
    assert.strictEqual(await page.$('.tdlg.rl, .tdlg.sp, #npName'), null, 'no repo, project or name step behind it');
    await page.click('.tdlg.pn [data-need="cancel"]');
    await page.waitForSelector('.tdlg.pn', { state: 'detached' });
    assert.deepStrictEqual(await counts(page), before, 'Cancel made no project, folder or board');
    assert.deepStrictEqual(
      await thinking(page),
      { saved: false, switches: [false, false] },
      'Cancel left thinking off',
    );
  });

  await check('a new board in a prototyping folder with thinking off asks first', async () => {
    await fromFolder(page);
    await page.waitForSelector('.tdlg.pn');
    assert.strictEqual((await dialog(page))?.text, OFF);
    assert.strictEqual(await page.$('.tdlg.rl, #npName'), null, 'no repo or name step behind it');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.tdlg.pn', { state: 'detached' });
    assert.deepStrictEqual(await counts(page), before);
  });

  await check('Turn on my thinking turns on the Settings switch and goes on to the repo step', async () => {
    await fromTemplates(page);
    await page.waitForSelector('.tdlg.pn');
    await page.click('.tdlg.pn [data-need="think"]');
    await page.waitForSelector('.tdlg.rl');
    assert.strictEqual(await page.$('.tdlg.pn'), null);
    assert.match((await page.textContent('.tdlg.rl h3')) ?? '', /Repo for “Shop”/);
    assert.deepStrictEqual(await thinking(page), { saved: true, switches: [true, true] });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.tdlg.rl', { state: 'detached' });
    assert.deepStrictEqual(await counts(page), before, 'nothing made before the repo is linked');
  });

  assert.deepStrictEqual(off.errors, [], 'no errors on the page');
} finally {
  await off.close();
}

// Thinking on, and Claude Code nowhere: not where it usually lives, and not on a PATH the login shell could find
const PATH = (process.env.PATH ?? '')
  .split(':')
  .filter(p => !p.startsWith(os.homedir()))
  .join(':');
const bare = await start({ env: { PATH } });
try {
  const { page, data } = bare;
  await checked(page, false);
  const before = await counts(page);

  await check('Templates → Prototype without Claude Code asks first and makes nothing', async () => {
    await fromTemplates(page);
    await page.waitForSelector('.tdlg.pn');
    assert.deepStrictEqual(await dialog(page), {
      text: MISSING,
      buttons: ['Cancel', 'Check again', 'Show me how to connect'],
      focused: 'Show me how to connect',
    });
    await page.click('.tdlg.pn [data-need="guide"]');
    assert.deepStrictEqual(await page.evaluate(() => Reflect.get(window, 'opened')), [GUIDE]);
    assert.ok(await page.$('.tdlg.pn'), 'the guide leaves the dialog open, to check again after');
    await page.click('.tdlg.pn [data-need="cancel"]');
    await page.waitForSelector('.tdlg.pn', { state: 'detached' });
    assert.deepStrictEqual(await counts(page), before);
  });

  await check('a new board in a prototyping folder without Claude Code asks first', async () => {
    await fromFolder(page);
    await page.waitForSelector('.tdlg.pn');
    assert.strictEqual((await dialog(page))?.text, MISSING);
    assert.strictEqual(await page.$('.tdlg.rl, #npName'), null);
    await page.click('.tdlg.pn [data-need="cancel"]');
    await page.waitForSelector('.tdlg.pn', { state: 'detached' });
    assert.deepStrictEqual(await counts(page), before);
  });

  await check(
    'Check again stays while Claude Code is missing, and goes on to the repo step once it is found',
    async () => {
      await fromTemplates(page);
      await page.waitForSelector('.tdlg.pn');
      await page.click('.tdlg.pn [data-need="recheck"]');
      await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[data-need="recheck"]')?.disabled);
      assert.strictEqual((await dialog(page))?.text, MISSING, 'still missing, so the dialog stays');
      assert.strictEqual(await page.$('.tdlg.rl'), null);
      fs.mkdirSync(path.join(data, '.local/bin'), { recursive: true });
      fs.writeFileSync(path.join(data, '.local/bin/claude'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      // the host looks again at most every 20 seconds after a miss, so Check again is pressed until it finds it
      await page.waitForFunction(
        () => {
          if (document.querySelector('.tdlg.rl')) return true;
          const b = document.querySelector<HTMLButtonElement>('[data-need="recheck"]');
          if (b && !b.disabled) b.click();
          return false;
        },
        undefined,
        { timeout: 40000, polling: 1000 },
      );
      assert.strictEqual(await page.$('.tdlg.pn'), null);
      assert.match((await page.textContent('.tdlg.rl h3')) ?? '', /Repo for “Shop”/);
      await page.keyboard.press('Escape');
      await page.waitForSelector('.tdlg.rl', { state: 'detached' });
      assert.deepStrictEqual(await counts(page), before);
    },
  );

  assert.deepStrictEqual(bare.errors, [], 'no errors on the page');
  console.log('protoNeeds: ok');
} finally {
  await bare.close();
}
