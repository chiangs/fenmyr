// A test that says how long it waits does wait that long (#1385): with git held back past the 5 s quiet() gives by
// itself, until() goes on to the end of its own time, and when that is too short its failure names the call.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { standIn } from './support/standIn.ts';
import { untilOn } from './support/until.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-until-'))),
  bin = path.join(work, 'bin'),
  held = path.join(work, 'held');
fs.writeFileSync(held, '');
// git answers nothing while the file is there
standIn(bin, 'git', 'sh', `while [ -e "${held}" ]; do sleep 0.1; done\nexit 128\n`);

const l = await launch({ env: { PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` } });
const c = checks();
try {
  const { page } = l;
  await page.evaluate(root => {
    // the stand-in can say nothing of a repo, so the answer is a refusal
    const mark = () => document.body.classList.add('answered');
    void window.Fenmyr.gitStatus(root).then(mark, mark);
  }, work);
  const answered = () => page.evaluate(() => document.body.classList.contains('answered'));
  const until = untilOn(page, 20000, () => 'the page as it is');

  await c.check('one that runs out says what it wanted, what the page shows and the call it waited for', async () => {
    const from = Date.now();
    await assert.rejects(until(answered, 'git has answered', 6000), {
      message:
        /^git has answered: the page as it is: the page was not quiet after \d+ ms: the host's answer to gitStatus/,
    });
    const took = Date.now() - from;
    // quiet() left to its own 5 s twice would end at 10
    assert.ok(took >= 6000 && took < 9000, `and it took the time it was given: ${took} ms`);
  });
  await c.check('one with time left goes on until the answer is in', async () => {
    const release = setTimeout(() => fs.rmSync(held), 6000);
    await until(answered, 'git has answered').finally(() => clearTimeout(release));
  });
  await c.check('a check that throws is read again, and named when time runs out', async () => {
    let reads = 0;
    await until(() => {
      if (++reads < 3) throw new Error('nothing there yet');
      return true;
    }, 'the third read');
    const never = () => {
      throw new Error('nothing there');
    };
    await assert.rejects(until(never, 'something', 200), { message: /^something: the page as it is: nothing there/ });
  });
  // the last one: the page is gone after it
  await c.check('a page that crashes ends the wait at once, with what was wanted', async () => {
    let reads = 0;
    const from = Date.now(),
      waiting = until(() => {
        reads++;
        return page.evaluate(() => false);
      }, 'what never comes');
    const failed = assert.rejects(waiting, { message: /^what never comes: .*crashed/i });
    await l.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.webContents.forcefullyCrashRenderer(),
    );
    await failed;
    assert.ok(Date.now() - from < 10000, `it did not go on: ${reads} reads`);
  });
} finally {
  fs.rmSync(held, { force: true });
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('UNTIL WAITS OK');
