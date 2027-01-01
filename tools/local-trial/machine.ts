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

/** How many models are on the graphics card, on any server, and what they take of it in bytes, as the card counts it. Ollama's
 *  own figure leaves out most of a model that runs with a smaller one beside it. Undefined where the card can't be asked. */
export type OnCard = { models: number; bytes: number };
export function onTheCard(): OnCard | undefined {
  const all = said('nvidia-smi', '--query-compute-apps=process_name,used_memory', '--format=csv,noheader,nounits');
  return all ? takenBy(all) : undefined;
}
/** The part of that list that is Ollama's: it runs each model in a program of this name. */
export function takenBy(list: string): OnCard {
  const each = list.split('\n').flatMap(line => /llama-server\b.*, *(\d+)$/.exec(line)?.[1] ?? []);
  return { models: each.length, bytes: each.reduce((sum, mb) => sum + Number(mb) * 1024 * 1024, 0) };
}

export async function startOf(host: Host, settings?: string): Promise<Start> {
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
      ...(settings ? { settings } : {}),
    },
  };
}
