// Coming back to the window asks GitHub about the open project (#1177), so what the other computer pushed shows without
// waiting for the hourly fetch, at most once a minute, and says nothing when GitHub can't be reached.
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { barButtons, barSays, comeBack, countCalls, linkedRepo, openLinked } from './support/linkedProject.ts';
import { quiet } from './support/settled.ts';

const { work, repo, github, git, putOnline, otherPushes } = linkedRepo('fenmyr-fetch-focus-');
// what git runs to ask a person for a sign-in keeps each question
const asked = path.join(work, 'asked'),
  ask = path.join(work, 'ask.sh');
fs.writeFileSync(ask, `#!/bin/sh\necho "$1" >> '${asked}'\necho nobody\n`, { mode: 0o755 });
// the hourly fetch runs when the test says
const HOURLY = () => {
  const real = window.setInterval.bind(window),
    hourly: (() => void)[] = [];
  Reflect.set(window, '__hourly', hourly);
  Reflect.set(window, 'setInterval', (run: () => void, ms?: number) => {
    if (ms === 60 * 60 * 1000) hourly.push(run);
    return real(run, ms);
  });
};
const l = await launch({
  env: { GIT_ASKPASS: ask },
  prepare: async context => {
    await context.addInitScript(HOURLY);
  },
});
const { page } = l;
// the page's clock moves on, with no wait
const later = (ms: number) =>
  page.evaluate(ms => {
    const real = Date.now;
    Date.now = () => real() + ms;
  }, ms);
const said = () => page.evaluate(() => document.getElementById('mcList')?.textContent ?? '');
const c = checks();

try {
  await openLinked(page, repo);
  await quiet(page);
  putOnline();
  await comeBack(page);
  await barSays(page, /everything committed · GitHub has every commit$/);
  await quiet(page);
  const asks = await countCalls(page, 'gitFetch');

  await c.check('within a minute of the last time, coming back doesn’t ask GitHub again', async () => {
    otherPushes('theirs.txt');
    await comeBack(page);
    await comeBack(page);
    await quiet(page);
    assert.equal(await asks(), 0);
    assert.deepEqual(await barButtons(page), ['Commit', 'More']);
  });

  await c.check('after a minute it asks once, and what was pushed elsewhere is there to pull', async () => {
    await later(61_000);
    await comeBack(page);
    await comeBack(page);
    await barSays(page, /1 to pull$/);
    await quiet(page);
    assert.equal(await asks(), 1);
    assert.deepEqual(await barButtons(page), ['Pull 1', 'Commit', 'More']);
  });

  await c.check('when GitHub can’t be reached nothing is said, and it is asked again a minute later', async () => {
    fs.renameSync(github, `${github}.away`);
    const before = await said();
    await later(61_000);
    await comeBack(page);
    await quiet(page);
    assert.equal(await asks(), 2);
    assert.equal(await said(), before);
    fs.renameSync(`${github}.away`, github);
    otherPushes('more.txt');
    await later(61_000);
    await comeBack(page);
    await barSays(page, /2 to pull$/);
  });

  await c.check('coming back, and the hourly fetch, never ask for a sign-in', async () => {
    let hits = 0;
    const server = http.createServer((_, res) => {
      hits++;
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="GitHub"' }).end();
    });
    await new Promise<void>(up => {
      server.listen(0, '127.0.0.1', up);
    });
    const at = server.address();
    assert.ok(at && typeof at === 'object');
    git(repo, 'remote', 'set-url', 'origin', `http://127.0.0.1:${at.port}/ann/acme.git`);
    await later(61_000);
    await comeBack(page);
    await quiet(page);
    const once = hits;
    assert.ok(once > 0, 'coming back asked GitHub');
    await page.evaluate(() => {
      for (const run of Reflect.get(window, '__hourly')) run();
    });
    await quiet(page);
    assert.ok(hits > once, 'so did the hour');
    assert.equal(fs.existsSync(asked) ? fs.readFileSync(asked, 'utf8') : '', '', 'and nobody was asked');
    server.close();
    git(repo, 'remote', 'set-url', 'origin', github);
  });

  await c.check('a fetch still under way isn’t started again, however long it takes', async () => {
    await quiet(page);
    await page.evaluate(() => {
      const real = window.Fenmyr.gitFetch;
      window.Fenmyr.gitFetch = async o => {
        await new Promise<void>(go => Reflect.set(window, '__answer', go));
        return real(o);
      };
    });
    const held = await countCalls(page, 'gitFetch');
    await later(61_000);
    await comeBack(page);
    await later(61_000);
    await comeBack(page);
    assert.equal(await held(), 1);
    await page.evaluate(() => Reflect.get(window, '__answer')());
    await quiet(page);
  });

  await c.check('trouble with reading the other computer’s boards in is said once, not each minute', async () => {
    await page.evaluate(() => {
      window.Fenmyr.gitFetch = async o => window.Fenmyr.gitStatus(o.root);
      window.Fenmyr.repoIncoming = async () => {
        throw new Error('The repo’s boards can’t be read.');
      };
    });
    for (let i = 0; i < 3; i++) {
      await later(61_000);
      await comeBack(page);
      await quiet(page);
    }
    assert.equal((await said()).split('The repo’s boards can’t be read.').length - 1, 1);
  });

  c.done();
} finally {
  await l.close();
}
