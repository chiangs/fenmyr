// The process kit as the files a process prototype holds. tools/build.ts copies src/kit/process to dist/kit/process, and
// each file lands in the prototype's src/ at the same path (engine/flow.ts as src/engine/flow.ts), App.tsx in place of
// the starter's.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export function kitFiles(): Record<string, string> {
  const base = path.join(app.getAppPath(), 'dist', 'kit', 'process'),
    out: Record<string, string> = {};
  if (!fs.existsSync(base))
    throw new Error('This copy of Fenmyr has no process kit. Build it again, then try once more.');
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(path.join(base, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r);
      else if (e.isFile()) out[`src/${r}`] = fs.readFileSync(path.join(base, r), 'utf8');
    }
  };
  walk('');
  return out;
}
