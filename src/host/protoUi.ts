// The shared controls every React prototype gets, and the step that writes them into a prototype made before them.
import fs from 'node:fs';
import path from 'node:path';
import { SEG_FILES } from './protoSeg.ts';
import { SLIDER_FILES } from './protoSlider.ts';

/** Every shared control's files, by their path in a prototype's folder. */
export const UI_FILES: Record<string, string> = { ...SLIDER_FILES, ...SEG_FILES };

/** Writes each shared control's file into a React prototype's folder where it is missing and leaves every file there as
 *  it is, so a prototype made before a control gains it at its next build and a copy the builder or the person edited
 *  stays theirs. A file that can't be written is logged and doesn't stop the build. */
export function ensureUiFiles(dir: string) {
  for (const [rel, body] of Object.entries(UI_FILES)) {
    const file = path.join(dir, rel);
    if (fs.existsSync(file)) continue;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // wx, so a file that appears between the check and the write is never overwritten
      fs.writeFileSync(file, body, { flag: 'wx' });
    } catch (e) {
      console.warn(`Fenmyr couldn't write ${file}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
