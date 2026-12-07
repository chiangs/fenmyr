// A crash of the host itself leaves a minidump on this computer, and nothing is sent anywhere. Crashpad only runs when
// crashReporter.start was called, so a dump here says the app called it. The dump is in the folder Chromium keeps for it
// (~/.config/Fenmyr/Crashpad), not in logs/ with the file a person sends in a report: it can hold memory.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { until } from './support/hostLogFile.ts';
import { launch } from './support/launch.ts';

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-dump-'));
const config = path.join(data, 'config');
const dumps = path.join(config, 'Fenmyr', 'Crashpad');
const l = await launch({ data, env: { XDG_CONFIG_HOME: config } });
const found = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.dmp')) : []);

// the host dies on the spot, so the call that asked it to never answers
await l.app.evaluate(() => process.crash()).catch(() => null);
await until(
  'a minidump',
  () => found(path.join(dumps, 'pending')).length + found(path.join(dumps, 'completed')).length > 0,
);
// uploadToServer is false: a report stays where it was written, and the log folder holds only the log
assert.deepStrictEqual(found(path.join(dumps, 'completed')), [], 'nothing was uploaded');
assert.deepStrictEqual(fs.readdirSync(path.join(data, 'fenmyr', 'logs')).sort(), ['fenmyr.log']);

fs.rmSync(data, { recursive: true, force: true });
console.log('HOST LOG DUMP OK');
