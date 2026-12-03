// Settings → Connections → Myra's helpers: Claude Code keeps its list row, while Mobbin and Higgsfield say ready or offer
// Connect in their own switch rows, left of the switch. Connect and the state leave the switch alone, and setup's My
// thinking shows the same rows in the same words. The connections are stood in for, so no Claude account is asked.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const CONNECTORS = 'https://claude.ai/settings/connectors';

// a stand-in claude, so the app's own look at start-up answers at once and can't overwrite the test's
const l = await launch({ claude: true });
await l.app.evaluate(({ shell }) => {
  const seen: string[] = [];
  Reflect.set(globalThis, '__opened', seen);
  shell.openExternal = async url => {
    seen.push(url);
  };
});
const { page } = l;

const opened = async () => {
  // a call that goes to the host after the click is answered after it, so by then the link has been opened
  await page.evaluate(() => window.Fenmyr.version());
  return l.app.evaluate(() => [...(Reflect.get(globalThis, '__opened') ?? [])].map(String));
};
const rowOf = (name: string, where = '#settings') =>
  page.locator(`${where} .set-row`, { hasText: `Let Myra use ${name}` });
const switchOf = (name: string, where = '#settings') => rowOf(name, where).getByRole('checkbox');
// what a screen reader calls the switch
const nameOf = async (name: string) => (await switchOf(name).ariaSnapshot()).split('"')[1] ?? '';
const answer = (mobbin: boolean, higgsfield: boolean) =>
  page.evaluate(
    c => {
      window.Fenmyr.connections = async () => c;
    },
    { claude: true, mobbin, higgsfield },
  );
// the state is left of the switch, on its line, with nothing else between them
async function sitsLeftOfSwitch(name: string, words: string, where = '#settings') {
  const said = rowOf(name, where).getByText(words, { exact: true });
  await said.waitFor();
  await still(page);
  const a = await said.boundingBox(),
    b = await switchOf(name, where).boundingBox();
  assert.ok(a && b, `${name}: ${words} and its switch show`);
  const gap = b.x - (a.x + a.width);
  assert.ok(gap >= 0 && gap <= 24, `${name}: ${words} is just left of the switch, ${gap} px away`);
  assert.ok(
    Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)) < 3,
    `${name}: ${words} is on the switch's line: ${JSON.stringify({ a, b })}`,
  );
}

try {
  await answer(false, true);
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="connections"]');
  await page.click('#recheck');

  await sitsLeftOfSwitch('Mobbin', 'Connect');
  await sitsLeftOfSwitch('Higgsfield', 'ready');
  const list = page.locator('#conns');
  assert.match(await list.innerText(), /^Claude Code\s*ready$/i, 'the list holds Claude Code and no other helper');
  for (const name of ['Mobbin', 'Higgsfield']) {
    assert.strictEqual(await rowOf(name).locator('.dot').count(), 0, `${name}'s row has no dot`);
    assert.match(await nameOf(name), new RegExp(`^Let Myra use ${name} `), 'the switch is named by its words');
    assert.doesNotMatch(await nameOf(name), /Connect$|\bready\b/, 'and not by its state');
  }

  const before = await switchOf('Mobbin').isChecked();
  await rowOf('Mobbin').getByRole('button', { name: 'Connect' }).click();
  assert.deepStrictEqual(await opened(), [CONNECTORS], 'Connect opens Claude’s connectors');
  assert.strictEqual(await switchOf('Mobbin').isChecked(), before, 'and does not flip the switch');
  await rowOf('Mobbin').getByText('Let Myra use Mobbin').click();
  assert.strictEqual(await switchOf('Mobbin').isChecked(), !before, 'the row’s words do');
  assert.deepStrictEqual(await opened(), [CONNECTORS], 'without opening anything');

  const higgs = await switchOf('Higgsfield').isChecked();
  await rowOf('Higgsfield').getByText('ready', { exact: true }).click();
  assert.strictEqual(await switchOf('Higgsfield').isChecked(), higgs, 'pressing ready leaves the switch as it was');

  // a second look swaps the states over, leaving one of each in each row
  await answer(true, false);
  await page.click('#recheck');
  await sitsLeftOfSwitch('Mobbin', 'ready');
  await sitsLeftOfSwitch('Higgsfield', 'Connect');
  assert.strictEqual(await rowOf('Mobbin').getByRole('button').count(), 0, 'the old Connect is gone');
  assert.strictEqual(await rowOf('Higgsfield').getByText('ready').count(), 0, 'and the old ready');

  await page.click('#setTabs [data-tab="about"]');
  await page.click('#redoSetup');
  await page.click('#obNext');
  await page.click('#obNext');
  await sitsLeftOfSwitch('Mobbin', 'ready', '#onboard');
  await sitsLeftOfSwitch('Higgsfield', 'Connect', '#onboard');
  assert.match(await page.locator('#obConns').innerText(), /^Claude Code\s*ready$/i, "setup's list holds Claude Code");
  const words = (where: string) =>
    page
      .locator(`${where} .set-row`, { hasText: 'Let Myra use' })
      .evaluateAll(rows =>
        rows.map(r => [r.querySelector('label')?.textContent, r.querySelector('input')?.dataset.set]),
      );
  assert.deepStrictEqual(await words('#onboard'), await words('#settings'), 'setup shows the rows Settings shows');
  assert.strictEqual((await words('#onboard')).length, 2, 'Mobbin and Higgsfield');

  assert.deepStrictEqual(l.errors, []);
  console.log('HELPER ROWS OK');
} finally {
  await l.close();
}
