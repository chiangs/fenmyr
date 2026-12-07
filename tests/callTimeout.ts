// A call the host never answers fails with `timeout` instead of waiting for ever (src/web/hostCall.ts, limits in
// src/web/hostTimeouts.ts), and no answer, however late, changes that. A call that waits on a person has no limit. The
// panels that said "Checking…" until their calls came back say why they failed instead.
//
// The host's side is made to say nothing in two ways, each as the real thing does: a Claude Code stand-in that is held,
// so the host's handler hangs and answers later, and the host's listener taken off, so what the page sends is dropped as
// the sender check drops a message. The test shortens the limits through the hook that tests have (callTimeouts).
import assert from 'node:assert';
import fs from 'node:fs';
import { askStandIn } from './support/askStandIn.ts';
import { alive } from './support/buildStandIn.ts';
import { launch } from './support/launch.ts';

const l = await launch({ claude: true });
const { app, page } = l;
const { hold, started } = askStandIn(l);

type Outcome = { code: unknown; message: string } | { ok: true };
const outcome = async () => {
  await page.waitForFunction(() => Reflect.get(window, 'outcome') !== undefined);
  return page.evaluate(() => Reflect.get(window, 'outcome'));
};
const pending = () => page.evaluate(() => window.__fenmyr.pendingCalls());

try {
  // 1. the handler hangs, and answers after the page has given up
  fs.writeFileSync(hold, '');
  const before = await pending();
  await page.evaluate(() => {
    const answered: unknown[] = [];
    Reflect.set(window, 'answered', answered);
    const was = window.__fenmyrReply;
    window.__fenmyrReply = (id, ok, value) => {
      answered.push(value);
      was?.(id, ok, value);
    };
    window.__fenmyr.callTimeouts.ask = 400;
    Fenmyr.ask('slow question', { cards: [], n: 0 }, false, { mobbin: false, higgs: false }).then(
      () => Reflect.set(window, 'outcome', { ok: true }),
      (e: unknown) =>
        Reflect.set(window, 'outcome', {
          code: Reflect.get(Object(e), 'code'),
          message: e instanceof Error ? e.message : String(e),
        }),
    );
  });
  const timedOut: Outcome = await outcome();
  assert.ok('code' in timedOut, 'the call failed');
  assert.strictEqual(timedOut.code, 'timeout', 'with the code for a call nobody answered');
  assert.match(timedOut.message, /“ask”/, `and words that name the op: ${timedOut.message}`);
  assert.strictEqual(await pending(), before, 'nothing is left waiting for it');

  fs.rmSync(hold);
  await page.waitForFunction(() => {
    const answered = Reflect.get(window, 'answered');
    return Array.isArray(answered) && answered.includes('{"say":"ok"}');
  });
  assert.deepStrictEqual(
    await page.evaluate(() => Reflect.get(window, 'outcome')),
    timedOut,
    'a late answer changes nothing',
  );
  assert.strictEqual(await pending(), before, 'and leaves nothing waiting');
  assert.deepStrictEqual(l.errors, [], 'and the page takes no error from it');

  // 2. the message is dropped: the host has nothing listening, as when its sender check refuses a message
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeAllListeners('fenmyr');
  });
  const dropped = await page.evaluate(async () => {
    const limits = window.__fenmyr.callTimeouts;
    for (const [op, limit] of Object.entries(limits)) if (typeof limit === 'number') Reflect.set(limits, op, 300);
    const start = window.__fenmyr.pendingCalls();
    // a call that waits on a person is sent first, so a limit on it would have fired before the other's
    let person = 'waiting';
    void Fenmyr.repoPick().then(
      () => {
        person = 'answered';
      },
      () => {
        person = 'failed';
      },
    );
    const e = await Fenmyr.version().then(
      () => null,
      (x: unknown) => x,
    );
    return {
      code: Reflect.get(Object(e), 'code'),
      error: e instanceof Error,
      person,
      waiting: window.__fenmyr.pendingCalls() - start,
    };
  });
  assert.deepStrictEqual(
    dropped,
    { code: 'timeout', error: true, person: 'waiting', waiting: 1 },
    'a dropped call times out, and the one that waits on a person is still waiting, alone',
  );

  // 3. a panel that waits on the host for what it shows says why it can't, and offers another try
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="connections"]');
  for (const [id, again] of [
    ['gitSetup', 'Check again'],
    ['whisperSetup', 'Check again'],
  ] as const) {
    const panel = page.locator(`#${id}`);
    await panel.getByText("Couldn't check just now").waitFor({ timeout: 8000 });
    assert.doesNotMatch(await panel.innerText(), /Checking…/, `${id} is done checking`);
    assert.strictEqual(await panel.getByRole('button', { name: again }).count(), 1, `${id} offers another try`);
  }

  assert.deepStrictEqual(l.errors, [], 'no errors on the page');
  console.log('CALL TIMEOUT OK');
} finally {
  fs.rmSync(hold, { force: true });
  for (const s of started()) if (alive(s.pid)) process.kill(s.pid);
  await l.close();
}
