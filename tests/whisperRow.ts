// Settings → Connections → whisper.cpp: after Obsidian vaults, Not found with Check again beside it, the command for this
// computer with Copy in its box and the project's page behind an icon, then Connected with the program's path and where
// its speech model is, and no Check again: reopening the tab or Settings looks again. FENMYR_WHISPER_BIN names a program
// that isn't there until the test writes it, so a whisper.cpp on this computer is never seen. A write-out that has no
// program names this row and no command.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PackageManager, SpeechStatus } from '../src/shared/ops.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-whisper-'));
// markup in the folder's name, so a path drawn unescaped would not read as it is
const program = path.join(work, 'a <b> & co', 'whisper-cli');
const model = path.join(work, 'model.bin');
const REPO = 'https://github.com/ggml-org/whisper.cpp';
const PLACE = 'Settings → Connections → whisper.cpp';
const A_COMMAND = /\b(yay|sudo|pacman|brew|apt|dnf|zypper)\b/;

const l = await launch({ env: { FENMYR_WHISPER_BIN: program, FENMYR_WHISPER_MODEL: model } });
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
const checkAgain = row.getByRole('button', { name: 'Check again' });
const copy = row.getByRole('button', { name: 'Copy' });
const repo = row.getByRole('button', { name: 'whisper.cpp on GitHub' });
const opened = async () => {
  // a call that goes to the host after the click is answered after it, so by then the link has been opened
  await page.evaluate(() => window.Fenmyr.version());
  return l.app.evaluate(() => [...(Reflect.get(globalThis, '__opened') ?? [])].map(String));
};
// Boxes read in one go: git and the vaults above this section draw when the host answers, and move it between two reads
const boxes = async (...selectors: string[]) => {
  await still(page);
  return page.evaluate(
    all =>
      all.map(s => {
        const e = document.querySelector(`#whisperSetup ${s}`);
        if (!e) throw new Error(`nothing on the page matches ${s}`);
        const { x, y, width, height } = e.getBoundingClientRect();
        return { x, y, width, height };
      }),
    selectors,
  );
};
const besideNotFound = async () => {
  const [said, button] = await boxes('.conn', '[data-w="check"]');
  assert.ok(said && button);
  assert.ok(
    Math.abs(said.y + said.height / 2 - (button.y + button.height / 2)) < 2,
    `Check again is on the same line as Not found: ${JSON.stringify({ said, button })}`,
  );
  const gap = button.x - (said.x + said.width);
  assert.ok(gap >= 0 && gap <= 16, `and right beside it, ${gap} px away`);
  assert.strictEqual(await checkAgain.count(), 1, 'and only there');
};
const windowWidth = async (width: number) => {
  await l.app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0]?.setSize(w, 900), width);
  await page.waitForFunction(w => innerWidth === w, width);
  await still(page);
};
const reopenSettings = async () => {
  await page.click('#setClose');
  await page.click('#gearBtn');
};
// the package manager is read from this computer, so the test says which one it is
const packagedBy = (pm: PackageManager) =>
  page.evaluate(pm => {
    window.Fenmyr.packageManager = async () => pm;
  }, pm);

try {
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
  assert.match(arch, /Run this in a terminal, then check again\. Or see the repo for instructions\./);
  assert.doesNotMatch(arch, /on GitHub|↗/, 'the worded repo button is gone');
  await besideNotFound();

  const heading = async (name: string) => {
    const box = await page.locator('#settings').getByRole('heading', { name, exact: true }).boundingBox();
    assert.ok(box, `the ${name} heading shows`);
    return box.y;
  };
  await still(page);
  const [vaults, whisper] = [await heading('Obsidian vaults'), await heading('whisper.cpp')];
  assert.ok(vaults < whisper, `whisper.cpp comes after Obsidian vaults: ${[vaults, whisper]}`);

  const [box, words, take] = await boxes('.rl-cmd', '.rl-cmd code', '[data-w="copy"]');
  assert.ok(box && words && take);
  assert.ok(
    take.x >= words.x + words.width && take.x + take.width <= box.x + box.width,
    `Copy is in the command box, right of the command: ${JSON.stringify({ box, words, take })}`,
  );
  assert.ok(take.y >= box.y && take.y + take.height <= box.y + box.height, 'and inside its height');

  await copy.click();
  // the page writes the clipboard after the click, so look until it has, a frame at a time
  const clipboard = () => l.app.evaluate(({ clipboard }) => clipboard.readText());
  for (let i = 0; i < 50 && !(await clipboard()); i++)
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r(true))));
  assert.strictEqual(await clipboard(), 'sudo pacman -S whisper-cpp', 'Copy takes the command');

  assert.strictEqual(await repo.locator('svg[data-ico="github"]').count(), 1, 'the link is the GitHub icon');
  assert.strictEqual(await repo.innerText(), '', 'with no words of its own');
  await repo.hover();
  await quiet(page);
  const tip = await page.evaluate(() => {
    const layer = document.getElementById('tipLayer');
    return { words: layer?.textContent, shown: layer?.classList.contains('on') };
  });
  assert.deepStrictEqual(tip, { words: 'whisper.cpp on GitHub', shown: true }, 'its tooltip says where it goes');
  await repo.click();
  assert.deepStrictEqual(await opened(), [REPO], 'the project’s page opens');

  await packagedBy('apt');
  await checkAgain.click();
  const debian = await shows(
    'See the repo for instructions, then check again.',
    'apt gets the repo, after Check again',
  );
  assert.match(debian, /Not found/);
  assert.doesNotMatch(debian, A_COMMAND, 'there is no command to give');
  assert.strictEqual(await copy.count(), 0, 'so nothing to copy');
  await besideNotFound();
  await repo.click();
  assert.deepStrictEqual(await opened(), [REPO, REPO], 'and the same icon opens the project’s page');

  await windowWidth(390);
  const [icon, sentence] = await boxes('[data-w="repo"]', 'small');
  assert.ok(icon && sentence);
  assert.ok(sentence.height > icon.height * 1.5, 'on a phone the sentence wraps');
  assert.ok(icon.x - sentence.x > 20, `and the icon is never alone on a line: ${JSON.stringify({ sentence, icon })}`);
  await packagedBy('pacman');
  await checkAgain.click();
  await shows('sudo pacman -S whisper-cpp', 'the command is back for pacman');
  await still(page);
  const lines = await row.locator('.rl-cmd code').evaluate(el => {
    return Math.round(el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight));
  });
  assert.strictEqual(lines, 1, 'beside Copy, the command still takes one line on a phone');
  await windowWidth(1440);

  fs.mkdirSync(path.dirname(program));
  fs.writeFileSync(program, '#!/bin/sh\n', { mode: 0o755 });
  await checkAgain.click();
  const found = await shows('Connected', 'Check again finds the program');
  assert.ok(found.includes(program), `the program’s path shows as it is: ${found}`);
  assert.match(found, /Speech model not downloaded yet\./);
  assert.doesNotMatch(found, /Not found/);
  assert.strictEqual(await checkAgain.count(), 0, 'there is no Check again once it is found');

  fs.writeFileSync(model, '');
  await reopenSettings();
  await shows('Speech model downloaded.', 'reopening Settings on Connections sees the model');

  // a download can't be started here without the network, so the host's answer is stood in for
  await page.evaluate(program => {
    const answer: SpeechStatus = { program, model: 'downloading' };
    window.Fenmyr.speechStatus = async () => answer;
  }, program);
  await page.click('#setTabs [data-tab="general"]');
  await page.click('#setTabs [data-tab="connections"]');
  await shows('Speech model downloading…', 'reopening the tab sees a download under way');

  assert.deepStrictEqual(l.errors, []);
  console.log('WHISPER ROW OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
