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

/** Starts one on the models in a folder, which it only reads. What it says goes in `server.log` in `home`. */
export async function serve(models: string, home: string) {
  if (!fs.existsSync(path.join(models, 'blobs'))) throw new Error(`There are no models of Ollama's in ${models}.`);
  fs.mkdirSync(home, { recursive: true });
  const at = `127.0.0.1:${await freePort()}`,
    log = fs.openSync(path.join(home, 'server.log'), 'a'),
    // apart from this process, so a Ctrl-C leaves it up for as long as it takes to let the model go
    child = spawn('ollama', ['serve'], {
      env: plainEnv(process.env, at, models, home),
      stdio: ['ignore', log, log],
      detached: true,
    });
  fs.closeSync(log);
  const stop = () => void child.kill();
  process.once('exit', stop);
  let ended: string | undefined;
  child.once('error', e => {
    ended = e.message;
  });
  child.once('exit', code => {
    ended ??= `it ended with ${code}`;
  });
  const address = `http://${at}`;
  for (let tries = 0; tries < 60 && ended === undefined; tries++) {
    const up = await fetch(`${address}/api/version`).then(
      r => r.ok,
      () => false,
    );
    if (up) return { address, stop };
    await pause(250);
  }
  stop();
  throw new Error(`Ollama didn't start: ${ended ?? 'it never answered'}. See ${path.join(home, 'server.log')}.`);
}
