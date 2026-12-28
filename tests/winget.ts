// The install commands shown on Windows, with no window: the host answers winget there, and each tool's command is winget's.
import assert from 'node:assert';
import { packageManager } from '../src/host/install.ts';
import { installCommand } from '../src/web/repo/install.ts';

assert.strictEqual(packageManager('win32'), 'winget', 'Windows uses winget');
assert.strictEqual(packageManager('darwin'), 'brew', 'and a Mac still brew');

Object.assign(globalThis, { Fenmyr: { packageManager: async () => packageManager('win32') } });
const commands = {
  git: 'winget install --id Git.Git -e --scope user',
  gh: 'winget install --id GitHub.cli -e',
  ghUpdate: 'winget upgrade --id GitHub.cli -e',
  whisper: null,
} as const;
for (const tool of ['git', 'gh', 'ghUpdate', 'whisper'] as const)
  assert.strictEqual(await installCommand(tool), commands[tool], tool);
console.log('WINGET OK');
