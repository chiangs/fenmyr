// End-to-end smoke test of the bridge: opens the real app (headless) with a throwaway data folder, and drives the bridge.
// It is the one that runs against an installed copy; the checks of what people see are in the smoke*.ts files beside it.
//   node tests/smoke.ts
//   FENMYR_APP=~/.local/lib/fenmyr/app node tests/smoke.ts   (an installed copy, with the Electron install.sh chose)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { askFiles } from './smoke/askFiles.ts';
import { bridge, exportsWritten } from './smoke/bridge.ts';
import { builder, explainer } from './smoke/builder.ts';
import { installPageKit, makeSmoke } from './smoke/kit.ts';
import { mediaOps } from './smoke/mediaOps.ts';
import { previewPages, repoOps } from './smoke/repoOps.ts';
import { sender } from './smoke/sender.ts';
import { crashed, report, watchConsole } from './smoke/session.ts';
import { writeStandIns } from './smoke/standIns.ts';
import { system } from './smoke/system.ts';
import { zipOps } from './smoke/zipOps.ts';
import { HEADLESS, MOUSE, TEST_RUN } from './support/launch.ts';
import { noOllama } from './support/noOllama.ts';
import { NO_REAL_CLAUDE } from './support/noRealClaude.ts';

(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-smoke-')),
    out = path.join(data, 'out');
  fs.mkdirSync(out);
  // the host writes to fixed names under the system's temporary folder (a preview, the files of a question), so two apps
  // at once would share them; this one gets its own
  const tmp = path.join(data, 'tmp');
  fs.mkdirSync(tmp);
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
  noOllama(data);
  const app = await electron.launch({
    ...(electronPath ? { executablePath: electronPath } : {}),
    args: [dir, '--no-sandbox', TEST_RUN, ...HEADLESS, MOUSE],
    env: {
      ...process.env,
      ...NO_REAL_CLAUDE,
      TMPDIR: tmp,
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
  // the first board is open and fitted: the bridge checks start from what people see first
  await page.waitForFunction(() => {
    const open = window.__fenmyr?.curBoard();
    return window.Fenmyr && document.querySelector('#side') && open && window.__fenmyr.fittedBoard() === open.id;
  });
  await page.addInitScript(installPageKit);
  await page.evaluate(installPageKit);
  const t = makeSmoke({ app, page, data, out, errors });
  await bridge(t);
  await mediaOps(t);
  await exportsWritten(t);
  await zipOps(t);
  await sender(t);
  await askFiles(t);
  await repoOps(t);
  await previewPages(t);
  await system(t);
  await builder(t);
  await explainer(t);
  const ok = report(t, 'Smoke test');
  await app.close();
  if (process.env.KEEP) console.log('output in', out);
  else fs.rmSync(data, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
})().catch(crashed('Smoke test'));
