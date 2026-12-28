import { type ChildProcess, type ChildProcessByStdio, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { HostError } from '../shared/hostError.ts';
import type { KeptAside } from '../shared/ops.ts';
import P from './paths.ts';
import { candidates, type Machine, pathEntries, programDirs, programEnv, startOptions, taskkill } from './programs.ts';

export type Untrusted<T> = { readonly [K in keyof T]?: unknown };

export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
export const text = (x: unknown): string => (typeof x === 'string' ? x : '');
export const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter(s => typeof s === 'string') : []);

const describe = (x: unknown) => {
  if (x === undefined || x === null) return 'nothing';
  if (Array.isArray(x)) return 'a list';
  switch (typeof x) {
    case 'number':
      return 'a number';
    case 'boolean':
      return 'true or false';
    default:
      return 'an object';
  }
};
const refuse = (words: string) => new HostError('bad-args', words);

/** What an argument must be where it enters a handler. Each gives the value back as what it checked, or throws `bad-args`
 *  with words that name the argument. `text` and `strings` are for what an empty value is a real call for; anything that
 *  names a board, a vault, a build or a place on disk takes `id`, `path` or `rel`. A module that checks more, such as
 *  a path that must sit inside a folder, still does. */
export const need = {
  text(x: unknown, what: string): string {
    if (typeof x !== 'string') throw refuse(`${what} must be text, not ${describe(x)}.`);
    return x;
  },
  /** One name, never a place: a slash would lead out of the folder the id names a file in, and `.` and `..` are places. */
  id(x: unknown, what: string): string {
    const s = need.text(x, what);
    if (!s) throw refuse(`${what} can't be empty.`);
    if (s.includes('/') || s.includes('\\') || s.includes('\0'))
      throw refuse(`${what} can't have a slash, a backslash or a null character in it.`);
    if (s === '.' || s === '..') throw refuse(`${what} can't be "." or "..".`);
    return s;
  },
  /** A place on this computer, by its full path. */
  path(x: unknown, what: string): string {
    if (typeof x !== 'string') throw refuse(`${what} must be a full path, not ${describe(x)}.`);
    if (!x) throw refuse(`${what} must be a full path, but it is empty.`);
    if (x.includes('\0')) throw refuse(`${what} can't have a null character in it.`);
    if (!path.isAbsolute(x)) throw refuse(`${what} must be a full path.`);
    return x;
  },
  /** A place inside a folder, by its path from there. Whether it stays inside is for the module that opens it. */
  rel(x: unknown, what: string): string {
    const s = need.text(x, what);
    if (!s) throw refuse(`${what} can't be empty.`);
    if (s.includes('\0')) throw refuse(`${what} can't have a null character in it.`);
    return s;
  },
  /** A finite number from `min` to `max`. */
  number(x: unknown, what: string, min: number, max: number): number {
    if (typeof x !== 'number' || !Number.isFinite(x)) throw refuse(`${what} must be a number, not ${describe(x)}.`);
    if (x < min || x > max) throw refuse(`${what} must be from ${min} to ${max}.`);
    return x;
  },
  strings(x: unknown, what: string): string[] {
    if (!Array.isArray(x)) throw refuse(`${what} must be a list of text, not ${describe(x)}.`);
    const odd = x.findIndex(item => typeof item !== 'string');
    if (odd !== -1) throw refuse(`${what} must be a list of text, but one item is ${describe(x[odd])}.`);
    return x.filter((item): item is string => typeof item === 'string');
  },
};

type JSONFile = { kind: 'ok'; value: unknown } | { kind: 'missing' } | { kind: 'corrupt' } | { kind: 'unreadable' };

// A file that isn't there, one that is there but doesn't parse, and one that couldn't be read (a permissions error, too
// many open files) are three different things, and only the first is safe to treat as empty.
function readJSONFile(f: string): JSONFile {
  let raw: string;
  try {
    raw = fs.readFileSync(f, 'utf8');
  } catch (e) {
    return isRecord(e) && e.code === 'ENOENT' ? { kind: 'missing' } : { kind: 'unreadable' };
  }
  try {
    return { kind: 'ok', value: JSON.parse(raw) };
  } catch {
    return { kind: 'corrupt' };
  }
}

// For files whose loss costs nothing, so missing, corrupt and unreadable all read as nothing.
export const readJSON = (f: string): unknown => {
  const r = readJSONFile(f);
  return r.kind === 'ok' ? r.value : undefined;
};

// Moves a file the app can't parse out of the way, so a later save can't overwrite what a person may still repair.
// If the move fails the folder can't be written either, so the save that would have overwritten it fails too. On Windows
// it also fails while something has the file open, which can be over by the time of that save, so it is tried again.
function keepAside(f: string): string | null {
  const kept = `${f}.bad-${Date.now()}`;
  try {
    renameOver(f, kept);
    return kept;
  } catch {
    return null;
  }
}

// What keepAside has left, newest first. Only the names it gives a file in the folders boards are in (Fenmyr's own and
// each linked repo's), the templates folder and the two files in the data folder are listed, so nothing else that
// happens to end in .bad-1 is mistaken for one.
export function keptAside(boardDirs: readonly string[]): KeptAside[] {
  const found: KeptAside[] = [];
  const scan = (dir: string, kindOf: (base: string) => Exclude<KeptAside['kind'], 'repoBoards'> | null) => {
    let names: string[] = [];
    try {
      names = fs.readdirSync(dir);
      // ignores on purpose: a folder that can't be read has nothing kept aside in it
    } catch {}
    for (const name of names) {
      const m = /^(.+)\.bad-(\d+)$/.exec(name),
        kind = m?.[1] === undefined ? null : kindOf(m[1]);
      if (m?.[2] !== undefined && kind) found.push({ name, kind, at: Number(m[2]) });
    }
  };
  for (const dir of boardDirs) scan(dir, base => (base.endsWith('.json') ? 'board' : null));
  scan(P.templatesDir, base => (base.endsWith('.json') ? 'template' : null));
  scan(P.support, base => (base === 'folders.json' ? 'folders' : base === 'vaults.json' ? 'vaults' : null));
  return found.sort((a, b) => b.at - a.at);
}

// A file changed in the last few seconds may still be being written from outside (a copy, a sync, Claude Code), and a
// writer that holds it open would go on writing into the renamed file, so only a settled one is kept aside.
const SETTLED_MS = 5000;
const settled = (f: string) => {
  try {
    return Date.now() - fs.statSync(f).mtimeMs > SETTLED_MS;
  } catch {
    return false;
  }
};

// For files that hold a person's work: a corrupt one is kept aside and reads as missing, an unreadable one is left where
// it is, because a passing glitch must never move a good file.
export function readJSONKeeping(f: string): unknown {
  const r = readJSONFile(f);
  if (r.kind === 'corrupt' && settled(f)) keepAside(f);
  return r.kind === 'ok' ? r.value : undefined;
}

// Windows refuses to rename over a file while something has it open (a virus scanner, the search index, a backup), which
// mostly lasts a moment. The waits come to half a second, and they block, because a save has to be done when it returns.
const RENAME_WAITS_MS = [10, 20, 40, 80, 150, 200];
const HELD = new Set<unknown>(['EPERM', 'EACCES', 'EBUSY']);
const block = (ms: number) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Renames `from` over `to`. On Windows a file that is held is tried again for about half a second, then it throws. */
export function renameOver(
  from: string,
  to: string,
  platform: NodeJS.Platform = process.platform,
  { rename, wait }: { rename: (from: string, to: string) => void; wait: (ms: number) => void } = {
    rename: fs.renameSync,
    wait: block,
  },
) {
  for (const ms of platform === 'win32' ? RENAME_WAITS_MS : []) {
    try {
      return rename(from, to);
    } catch (e) {
      if (!isRecord(e) || !HELD.has(e.code)) throw e;
      wait(ms);
    }
  }
  rename(from, to);
}

// a temporary file swapped in, so a crash mid-save never leaves half a file
export function writeAtomic(f: string, data: string | Iterable<string>) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.tmp`;
  if (typeof data === 'string') fs.writeFileSync(tmp, data);
  else writeParts(tmp, data);
  renameOver(tmp, f);
}

// a file from its pieces, written as they come in runs of about 64 KB
function writeParts(f: string, parts: Iterable<string>) {
  const fd = fs.openSync(f, 'w'),
    put = (text: string) => {
      const bytes = Buffer.from(text);
      for (let at = 0; at < bytes.length; ) at += fs.writeSync(fd, bytes, at);
    };
  try {
    let run = '';
    for (const part of parts) {
      run += part;
      if (run.length < 65536) continue;
      put(run);
      run = '';
    }
    put(run);
  } finally {
    fs.closeSync(fd);
  }
}

// JSON can't hold NaN or infinity; the Mac app swaps them for 0, so this does too
export const jsonSafe = (v: unknown) =>
  JSON.stringify(v, (_k, x) => (typeof x === 'number' && !Number.isFinite(x) ? 0 : x));

const WINDOWS = process.platform === 'win32';
const home = os.homedir();
const machine = (): Machine => ({ platform: process.platform, env: process.env, home });

/** The full path of a program, or null. On Windows it can be a `.cmd`, which Node won't start without a shell. */
export function which(name: string, dirs = pathEntries(machine())): string | null {
  for (const f of candidates(name, dirs, machine())) {
    try {
      fs.accessSync(f, fs.constants.X_OK);
      return f;
      // ignores on purpose: a folder without the program is the usual case, and the search goes on to the next
    } catch {}
  }
  return null;
}
export const pathDirs = () => programDirs(machine());
export const env = () => programEnv(machine());

/** How a program ended. `code` is null when it was stopped before it ended by itself, and -1 when it never started. */
export type RunResult = { code: number | null; out: Buffer; err: Buffer };

// Every program the host starts, still running.
const tracked = new Set<ChildProcess>();

type Piped<I extends 'pipe' | 'ignore'> = { cwd?: string; env?: NodeJS.ProcessEnv; stdio: [I, 'pipe', 'pipe'] };

export function spawnTracked(
  cmd: string,
  args: string[],
  options: Piped<'pipe'>,
): ChildProcessByStdio<Writable, Readable, Readable>;
export function spawnTracked(
  cmd: string,
  args: string[],
  options: Piped<'ignore'>,
): ChildProcessByStdio<null, Readable, Readable>;
export function spawnTracked(cmd: string, args: string[], options: Piped<'pipe'> | Piped<'ignore'>) {
  const how = startOptions(process.platform);
  const p =
    options.stdio[0] === 'pipe'
      ? spawn(cmd, args, { ...options, ...how, stdio: ['pipe', 'pipe', 'pipe'] })
      : spawn(cmd, args, { ...options, ...how, stdio: ['ignore', 'pipe', 'pipe'] });
  if (p.pid !== undefined) {
    tracked.add(p);
    p.once('exit', () => tracked.delete(p));
  }
  return p;
}

function signalGroup(p: ChildProcess, signal: NodeJS.Signals) {
  try {
    if (p.pid === undefined) p.kill(signal);
    else process.kill(-p.pid, signal);
    // ignores on purpose: ESRCH means the group is already gone, which is what was wanted
  } catch {}
}

function endTree(p: ChildProcess) {
  // Once it has exited, Windows may have given its number to another program. What it started can still hold its output
  // open, and whoever waits for that to close would wait on, so it is closed here.
  if (p.pid === undefined || p.exitCode !== null || p.signalCode !== null) {
    p.stdout?.destroy();
    p.stderr?.destroy();
    return;
  }
  const { file, args } = taskkill([p.pid], process.env);
  spawn(file, args, { windowsHide: true, stdio: 'ignore' }).on('error', () => p.kill());
}

const KILL_AFTER_MS = 5000;
/** Stops a program and what it started, then kills them if the program is still there five seconds later. Windows has no
 *  polite stop for a program without a window, so there they are ended at once. */
export function stopGroup(p: ChildProcess) {
  if (WINDOWS) return endTree(p);
  signalGroup(p, 'SIGTERM');
  const late = setTimeout(() => {
    if (p.exitCode === null && p.signalCode === null) signalGroup(p, 'SIGKILL');
  }, KILL_AFTER_MS);
  late.unref();
  p.once('exit', () => clearTimeout(late));
}

const QUIT_WAIT_MS = 5000;
/** Stops every program the host started, as Fenmyr quits. On Windows it waits until they have ended: Windows ends
 *  Fenmyr's own children with it, which would take a `taskkill` still at work and leave what the programs started. */
export function stopChildren() {
  if (WINDOWS) {
    const pids = [...tracked].flatMap(p => p.pid ?? []);
    const { file, args } = taskkill(pids, process.env);
    if (pids.length) spawnSync(file, args, { windowsHide: true, stdio: 'ignore', timeout: QUIT_WAIT_MS });
    return;
  }
  for (const p of tracked) signalGroup(p, 'SIGTERM');
}

// collects what the program prints and stops it after `timeout` seconds; `input` is what it reads on stdin, which is
// /dev/null without it. `signal` stops it at once when it aborts, and a program that is stopped before it starts never
// does; it ends as it does when it closes.
export function run(
  cmd: string,
  args: string[],
  timeout: number,
  extraEnv: Record<string, string> = {},
  cwd = P.support,
  input?: string,
  signal?: AbortSignal,
): Promise<RunResult> {
  return new Promise(resolve => {
    const out: Buffer[] = [],
      err: Buffer[] = [];
    let p: ChildProcessByStdio<Writable | null, Readable, Readable>;
    if (signal?.aborted)
      return resolve({ code: -1, out: Buffer.alloc(0), err: Buffer.from('Stopped before it began.') });
    try {
      fs.mkdirSync(cwd, { recursive: true }); // the folder we run in has to exist (a fresh install, or a test)
      // ignores on purpose: if the folder can't be made, the program fails to start just below and that is reported
    } catch {}
    try {
      const opts = { cwd, env: { ...env(), ...extraEnv } };
      p =
        input === undefined
          ? spawnTracked(cmd, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] })
          : spawnTracked(cmd, args, { ...opts, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      return resolve({ code: -1, out: Buffer.alloc(0), err: Buffer.from(e instanceof Error ? e.message : String(e)) });
    }
    // A program that exits without reading its input (a test's stand-in, or an old Claude Code) fails the write with
    // EPIPE, and a stream error nobody listens to would crash the host.
    p.stdin?.on('error', () => {});
    p.stdin?.end(input);
    let cut = false;
    const stop = () => {
      // Windows gives a program it ended a code of 1, like one that failed; one that ended well as it was stopped keeps its 0
      cut ||= WINDOWS && p.exitCode === null;
      stopGroup(p);
    };
    const killer = setTimeout(stop, timeout * 1000);
    signal?.addEventListener('abort', stop, { once: true });
    const ended = () => {
      clearTimeout(killer);
      signal?.removeEventListener('abort', stop);
    };
    p.stdout.on('data', (d: Buffer) => out.push(d));
    p.stderr.on('data', (d: Buffer) => err.push(d));
    p.on('error', e => {
      ended();
      resolve({ code: -1, out: Buffer.concat(out), err: Buffer.from(e.message) });
    });
    p.on('close', code => {
      ended();
      resolve({ code: cut && code !== 0 ? null : code, out: Buffer.concat(out), err: Buffer.concat(err) });
    });
  });
}
