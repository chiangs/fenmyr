// Settings → Connections → whisper.cpp: Not found with the command for this computer or the project's page, Check again,
// then Connected with the program's path and where its speech model is. FENMYR_WHISPER_BIN names a program that isn't
// there until the test writes it, so a whisper.cpp on this computer is never seen. The messages that ask for
// whisper.cpp name this row and no command.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PackageManager, SpeechStatus } from '../src/shared/ops.ts';
import { launch } from './support/launch.ts';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-whisper-'));
// markup in the folder's name, so a path drawn unescaped would not read as it is
const program = path.join(work, 'a <b> & co', 'whisper-cli');
const model = path.join(work, 'model.bin');
const REPO = 'https://github.com/ggml-org/whisper.cpp';
const PLACE = 'Settings → Connections → whisper.cpp';
const A_COMMAND = /\b(yay|sudo|pacman|brew|apt|dnf|zypper)\b/;

const l = await launch({
  env: { FENMYR_WHISPER_BIN: program, FENMYR_WHISPER_MODEL: model },
  flags: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
await l.app.evaluate(({ shell }) => {
  const seen: string[] = [];
  Reflect.set(globalThis, '__opened', seen);
  shell.openExternal = async url => {
    seen.push(url);
  };
});
const { page } = l;

const row = page.locator('#whisperSetup');
const shows = async (words: string, what: string) => {
  await row
    .getByText(words)
    .waitFor({ timeout: 8000 })
    .catch(async () => assert.fail(`${what}: ${await row.innerText()}`));
  return row.innerText();
};
const press = (action: string) => row.locator(`[data-w="${action}"]`).click();
// the package manager is read from this computer, so the test says which one it is
const packagedBy = (pm: PackageManager) =>
  page.evaluate(pm => {
    window.Fenmyr.packageManager = async () => pm;
  }, pm);

try {
  // picking the voice memo tool says where to look
  await page.keyboard.press('a');
  const bubble = page.locator('#mBubble', { hasText: 'whisper.cpp' });
  await bubble.waitFor({ timeout: 8000 });
  const said = await bubble.innerText();
  assert.ok(said.includes(PLACE), `Myra names the row: ${said}`);
  assert.doesNotMatch(said, A_COMMAND, 'and no command');
  await page.keyboard.press('Escape');

  const refused = await page.evaluate(() =>
    window.Fenmyr.transcribe('data:audio/wav;base64,AAAA').then(
      () => '',
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    ),
  );
  assert.ok(refused.includes(PLACE), `a write-out that has no program names the row: ${refused}`);
  assert.doesNotMatch(refused, A_COMMAND, 'and no command');

  await packagedBy('pacman');
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="connections"]');
  const arch = await shows('sudo pacman -S whisper-cpp', 'the command for pacman shows');
  assert.match(arch, /Not found/, 'the program is not there');
  assert.match(arch, /Run this in a terminal, then check again\./);

  await press('copy');
  // the page writes the clipboard after the click, so look until it has, a frame at a time
  const clipboard = () => l.app.evaluate(({ clipboard }) => clipboard.readText());
  for (let i = 0; i < 50 && !(await clipboard()); i++)
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r(true))));
  assert.strictEqual(await clipboard(), 'sudo pacman -S whisper-cpp', 'Copy takes the command');

  await press('repo');
  // a call that goes to the host after the click is answered after it, so by then the link has been opened
  await page.evaluate(() => window.Fenmyr.version());
  assert.deepStrictEqual(
    await l.app.evaluate(() => Reflect.get(globalThis, '__opened')),
    [REPO],
    'the project’s page opens',
  );

  await packagedBy('apt');
  await press('check');
  const debian = await shows(
    'Install it from the whisper.cpp project, then check again.',
    'apt gets the project, after Check again',
  );
  assert.match(debian, /Not found/);
  assert.doesNotMatch(debian, A_COMMAND, 'there is no command to give');
  assert.strictEqual(await row.locator('[data-w="copy"]').count(), 0, 'so nothing to copy');
  assert.strictEqual(await row.locator('[data-w="repo"]').count(), 1, 'and the project’s page is still offered');

  fs.mkdirSync(path.dirname(program));
  fs.writeFileSync(program, '#!/bin/sh\n', { mode: 0o755 });
  await press('check');
  const found = await shows('Connected', 'Check again finds the program');
  assert.ok(found.includes(program), `the program’s path shows as it is: ${found}`);
  assert.match(found, /Speech model not downloaded yet\./);
  assert.doesNotMatch(found, /Not found/);

  fs.writeFileSync(model, '');
  await press('check');
  await shows('Speech model downloaded.', 'Check again sees the model');

  // a download can't be started here without the network, so the host's answer is stood in for
  await page.evaluate(program => {
    const answer: SpeechStatus = { program, model: 'downloading' };
    window.Fenmyr.speechStatus = async () => answer;
  }, program);
  await press('check');
  await shows('Speech model downloading…', 'a download under way is said');

  assert.deepStrictEqual(l.errors, []);
  console.log('WHISPER ROW OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
