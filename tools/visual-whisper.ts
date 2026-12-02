import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Group, Step } from './visual-myra.ts';

// Settings → Connections → whisper.cpp, found with its model and not found. The row shows the program's path, so the
// paths are fixed ones, the same on both sides, and a whisper.cpp on this computer is never looked for.
const dir = path.join(os.tmpdir(), 'fenmyr-visual-whisper');
const program = path.join(dir, 'whisper-cli');
const model = path.join(dir, 'ggml-base.bin');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(program, '#!/bin/sh\n', { mode: 0o755 });
fs.writeFileSync(model, '');

const open: Step = async page => {
  await page.click('#gearBtn');
  await page.locator('#setTabs [data-tab="connections"]').click();
  // a reference without the row stops at the top of the tab
  const row = page.locator('#whisperSetup');
  if (!(await row.count())) return;
  // the sections above draw once their own checks answer, and would push the row away after the scroll
  await page.waitForFunction(
    () =>
      document.querySelector('#whisperSetup .conn') &&
      document.querySelector('#gitSetup .gs-step') &&
      !document.getElementById('conns')?.closest('section')?.textContent?.includes('checking…'),
  );
  await row.evaluate(el => el.closest('section')?.scrollIntoView({ block: 'center' }));
};

const group = (bin: string): Group => ({
  env: { FENMYR_WHISPER_BIN: bin, FENMYR_WHISPER_MODEL: model },
  states: [['settings', open]],
});

export const WHISPER_GROUPS: Record<string, Group> = {
  'whisper-found': group(program),
  'whisper-missing': group(path.join(dir, 'none', 'whisper-cli')),
};
