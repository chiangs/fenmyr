// The same tasks on Claude, each once, with the prompts a local model is sent. A task Claude fails is put right or dropped
// before any local model is tried on it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { wordsOf } from './host.ts';
import type { Call } from './matrix.ts';
import type { Run } from './raw.ts';
import type { Running } from './runner.ts';
import { askedOf, sentFor } from './sent.ts';

const SECONDS = 300;
// a few at once: none of them uses this computer's graphics card, and their times count for nothing
const AT_ONCE = 4;

export async function runReference(calls: readonly Call[], { host, raw, signal, say, begin }: Running) {
  const words = wordsOf(host),
    todo = calls.filter(call => !raw.has(call)),
    // an empty folder, since Claude Code reads the instructions of the one it is started in
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-trial-'));

  const one = async (call: Call) => {
    const sent = sentFor(call, words);
    let outcome: Run['outcome'] = { kind: 'refused', by: 'app' };
    if (sent) {
      const from = performance.now(),
        model = { provider: 'claude-code', id: call.tag } as const,
        text = await host.runClaude(sent.prompt, host.NONE, SECONDS, { cwd, model, signal, ephemeral: true }),
        total = Math.round(performance.now() - from);
      outcome = {
        kind: 'answered',
        text,
        cut: false,
        read: 0,
        cached: 0,
        wrote: 0,
        ms: { load: 0, first: total, total },
        spent: { reading: 0, writing: 0 },
      };
    }
    raw.add({
      ...call,
      at: new Date().toISOString(),
      chars: sent?.prompt.length ?? 0,
      asked: askedOf(sent?.prompt),
      outcome,
    });
    say(`${call.task}: ${outcome.kind}`);
  };

  if (todo.length) await begin();
  const queue = [...todo];
  const work = async () => {
    for (let call = queue.shift(); call; call = queue.shift()) await one(call);
  };
  try {
    // A call Claude Code gives no answer to says nothing of the task: nobody is signed in, or the plan is used up. It ends
    // the run once the ones under way have answered, and isn't kept, so the next run makes it again.
    const ends = await Promise.allSettled(
      Array.from({ length: AT_ONCE }, () =>
        work().catch((e: unknown) => {
          queue.length = 0;
          throw e;
        }),
      ),
    );
    for (const end of ends) if (end.status === 'rejected') throw end.reason;
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}
