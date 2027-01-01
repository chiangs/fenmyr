// What the trial was run on, since a time or a figure of memory means nothing without it.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { isRecord } from '../../src/shared/model.ts';
import type { Host } from './host.ts';
import type { About } from './raw.ts';

function said(program: string, ...args: string[]) {
  try {
    return execFileSync(program, args, {
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

export async function aboutRun(stage: string, host: Host): Promise<About> {
  const [card = '', inUse = ''] = said(
      'nvidia-smi',
      '--query-gpu=name,memory.used',
      '--format=csv,noheader,nounits',
    ).split(', '),
    late = AbortSignal.timeout(5_000),
    version = await host.get(host.serverAddress(), '/api/version', late).catch(() => undefined);
  return {
    v: 1,
    stage,
    started: new Date().toISOString(),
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
