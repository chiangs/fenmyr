import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron, type BrowserContext, type ElectronApplication, type Page } from 'playwright';
import { installClock } from './clock.ts';
import { noOllama } from './noOllama.ts';
import { NO_REAL_CLAUDE } from './noRealClaude.ts';
import { assertNoStrayPageErrors, type PageErrors } from './pageErrors.ts';
import { quiet } from './settled.ts';
import { standIn } from './standIn.ts';
import { watchTimers } from './timers.ts';

export const ROOT = path.resolve(import.meta.dirname, '../..');
const SCREEN = { width: 1440, height: 900 };
// the app installs window.__fenmyr, the hooks the tests drive it with, only when launched with this
export const TEST_RUN = '--fenmyr-test';
export const HEADLESS = ['--ozone-platform=headless', `--ozone-override-screen-size=${SCREEN.width},${SCREEN.height}`];
// Headless Chromium reports no mouse, so the app keeps its own cursor off. This tells it there is a mouse that hovers,
// for tests that check that cursor. (Not on by default: the screenshots are taken without it.)
export const MOUSE =
  '--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2';

function parseDelay(name: string, text: string | undefined): number {
  if (text === undefined) return 0;
  if (!/^\d+$/.test(text)) throw new Error(`${name} takes whole milliseconds such as 250, not "${text}"`);
  return Number(text);
}
const MOTION_DELAY_MS = parseDelay('FENMYR_MOTION_DELAY', process.env.FENMYR_MOTION_DELAY);
// how late the host answers every call from the page (node tools/run-tests.ts --host-lag 150), so a test that reads the
// page before the host's answer has reached it fails on this machine and not only on a busy runner
const HOST_DELAY_MS = parseDelay('FENMYR_HOST_DELAY', process.env.FENMYR_HOST_DELAY);

function parseCpuSlow(text: string | undefined): number {
  if (text === undefined) return 1;
  if (!/^\d+(\.\d+)?$/.test(text) || Number(text) < 1)
    throw new Error(`FENMYR_CPU_SLOW takes a rate of 1 or more such as 8, not "${text}"`);
  return Number(text);
}
const CPU_SLOW = parseCpuSlow(process.env.FENMYR_CPU_SLOW);

// The commit changes with every build, so a run names this one instead (FENMYR_BUILD_STAMP, read by src/host/appBuild.ts)
// and About reads the same in every screenshot. A test of the stamp itself passes its own in env.
const BUILD_STAMP = path.join(ROOT, 'tests/fixtures/buildStamp.json');

// Chromium logs every Content Security Policy violation as a console error, so a test learns of one there. A
// prototype's preview frame loads from fenmyrpreview: with a policy of its own (src/web/proto/bundle.ts), and a prototype
// that breaks its own policy is that prototype's business, so only messages from the app's page count.
export function collectPolicyViolations(page: Page, errors: string[]) {
  page.on('console', m => {
    const text = m.text();
    if (
      m.type() === 'error' &&
      text.includes('Content Security Policy') &&
      !m.location().url.startsWith('fenmyrpreview:')
    )
      errors.push(text);
  });
}

/** Where the app looks for a person's folders, all inside the test's own: HOME on Linux and a Mac, and the names Windows
 *  uses instead, whose folders have to be there before the app starts. */
export function ownFolders(data: string, tmp: string): Record<string, string> {
  const own = { XDG_DATA_HOME: data, HOME: data, TMPDIR: tmp };
  if (process.platform !== 'win32') return own;
  const roaming = path.join(data, 'AppData', 'Roaming'),
    local = path.join(data, 'AppData', 'Local');
  for (const dir of [roaming, local]) fs.mkdirSync(dir, { recursive: true });
  return { ...own, USERPROFILE: data, APPDATA: roaming, LOCALAPPDATA: local, TEMP: tmp, TMP: tmp };
}

const QUIET = { greet: false, autoUpdate: false, caelestia: false, motion: false, tilt: false };

export type Board = { id: string; name: string; [key: string]: unknown };
export type Launched = {
  app: ElectronApplication;
  page: Page;
  data: string;
  errors: string[];
  close: () => Promise<void>;
};
type Options = {
  dir?: string;
  boards?: Board[];
  settings?: Record<string, unknown>;
  open?: string;
  flags?: string[];
  env?: Record<string, string>;
  // a data folder to use, and keep when the app closes, so a test can quit and open the app again
  data?: string;
  // a stand-in Claude Code where the real one usually lives, so asking Myra takes the same path on a machine without
  // it; a test that asks replaces the bridge's ask itself, or gives the path of a stand-in of its own that answers
  claude?: boolean | string;
  // the address of a stand-in for an Ollama server (ollamaStandIn.ts); without one the app finds none
  ollama?: string;
  // page time driven by the test: see clock.ts
  clock?: boolean;
  // Myra's offer of a rules and design card after a build (src/web/proto/guideOffer.ts), which every other test with a
  // finished build would otherwise see as a line in the chat and a write of the board; without it, '*' marks every board
  // as offered already
  guidesOffer?: boolean;
  // Myra's offer of the tour on the first prototype board of each kind opened (src/web/proto/tourOffer.ts), which every other test that
  // opens a prototype would otherwise see as a line in its chat; without it, the tour counts as offered already
  tourOffer?: boolean;
  // Myra's line about /vibe once a board holds three mood pieces (src/web/myra/vibeNudge.ts), which every other test that
  // adds a third photo or colour card would otherwise see as a line in its chat or her bubble; without it, '*' marks every
  // board as told already
  vibeNudge?: boolean;
  // Myra's offer to keep a vibe build's look after it ends (src/web/proto/keepLook.ts), which every other test with a vibe
  // build would otherwise see as a line in its chat; without it, '*' marks every board as offered already
  lookOffer?: boolean;
  // open on the real screen and GPU instead of the headless one, for tools/idle-probe.ts --display; no test sets it
  display?: boolean;
  // adds init scripts to the context that run before the page's own, on the load that opens the board, so a test that
  // wraps the page's calls need not reload it a second time
  prepare?: (context: BrowserContext) => Promise<void>;
  // close() fails when the page raised an error, or broke its Content Security Policy, that this does not allow, so an
  // error no assertion looked for still fails the test that caused it. See tests/support/pageErrors.ts.
  pageErrors?: PageErrors;
};

export async function launch({
  dir = ROOT,
  boards = [],
  settings = {},
  open,
  flags = [],
  env = {},
  data: kept,
  claude = false,
  ollama,
  clock = false,
  guidesOffer = false,
  tourOffer = false,
  vibeNudge = false,
  lookOffer = false,
  display = false,
  prepare,
  pageErrors,
}: Options = {}): Promise<Launched> {
  if (pageErrors && !pageErrors.why.trim())
    throw new Error('launch({ pageErrors }) needs a why, the reason it may see errors');
  const data = kept ?? fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-h-'));
  const boardsDir = path.join(data, 'fenmyr', 'boards');
  fs.mkdirSync(boardsDir, { recursive: true });
  noOllama(data, ollama);
  // the host writes to fixed names under the system's temporary folder (a preview, the files of a question), so two apps
  // at once would share them; each gets its own
  const tmp = path.join(data, 'tmp');
  fs.mkdirSync(tmp, { recursive: true });
  if (claude === true) standIn(path.join(data, '.local/bin'), 'claude', 'sh', 'exit 0\n');
  else if (claude && process.platform !== 'win32') {
    const usual = path.join(data, '.local/bin/claude');
    fs.mkdirSync(path.dirname(usual), { recursive: true });
    fs.rmSync(usual, { force: true });
    fs.symlinkSync(claude, usual);
  }
  for (const b of boards) fs.writeFileSync(path.join(boardsDir, `${b.id}.json`), JSON.stringify(b));
  const version = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
  const app = await _electron.launch({
    args: [dir, '--no-sandbox', TEST_RUN, ...(display ? [] : HEADLESS), ...flags],
    env: {
      FENMYR_BUILD_STAMP: BUILD_STAMP,
      ...process.env,
      ...ownFolders(data, tmp),
      ...NO_REAL_CLAUDE,
      // a stand-in on Windows needs the script beside it, so it is found on PATH there and not through a link
      ...(typeof claude === 'string' && process.platform === 'win32'
        ? { PATH: `${path.dirname(claude)}${path.delimiter}${process.env.PATH ?? ''}` }
        : {}),
      ...env,
      XDG_DATA_HOME: data,
      HOME: data,
    },
  });
  const page = await app.firstWindow();
  // The host's listeners are put back behind a timer in the app's main process, so the app itself ships no delay. The
  // page's first load has asked a few things already; the reload below asks them again, late.
  if (HOST_DELAY_MS > 0)
    await app.evaluate(({ ipcMain }, ms) => {
      const heard = ipcMain.listeners('fenmyr');
      ipcMain.removeAllListeners('fenmyr');
      for (const listener of heard)
        ipcMain.on('fenmyr', (...args) => {
          setTimeout(() => Reflect.apply(listener, ipcMain, args), ms);
        });
    }, HOST_DELAY_MS);
  if (CPU_SLOW > 1)
    await (await app.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOW });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  collectPolicyViolations(page, errors);
  await page.waitForFunction(() => window.__fenmyr?.curBoard());
  const store = {
    'fenmyr:onboarded': '1',
    'fenmyr:newsSeen': version,
    'fenmyr:settings': JSON.stringify({ ...QUIET, ...settings }),
    ...(open ? { 'fenmyr:last': open } : {}),
    ...(guidesOffer ? {} : { 'fenmyr:guidesOffered': JSON.stringify(['*']) }),
    ...(tourOffer ? {} : { 'fenmyr:toursOffered': JSON.stringify(['prototype', 'process']) }),
    ...(vibeNudge ? {} : { 'fenmyr:vibeNudged': JSON.stringify(['*']) }),
    ...(lookOffer ? {} : { 'fenmyr:lookOffered': JSON.stringify(['*']) }),
  };
  await app.context().addInitScript(s => {
    // it runs in every frame, and a prototype's sandboxed preview has no storage
    try {
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    } catch {}
  }, store);
  // before the clock, which replaces the page's timers with its own
  await watchTimers(app.context());
  if (clock) await installClock(app.context());
  // A change with no transition is delayed too, so a test that measures one at once cancels the delay for those elements (CHANGES_AT_ONCE in tests/modeBar.ts).
  if (MOTION_DELAY_MS > 0)
    await app.context().addInitScript(ms => {
      addEventListener('DOMContentLoaded', () => {
        // script motion (src/web/ui/motion.ts) waits the same time before its first frame
        document.documentElement.dataset.motionDelay = String(ms);
        const style = document.createElement('style');
        style.textContent = `*, *::before, *::after { transition-delay: ${ms}ms !important; animation-delay: ${ms}ms !important; }`;
        document.head.append(style);
      });
    }, MOTION_DELAY_MS);
  await prepare?.(app.context());
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  // the app fits the board 400 ms after it opens, and fittedBoard() says when that has run. tools/visual-diff.ts and
  // tests/perf.ts launch the other side's build with this launcher, and until the hook reaches it that side has none; its
  // fit and the start-up timers are then waited out by the timer count, which the launcher puts on any build
  if (await page.evaluate(() => typeof window.__fenmyr.fittedBoard === 'function'))
    await page.waitForFunction(() => {
      const open = window.__fenmyr.curBoard();
      return open && window.__fenmyr.fittedBoard() === open.id;
    });
  await settle(page);
  const close = async () => {
    try {
      await app.close();
    } finally {
      // Chromium's helper processes can still be writing into the folder just after the app has gone
      if (!kept) fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
    assertNoStrayPageErrors(errors, pageErrors);
  };
  return { app, page, data, errors, close };
}

/**
 * Without `ms`, waits for the page to be quiet (quiet() in settled.ts: no motion, no short timer of the app, no change
 * waiting to be written), after the top bars' saving words go and the fonts, the view and Myra's face are at rest. It
 * sleeps nothing: the start-up timers (the fit at 400 ms, the news at 700, the kept-aside line at 1000) are in the count.
 * `{ motion: false }` is the same without waiting for animations to end (see quiet()). With `ms` it sleeps that long
 * first and then waits for the saving words, the fonts and the view only, as it always has, which a test that guesses how
 * long the page takes writes; the budget counts those, and tools/sleep-migrate.ts swaps them for the first.
 */
export async function settle(page: Page, how?: number | { motion?: boolean }) {
  if (typeof how === 'number') {
    // sleeps on purpose: it is the wait every settle(page, ms) call asks for, and the budget counts each of those calls
    await page.waitForTimeout(how);
    await untilQuiet(page);
    return;
  }
  await untilQuiet(page);
  await quiet(page, how);
}

// the top bars' saving words gone, fonts loaded and the view at rest, then Myra's face stopped and two frames drawn
async function untilQuiet(page: Page) {
  await page.waitForFunction(
    () => {
      const busy = (id: string) => /saving|making/i.test(document.getElementById(id)?.textContent ?? '');
      const moving = document.getElementById('stage')?.classList.contains('moving');
      return document.fonts.status === 'loaded' && !busy('saved') && !busy('dvSaved') && !moving;
    },
    null,
    { timeout: 5000 },
  );
  await page.evaluate(() => window.__fenmyr.stopAnim());
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}
