import fs from 'node:fs';
import { isRecord } from '../shared/model.ts';
import { readJSON, writeAtomic } from './util.ts';

// How an update ended. The installer closes Fenmyr before it puts the new one in place, so the copy that started it
// can't tell of a stop after that. It leaves a note of the build it was and the installer it started, and the copy that
// opens next reads the note against the build it is and what the installer last wrote in its log.

/** The installers say each step, and what went wrong, on a line of their own two spaces in. Details under a line are
 *  indented further, and asides are in brackets; the picture in front of a line (🫧, ✓) is left off. */
export function lastSaid(log: string) {
  try {
    return (
      fs
        .readFileSync(log, 'utf8')
        .split('\n')
        .filter(l => /^ {2}[^\s(]/.test(l))
        .at(-1)
        ?.replace(/^[^\p{L}\p{N}"]+/u, '')
        .trim()
        .replace(/:$/, '') ?? ''
    );
  } catch {
    return '';
  }
}

/** What to tell the person of an update that stopped early: when it was, the installer's last words and where its log is. */
export function stoppedWords(which: 'The update' | 'The last update', log: string) {
  const said = lastSaid(log);
  const why = said ? ` ${said}${/[.!?…]$/.test(said) ? '' : '.'}` : '';
  return `${which} stopped before it finished.${why} Everything it did is in ${log}.`;
}

export function noteBegan(note: string, build: string, pid: number) {
  writeAtomic(note, `${JSON.stringify({ build, pid })}\n`);
}
export const forgetBegan = (note: string) => fs.rmSync(note, { force: true });

// On Windows the installer hands over to a second PowerShell once it has the new code, and Windows ends the first with
// Fenmyr, so the second names itself in the log
const handedTo = (log: string) => {
  try {
    const pid = [...fs.readFileSync(log, 'utf8').matchAll(/^ {2}\(Installer (\d+)\)\r?$/gm)].at(-1)?.[1];
    return pid === undefined ? null : Number(pid);
  } catch {
    return null;
  }
};

export function runs(pid: number) {
  try {
    // one that has ended keeps its number until something collects it, which nothing does in some containers
    if (process.platform === 'linux') return !/\) Z /.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'));
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return isRecord(e) && e.code === 'EPERM';
  }
}

export type Began = { note: string; log: string; build: string; runs: (pid: number) => boolean };

/** What the update that began before this copy opened came to. The note goes once it has been answered for, so only one
 *  copy tells of it; while its installer still works there is nothing to say yet, and the note stays. */
function readEnded({ note, log, build, runs }: Began): 'running' | { stopped: string } | null {
  if (!fs.existsSync(note)) return null;
  const began = readJSON(note);
  if (!isRecord(began) || typeof began.build !== 'string' || typeof began.pid !== 'number') {
    forgetBegan(note);
    return null;
  }
  const updated = began.build !== build;
  const second = handedTo(log);
  if (!updated && (runs(began.pid) || (second !== null && runs(second)))) return 'running';
  forgetBegan(note);
  return updated ? null : { stopped: stoppedWords('The last update', log) };
}

const ASK_MS = 250;
// An installer that stops opens Fenmyr just before it says why and ends, so a copy that finds it at work looks again for
// this long. One that is still building after it closes this copy when it is done.
const WAIT_MS = 5000;
export async function whenEnded(began: Began, wait = WAIT_MS): Promise<string | null> {
  for (const until = Date.now() + wait; ; ) {
    const ended = readEnded(began);
    if (ended !== 'running') return ended?.stopped ?? null;
    if (Date.now() >= until) return null;
    await new Promise(done => setTimeout(done, ASK_MS));
  }
}
