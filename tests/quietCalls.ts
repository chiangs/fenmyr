// quiet() waits for the host's answer to each call the page has made, which a click leaves on its way: a test that
// clicked and then read after quiet() read the page before the answer, as imageActions, github and richLinks did
// on a slow runner. still() does not wait for calls, and neither does quiet() for the ones that wait on Claude, which
// can take minutes (LONG_CALLS in tests/support/settled.ts). The host's reply is kept in the page to make a call late,
// as the host is on a busy runner (node tools/run-tests.ts --host-lag 150 makes every reply late).
import assert from 'node:assert';
import fs from 'node:fs';
import { askStandIn } from './support/askStandIn.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const l = await launch({ claude: true });
const { page } = l;
const { hold } = askStandIn(l);
// a check that fails part-way must not leave the next one a held reply, a missing hook or a held Claude
const putBack = async () => {
  fs.rmSync(hold, { force: true });
  await page.evaluate(() => {
    const hook = Reflect.get(window, 'hook');
    if (hook) Reflect.set(window.__fenmyr, 'pendingOps', hook);
    Reflect.get(window, 'release')?.();
  });
};
const c = checks({ after: putBack });

const holdReplies = () =>
  page.evaluate(() => {
    const was = window.__fenmyrReply;
    const kept: (() => void)[] = [];
    window.__fenmyrReply = (id, ok, value) => {
      kept.push(() => was?.(id, ok, value));
    };
    Reflect.set(window, 'release', () => {
      window.__fenmyrReply = was;
      for (const answer of kept.splice(0)) answer();
    });
  });
const release = () => page.evaluate(() => Reflect.get(window, 'release')());
const callVersion = (n: number) =>
  page.evaluate(n => {
    Reflect.set(
      window,
      'versions',
      Array.from({ length: n }, () => Fenmyr.version()),
    );
  }, n);
const waiting = () => page.evaluate(() => window.__fenmyr.pendingOps());

try {
  await c.check('quiet() waits for the host to answer a call, and says which; still() does not', async () => {
    await holdReplies();
    await callVersion(2);
    assert.deepStrictEqual(await waiting(), ['version', 'version'], 'two calls wait for the host');
    await still(page, { timeout: 1000 });
    await assert.rejects(
      () => quiet(page, { timeout: 600 }),
      /not quiet after 600 ms: the host's answer to version \(2 calls\)/,
      'quiet() is still waiting and names the call',
    );
    const ended = quiet(page, { timeout: 8000 });
    await release();
    await ended;
    assert.deepStrictEqual(await waiting(), [], 'and it ends once the host has answered');
    const answers = await page.evaluate(async () => (await Promise.all(Reflect.get(window, 'versions'))).length);
    assert.strictEqual(answers, 2, 'both calls were answered');
  });

  await c.check('a page with no pendingOps, as an older build, has no call to wait for', async () => {
    await holdReplies();
    await callVersion(1);
    await page.evaluate(() => {
      Reflect.set(window, 'hook', window.__fenmyr.pendingOps);
      Reflect.set(window.__fenmyr, 'pendingOps', undefined);
    });
    await quiet(page, { timeout: 1000 });
    assert.strictEqual(
      await page.evaluate(() => window.__fenmyr.pendingCalls()),
      1,
      'though the host has not answered',
    );
    await putBack();
    await quiet(page);
  });

  await c.check('a call that waits on Claude does not stop quiet(), and is answered later', async () => {
    fs.writeFileSync(hold, '');
    await page.evaluate(() => {
      Reflect.set(
        window,
        'asked',
        Fenmyr.ask('slow question', { cards: [], n: 0 }, false, { mobbin: false, higgs: false }),
      );
    });
    assert.ok((await waiting()).includes('ask'), 'the ask waits for Claude');
    await quiet(page, { timeout: 2000 });
    assert.ok((await waiting()).includes('ask'), 'and is still waiting when quiet() returns');
    fs.rmSync(hold);
    await page.evaluate(async () => {
      await Reflect.get(window, 'asked');
    });
    await quiet(page);
    assert.deepStrictEqual(await waiting(), [], 'nothing waits once Claude has answered');
  });
} finally {
  await l.close();
}
c.done();
