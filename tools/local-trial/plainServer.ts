// An Ollama server of the trial's own, with the settings a person gets who has changed none. One that is set up by hand may
// press its memory together or shorten its windows, and then neither the figures nor the answers are what others will see.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

/** What is set that a person's own server has not: it keeps no prompt it has read, so each is read as the first one is. */
const KEEPS_NO_PROMPT = { LLAMA_ARG_CACHE_RAM: '0' };
export const SETTINGS = "Ollama's own settings, and no prompts kept";

/** Everything but what is set for a server here, which would reach this one too. */
export function plainEnv(env: NodeJS.ProcessEnv, at: string, models: string, home: string): NodeJS.ProcessEnv {
  const rest = Object.entries(env).filter(([name]) => !/^(OLLAMA|LLAMA|GGML)_/.test(name));
  return {
    ...Object.fromEntries(rest),
    ...KEEPS_NO_PROMPT,
    HOME: home,
    OLLAMA_HOST: at,
    OLLAMA_MODELS: models,
    // the models are the person's, and it tidies away what it takes for left over
    OLLAMA_NOPRUNE: '1',
  };
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = net.createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const at = probe.address();
      probe.close(() => (at && typeof at === 'object' ? resolve(at.port) : reject(new Error('No port is free.'))));
    });
  });

/** Whether the model loaded last had to leave a part of itself off the graphics card, by what the server wrote as it loaded
 *  it. Ollama's own answer says so only of the model it runs beside that one, when there are two. */
export function spilled(log: string): boolean {
  const last = log.slice(Math.max(0, log.lastIndexOf('starting llama-server')));
  return last.includes('projected to use') && !last.includes('no changes needed');
}

/** Starts one on the models in a folder, which it only reads. What it says goes in `server.log` in `home`. */
export async function serve(models: string, home: string, signal?: AbortSignal) {
  if (!fs.existsSync(path.join(models, 'blobs'))) throw new Error(`There are no models of Ollama's in ${models}.`);
  fs.mkdirSync(home, { recursive: true });
  const at = `127.0.0.1:${await freePort()}`,
    file = path.join(home, 'server.log'),
    log = fs.openSync(file, 'a'),
    // a group of its own, so a Ctrl-C leaves it up for as long as it takes to let the model go
    child = spawn('ollama', ['serve'], {
      env: plainEnv(process.env, at, models, home),
      stdio: ['ignore', log, log],
      detached: true,
    });
  fs.closeSync(log);
  let ended: string | undefined;
  child.once('error', e => {
    ended = e.message;
  });
  child.once('exit', code => {
    ended ??= `it ended with ${code}`;
  });
  // with the program it runs the model in, which may be there still when the server isn't
  const end = (how: NodeJS.Signals) => {
    if (child.pid === undefined) return;
    try {
      process.kill(-child.pid, how);
    } catch {
      // ignores on purpose: nothing of it is left
    }
  };
  const atOnce = () => end('SIGKILL');
  process.once('exit', atOnce);
  async function stop() {
    end('SIGTERM');
    for (let tries = 0; tries < 50 && ended === undefined; tries++) await pause(100);
    atOnce();
    process.off('exit', atOnce);
  }
  const address = `http://${at}`;
  for (let tries = 0; tries < 60 && ended === undefined && !signal?.aborted; tries++) {
    const up = await fetch(`${address}/api/version`, { signal: AbortSignal.timeout(2_000) }).then(
      r => r.ok,
      () => false,
    );
    if (up) return { address, stop, spilled: () => spilled(fs.readFileSync(file, 'utf8')) };
    await pause(250);
  }
  await stop();
  signal?.throwIfAborted();
  throw new Error(`Ollama didn't start: ${ended ?? 'it never answered'}. See ${file}.`);
}
