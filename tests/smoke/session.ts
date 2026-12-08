import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { launch, MOUSE } from '../support/launch.ts';
import { installPageKit, makeSmoke, type Smoke } from './kit.ts';
import { writeStandIns } from './standIns.ts';

// Google Fonts can't be reached from every test machine
const OFFLINE_FONTS = /fonts\.(googleapis|gstatic)\.com/;

export const watchConsole = (page: Page, errors: string[]) =>
  page.on('console', m => m.type() === 'error' && !OFFLINE_FONTS.test(m.location().url || '') && errors.push(m.text()));

// What a smoke file prints when it ends: every check's result, and on GitHub an annotation with them, since the job log
// isn't always at hand. The caller's `ok` is false for a failed check or an error in the page.
export function report(t: Smoke, name: string): boolean {
  console.log(JSON.stringify({ ...t.results, errors: t.errors, failed: t.failures }, null, 1));
  const ok = !t.errors.length && !t.failures.length;
  if (!ok && process.env.GITHUB_ACTIONS) {
    const brief = { failed: t.failures, errors: t.errors, ...t.results };
    console.log(
      `::error title=${name} failed::` +
        JSON.stringify(brief, (_k, v) => (typeof v === 'string' && v.length > 160 ? `${v.slice(0, 60)}…` : v))
          .replace(/%/g, '%25')
          .replace(/\n/g, ' ')
          .slice(0, 6000),
    );
  }
  if (t.failures.length) console.log('failed checks:', t.failures.join(', '));
  console.log(ok ? 'SMOKE OK' : 'SMOKE FAILED');
  return ok;
}

export const crashed = (name: string) => (e: unknown) => {
  console.error(e);
  if (process.env.GITHUB_ACTIONS)
    console.log(
      `::error title=${name} crashed::` +
        String((e instanceof Error && e.stack) || e)
          .replace(/%/g, '%25')
          .replace(/\n/g, '%0A')
          .slice(0, 4000),
    );
  process.exit(1);
};

// One smoke file: opens the app on a fresh data folder with the stand-ins, so the file sets up its own state and needs
// no other section to have run first, runs its sections, and prints what they found. `settings` are the person's
// settings, over the quiet ones every test launch starts with.
export async function runSmoke(
  name: string,
  sections: (t: Smoke) => Promise<void>,
  settings: Record<string, unknown> = {},
) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-smoke-')),
    out = path.join(data, 'out');
  fs.mkdirSync(out);
  const { whisper, model } = writeStandIns(data);
  const app = await launch({
    data,
    // her motion and the cards' tilt are on, as they are for a person; the test launch turns both off
    settings: { motion: true, tilt: true, ...settings },
    // headless Chromium reports no mouse, which keeps the app's own cursor off; people have one
    flags: [MOUSE],
    prepare: async context => {
      await context.addInitScript(() => {
        // With every transition started late (tools/run-tests.ts --lag), the cursor's name tag changes the path's d on
        // every frame, which starts a transition each time, and the page is never still. The tag has no transition of
        // its own.
        addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style');
          style.textContent = '.mcur .tagbg path { transition: none !important; }';
          document.head.append(style);
        });
      });
    },
    env: { FENMYR_WHISPER_BIN: whisper, FENMYR_WHISPER_MODEL: model },
    // report() fails the run on any of app.errors, which the smoke checks also read, so close() has nothing to add
    pageErrors: { ignoreAll: true, why: 'the smoke file judges app.errors itself, in report()' },
  });
  try {
    watchConsole(app.page, app.errors);
    await app.page.addInitScript(installPageKit);
    await app.page.evaluate(installPageKit);
    // opening and closing the chat over and over makes her dizzy, which would land in the middle of other checks; the
    // check of her dizziness switches it back on
    await app.page.evaluate(() => window.__fenmyr.dizzyAuto(false));
    const t = makeSmoke({ app: app.app, page: app.page, data, out, errors: app.errors });
    await sections(t);
    const ok = report(t, name);
    await app.close();
    if (process.env.KEEP) console.log('output in', out);
    else fs.rmSync(data, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  } catch (e) {
    await app.close().catch(() => undefined);
    throw e;
  }
}
