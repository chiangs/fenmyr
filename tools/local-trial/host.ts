// The app's own host code, for the trial to send its calls through, with a data folder of the trial's. Each call is counted in
// the usage file under that folder, and a trial makes thousands, so they must not land in the person's own.
import path from 'node:path';

/** Loads what the trial needs of the host. The host reads where its data folder is as it loads, so this is done once, before
 *  anything else has loaded it. */
export async function loadHost(data: string) {
  const was = process.env.XDG_DATA_HOME;
  process.env.XDG_DATA_HOME = data;
  try {
    const { default: paths } = await import('../../src/host/paths.ts');
    if (paths.support !== path.join(data, 'fenmyr')) throw new Error('The host was loaded before the trial began.');
    const [{ chat, get, post }, { listLocal, serverAddress, setServer }, { NONE, runClaude }, { ask }] =
      await Promise.all([
        import('../../src/host/ollama.ts'),
        import('../../src/host/localModels.ts'),
        import('../../src/host/claude.ts'),
        import('../../src/host/prompts.ts'),
      ]);
    return { chat, get, post, listLocal, serverAddress, setServer, NONE, runClaude, ask };
  } finally {
    // Claude Code keeps files of its own under this name
    if (was === undefined) delete process.env.XDG_DATA_HOME;
    else process.env.XDG_DATA_HOME = was;
  }
}
export type Host = Awaited<ReturnType<typeof loadHost>>;

/** Today's prompt for Claude, with a local model's board in place of the whole snapshot. */
export const fullPrompt =
  ({ ask }: Pick<Host, 'ask'>) =>
  (board: string, request: string) =>
    ask({
      request,
      boardJSON: `{"cards":${board}}`,
      style: { name: '', chat: 'normal', emoji: false },
      commands: undefined,
      confirmed: false,
      mobbin: false,
      higgs: false,
      web: false,
      vaultNotes: [],
      vaultTasks: undefined,
      canVault: false,
      prototype: false,
      files: [],
      plan: undefined,
    });
