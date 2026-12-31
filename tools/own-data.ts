// Runs something with a data folder of its own in place of the person's, and says what it left there. The host's modules
// read where the data folder is as they load, so a test that imports one before it sets its own home writes to the real
// folder of whoever runs it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function withOwnData<T>(run: (env: { XDG_DATA_HOME: string }) => Promise<T>) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-own-data-')),
    ours = path.join(data, 'fenmyr');
  try {
    const result = await run({ XDG_DATA_HOME: data });
    return { result, left: fs.existsSync(ours) ? fs.readdirSync(ours).sort() : [] };
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
}
