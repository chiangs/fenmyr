// Presses Update now in the installed Fenmyr on Windows and holds what the page says to what it should, for
// .github/workflows/windows.yml. Fenmyr is already open, started with --remote-debugging-port.
//   node tools/windows-update.ts <port> refused    the clone has changes of its own
//   node tools/windows-update.ts <port> updates    the update works, so Fenmyr closes
//   node tools/windows-update.ts <port> stops      the build fails, so the page says why
//   node tools/windows-update.ts <port> told       the last update stopped after it closed Fenmyr, and the page says so
// The note Update now leaves is kept as update-began.kept.json, since the copy that opens next takes it away.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const [, , port, how = ''] = process.argv;
const STEP = /^Building Fenmyr for this computer \(\w+\)… Fenmyr will close and reopen in a few minutes\.$/;
const CLOSED = 'Fenmyr closed';
const ENDS: Record<string, { step: boolean; end: RegExp }> = {
  refused: {
    step: false,
    end: /^Your Fenmyr folder has its own changes, so it wasn't updated\. Run \.\\install\.cmd -Update in a terminal/,
  },
  updates: { step: true, end: new RegExp(`^${CLOSED}$`) },
  // the page asks for the step every 2 s, and a build can fail between two of those
  stops: {
    step: false,
    end: /^The update stopped before it finished\. The build didn't work\. The details are in \S+\\build\\install-windows\.log\. Everything it did is in \S+\\Fenmyr\\update\.log\.$/,
  },
};
const TOLD =
  /^The last update stopped before it finished\. Replacing the installed Fenmyr didn't work\. Close what uses \S+\\Fenmyr, then try again\. The details are in \S+\\install-windows\.log\. Everything it did is in \S+\\Fenmyr\\update\.log\.$/;
const note = path.join(process.env.LOCALAPPDATA ?? '', 'Fenmyr', 'update-began.json');
const wanted = ENDS[how];
if (!port || !(wanted || how === 'told'))
  throw new Error(`Give the port and one of: ${Object.keys(ENDS).join(', ')}, told.`);

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = browser.contexts()[0]?.pages()[0];
if (!page) throw new Error('Fenmyr has no page open');
await page.waitForFunction(() => document.getElementById('suCheck')?.onclick);
if (!wanted) {
  await page.waitForFunction(() => document.getElementById('upBar')?.classList.contains('told'));
  const words = (await page.textContent('#ubText')) ?? '';
  console.log(words);
  assert.match(words, TOLD, 'the bar says how the last update ended');
  process.exit(0);
}

// a copy that doesn't know its clone names the command that would tell it
const unlinked = await page.evaluate(async () => {
  const check = Fenmyr.updateCheck;
  const line = document.getElementById('suSub');
  // every line is kept, as Fenmyr's own check can answer just after this one and write over it
  const said: string[] = [];
  if (line) new MutationObserver(() => said.push(line.textContent ?? '')).observe(line, { childList: true });
  Fenmyr.updateCheck = async () => ({});
  document.getElementById('suCheck')?.click();
  const names = () => said.find(words => words.startsWith('To get updates'));
  for (let i = 0; i < 200 && !names(); i++) await new Promise(done => setTimeout(done, 50));
  Fenmyr.updateCheck = check;
  return names() ?? `nothing about it, only: ${said.join(' | ')}`;
});
console.log(unlinked);
assert.match(unlinked, /^To get updates, run \.\\install\.cmd -Update once in a terminal/, 'the command for Windows');

await page.evaluate(() => {
  const every = document.querySelector('#suChannel [data-v="main"]');
  if (every instanceof HTMLElement) every.click();
});
await page.waitForFunction(() => /^\d+ updates? since/.test(document.getElementById('suSub')?.textContent ?? ''));
await page.evaluate(() => {
  const said: string[] = [];
  Reflect.set(window, 'said', said);
  const line = document.getElementById('suSub');
  if (line) new MutationObserver(() => said.push(line.textContent ?? '')).observe(line, { childList: true });
  document.getElementById('suGo')?.click();
});

// what the page has said since, and whether Update now can be pressed again. Nothing once the page is gone with Fenmyr.
const read = () =>
  page
    .evaluate(() => {
      const said: string[] = Reflect.get(window, 'said'),
        go = document.getElementById('suGo');
      return { said, ended: said.length > 0 && go instanceof HTMLButtonElement && !go.disabled };
    })
    .catch(e => {
      if (page.isClosed() || !browser.isConnected()) return null;
      throw e;
    });
const deadline = Date.now() + 180_000;
let said: string[] = [];
for (;;) {
  const now = await read();
  const lines = now ? now.said : [...said, CLOSED];
  for (const line of lines.slice(said.length)) console.log(`  ${line}`);
  said = lines;
  if (now && fs.existsSync(note)) fs.copyFileSync(note, note.replace('.json', '.kept.json'));
  if (!now || now.ended) break;
  assert.ok(Date.now() < deadline, 'the update ended within three minutes');
  await new Promise(done => setTimeout(done, 200));
}
if (wanted.step)
  assert.ok(
    said.some(line => STEP.test(line)),
    'the page showed the step the installer was on',
  );
assert.match(said.at(-1) ?? '', wanted.end, 'and how it ended');
await browser.close();
