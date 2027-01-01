// What the trial was run on, since a time or a figure of memory means nothing without it.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { isRecord } from '../../src/shared/model.ts';
import type { Host } from './host.ts';
import type { Start } from './raw.ts';

function said(program: string, ...args: string[]) {
  try {
    return execFileSync(program, args, {
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'ignore'],
      // the commit is this checkout's, wherever the tool is started from
      cwd: import.meta.dirname,
    }).trim();
  } catch {
    return '';
  }
}

export async function startOf(host: Host): Promise<Start> {
  const [card = '', inUse = ''] = said(
      'nvidia-smi',
      '--query-gpu=name,memory.used',
      '--format=csv,noheader,nounits',
    ).split(', '),
    late = AbortSignal.timeout(5_000),
    version = await host.get(host.serverAddress(), '/api/version', late).catch(() => undefined);
  return {
    at: new Date().toISOString(),
    commit: said('git', 'rev-parse', '--short', 'HEAD') + (said('git', 'status', '--porcelain') ? ', changed' : ''),
    machine: {
      card: card || 'not known',
      ...(inUse ? { cardInUse: Number(inUse) } : {}),
      processor: os.cpus()[0]?.model.trim() ?? 'not known',
      memoryGB: Math.round(os.totalmem() / 1e9),
      system: `${os.type()} ${os.release()}`,
      server: isRecord(version) ? `Ollama ${String(version.version)}` : 'none',
    },
  };
}
