import fs from 'node:fs';
import path from 'node:path';

/** Points an app or a host module that keeps its data under `data` (XDG_DATA_HOME) at a server that isn't there, so a test
 *  never lists the models of the computer it runs on, nor asks one of them. A test that wants a server gives its address.
 *  A folder that has an address keeps it. `tests/noOllama.ts` fails when something starts the app without it. */
export function noOllama(data: string, address = 'http://127.0.0.1:1') {
  const file = path.join(data, 'fenmyr', 'local-server.json');
  if (fs.existsSync(file) && address === 'http://127.0.0.1:1') return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ address }));
}
