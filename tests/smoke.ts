// End-to-end smoke test: opens the real app (headless) with a throwaway data folder, and drives the bridge.
//   node tests/smoke.ts
//   FENMYR_APP=~/.local/lib/fenmyr/app node tests/smoke.ts   (an installed copy, with the Electron install.sh chose)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { askFiles } from './smoke/askFiles.ts';
import { board, noteTags } from './smoke/board.ts';
import { bridge } from './smoke/bridge.ts';
import { builder, explainer } from './smoke/builder.ts';
import { chatInput } from './smoke/chatInput.ts';
import { boardOrder, clearButtons, cursorEdge, heightGrips, popups, shortcutLabels } from './smoke/chrome.ts';
import { deleteConfirm, deleteCurrent, deleteLastBoard } from './smoke/deletes.ts';
import { installPageKit, makeSmoke } from './smoke/kit.ts';
import { library } from './smoke/library.ts';
import { collectionCount, look } from './smoke/look.ts';
import { panels } from './smoke/panels.ts';
import { pictures } from './smoke/pictures.ts';
import { previewPages, repoOps } from './smoke/repoOps.ts';
import { sender } from './smoke/sender.ts';
import { crashed, report, watchConsole } from './smoke/session.ts';
import { commandsInPrompt, slash } from './smoke/slash.ts';
import { writeStandIns } from './smoke/standIns.ts';
import { zipOps } from './smoke/zipOps.ts';
import { HEADLESS, MOUSE, TEST_RUN } from './support/launch.ts';

(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-smoke-')),
    out = path.join(data, 'out');
  fs.mkdirSync(out);
  const { whisper, model } = writeStandIns(data);
  const dir = process.env.FENMYR_APP || path.join(import.meta.dirname, '..');
  // an installed copy says which Electron it runs on
  const installed: unknown = process.env.FENMYR_APP
      ? JSON.parse(fs.readFileSync(path.join(dir, 'install.json'), 'utf8'))
      : {},
    electronPath =
      installed && typeof installed === 'object' && 'electron' in installed && typeof installed.electron === 'string'
        ? installed.electron
        : undefined;
  const app = await electron.launch({
    ...(electronPath ? { executablePath: electronPath } : {}),
    args: [dir, '--no-sandbox', TEST_RUN, ...HEADLESS, MOUSE],
    env: {
      ...process.env,
      XDG_DATA_HOME: data,
      HOME: data,
      FENMYR_WHISPER_BIN: whisper,
      FENMYR_WHISPER_MODEL: model,
    },
  });
  // save dialogs answer themselves: everything lands in out/
  await app.evaluate(({ dialog }, out) => {
    dialog.showSaveDialog = async (...a: unknown[]) => {
      const o = a.find(x => !!x && typeof x === 'object' && 'defaultPath' in x),
        name = o && typeof o === 'object' && 'defaultPath' in o ? String(o.defaultPath).split('/').pop() : 'file';
      return { canceled: false, filePath: `${out}/${name}` };
    };
  }, out);
  const page = await app.firstWindow(),
    errors: string[] = [];
  await page.exposeFunction('__readArgs', () => fs.readFileSync(path.join(data, 'args.txt'), 'utf8'));
  page.on('pageerror', e => errors.push(e.message));
  watchConsole(page, errors);
  await page.waitForFunction(() => window.Fenmyr && document.querySelector('#side'));
  await page.waitForTimeout(2000);
  await page.addInitScript(installPageKit);
  await page.evaluate(installPageKit);
  const t = makeSmoke({ app, page, data, out, errors });
  await bridge(t);
  await zipOps(t);
  await sender(t);
  await askFiles(t);
  await repoOps(t);
  await previewPages(t);
  await builder(t);
  await explainer(t);
  await look(t);
  await collectionCount(t);
  await library(t);
  await board(t);
  await panels(t);
  await page.evaluate(() => window.__fenmyr.dizzyAuto(false)); // opening and closing the chat over and over makes her dizzy, which would land in the middle of other checks; it is switched back on for its own check below
  await slash(t);
  await chatInput(t);
  await pictures(t);
  await shortcutLabels(t);
  await boardOrder(t);
  await deleteConfirm(t);
  await deleteCurrent(t);
  await popups(t);
  await cursorEdge(t);
  await noteTags(t);
  await clearButtons(t);
  await heightGrips(t);
  await commandsInPrompt(t);
  await deleteLastBoard(t);
  const ok = report(t, 'Smoke test');
  await app.close();
  if (process.env.KEEP) console.log('output in', out);
  else fs.rmSync(data, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
})().catch(crashed('Smoke test'));
