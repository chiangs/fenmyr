// An update that stops after it has closed Fenmyr: the copy that opens next says so in the update bar, with the
// installer's last words and where its log is, beside Update now. A page that loads again and a check for a new version
// leave it there, × puts it away, and the copy after that one says nothing. The bar holds the words at every width.
import assert from 'node:assert';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { runs } from '../src/host/updateEnded.ts';
import { isRecord } from '../src/shared/model.ts';
import { everyOfflineCard } from './fixtures/boards.ts';
import { appCopy } from './support/appCopy.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import { makeRepo } from './support/updateRepo.ts';

const c = checks();
const r = makeRepo();
r.tag('v1.0.0', r.first);
r.tag('v1.1.0', r.second);
const app = appCopy('1.0.0');
fs.writeFileSync(path.join(app.dir, 'install.json'), JSON.stringify({ repo: r.repo, commit: r.first }));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-told-'));
const open = () => launch({ dir: app.dir, data, boards: [everyOfflineCard()], open: 'every' });
const note = path.join(data, 'fenmyr', 'update-began.json');
const log = path.join(data, 'fenmyr', 'update.log');
const pidFile = path.join(r.tmp, 'pid.txt');
const go = path.join(r.tmp, 'go');
const WORDS = `The last update stopped before it finished. The new Fenmyr couldn't be put in place, so the one before it is back. Everything it did is in ${log}.`;

const bar = (page: Page) =>
  page.evaluate(() => {
    const shown = (id: string) => (document.getElementById(id)?.getClientRects().length ?? 0) > 0;
    return {
      bar: shown('upBar'),
      text: document.getElementById('ubText')?.textContent ?? '',
      go: shown('ubGo'),
      notes: shown('ubNotes'),
    };
  });
// a check for a new version, asked for and answered
const check = async (page: Page) => {
  await page.evaluate(() => document.getElementById('suCheck')?.click());
  await page.waitForFunction(() =>
    /^Version 1\.1\.0 is ready/.test(document.getElementById('suSub')?.textContent ?? ''),
  );
};
// waits on this process alone, with nothing on a page to wait for
async function until(what: string, seen: () => boolean) {
  for (const end = Date.now() + 20_000; !seen(); ) {
    if (Date.now() > end) throw new Error(`waited 20 s for ${what}`);
    // sleeps on purpose: a program of the test's own is awaited, not the page
    await new Promise(done => setTimeout(done, 50));
  }
}
try {
  // an installer that closes Fenmyr and then fails, as far as Fenmyr can tell: it ends once the app has gone
  fs.writeFileSync(
    path.join(r.repo, 'install.sh'),
    `#!/bin/bash\necho $$ > "${pidFile}"\necho "  Building Fenmyr…"\nwhile [ ! -f "${go}" ]; do sleep 0.1; done\necho "  The new Fenmyr couldn't be put in place, so the one before it is back."\nexit 1\n`,
    { mode: 0o755 },
  );
  const first = await open();
  let pid = 0;
  await c.check('Update now notes the build it leaves and the installer it started', async () => {
    assert.strictEqual(await first.page.evaluate(() => Fenmyr.updateNow('stable')), 'updating');
    await until(
      'the installer to start',
      () => fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8').trim() !== '',
    );
    pid = Number(fs.readFileSync(pidFile, 'utf8'));
    const said: unknown = JSON.parse(fs.readFileSync(note, 'utf8'));
    assert.ok(isRecord(said));
    assert.strictEqual(said.pid, pid);
    assert.ok(typeof said.build === 'string' && said.build !== '', 'a build');
  });
  // Playwright calls the app closed once what it started has ended too, so the installer goes on when the app itself has
  const gone = once(first.app.process(), 'exit');
  const closing = first.close();
  await gone;
  fs.writeFileSync(go, '');
  await closing;
  await until('the installer to end', () => !runs(pid));

  const second = await open();
  const { page } = second;
  await c.check('the copy that opens next says how it ended, with Update now', async () => {
    await page.waitForFunction(() => document.getElementById('upBar')?.classList.contains('told'));
    assert.deepStrictEqual(await bar(page), { bar: true, text: WORDS, go: true, notes: false });
    assert.ok(!fs.existsSync(note), 'and the note is gone');
  });
  await c.check('a check for a new version leaves the words there', async () => {
    await check(page);
    assert.strictEqual((await bar(page)).text, WORDS);
  });
  await c.check('the bar holds the words, clear of what is beside it and inside the window', async () => {
    for (const width of [1440, 1100, 900, 830, 760, 720, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await still(page);
      const at = await page.evaluate(() => {
        const box = (sel: string) => document.querySelector(sel)?.getBoundingClientRect();
        const b = box('#upBar'),
          text = box('#ubText'),
          go = box('#ubGo'),
          x = box('#ubX');
        if (!b || !text || !go || !x) return null;
        const over = ['.top', '#tools', '#tray'].filter(sel => {
          const o = box(sel);
          return o && b.left < o.right && b.right > o.left && b.top < o.bottom && b.bottom > o.top;
        });
        return {
          inside: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
          held:
            text.top >= b.top &&
            text.bottom <= b.bottom &&
            text.right <= b.right &&
            go.bottom <= b.bottom &&
            x.right <= b.right,
          over,
          // a bar stretched over the board, or a column of single words, is taller
          short: b.height < 300,
          pressed: [x, go].every(o => {
            const on = document.elementFromPoint(o.left + o.width / 2, o.top + o.height / 2);
            return on?.id === 'ubX' || on?.id === 'ubGo';
          }),
        };
      });
      assert.deepStrictEqual(at, { inside: true, held: true, over: [], short: true, pressed: true }, `at ${width} px`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await still(page);
  });
  await c.check('× puts it away, and a check for a new version leaves it so', async () => {
    await page.click('#ubX');
    assert.strictEqual((await bar(page)).bar, false);
    await check(page);
    assert.strictEqual((await bar(page)).bar, false);
    // as for a version × has not hidden
    await page.evaluate(() => localStorage.removeItem('fenmyr:upbarHidden'));
    await check(page);
    assert.strictEqual((await bar(page)).text, 'Fenmyr 1.1 is ready', 'the bar is the ordinary one again');
  });
  // a page that loads again asks again, and this copy still knows
  const again = async () => {
    await page.reload();
    await page.waitForFunction(() => document.getElementById('upBar')?.classList.contains('told'));
  };
  await c.check(
    'Update now in the bar takes the place of the words, inside the bar, and then says how it went',
    async () => {
      await again();
      await page.setViewportSize({ width: 1200, height: 800 });
      await page.evaluate(() => {
        Reflect.set(Fenmyr, 'updateNow', () => new Promise((_, fail) => Reflect.set(window, '__fail', fail)));
      });
      await page.click('#ubGo');
      await page.waitForFunction(() => document.getElementById('upBar')?.classList.contains('busy'));
      await still(page);
      const spill = await page.evaluate(() => {
        const right = (id: string) => document.getElementById(id)?.getBoundingClientRect().right ?? 0;
        return right('ubGo') - right('upBar');
      });
      assert.ok(spill <= 0, `its button is inside it (${spill} px)`);
      await page.evaluate(() => Reflect.get(window, '__fail')(new Error('It could not start.')));
      await page.waitForFunction(() => document.getElementById('ubText')?.textContent === 'It could not start.');
      await check(page);
      assert.strictEqual((await bar(page)).text, 'Fenmyr 1.1 is ready', 'and a check may write over it again');
    },
  );
  await c.check('Update now in Settings puts the words away', async () => {
    await again();
    await check(page);
    await page.evaluate(() => {
      Reflect.set(Fenmyr, 'updateNow', () => new Promise(() => {}));
      document.getElementById('suGo')?.click();
    });
    await page.waitForFunction(() => document.getElementById('suGo')?.textContent === 'Updating…');
    assert.strictEqual((await bar(page)).bar, false);
  });
  await second.close();

  const third = await open();
  await c.check('and the copy after it says nothing of it', async () => {
    assert.strictEqual(await third.page.evaluate(() => Fenmyr.updateEnded()), null);
    await quiet(third.page);
    assert.doesNotMatch((await bar(third.page)).text, /stopped before it finished/);
  });
  await third.close();
} finally {
  fs.writeFileSync(go, '');
  app.remove();
  r.remove();
  fs.rmSync(data, { recursive: true, force: true });
}
c.done();
