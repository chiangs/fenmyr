import fs from 'node:fs';
import path from 'node:path';
import P from './paths.ts';

// A record of what went wrong, for a person to send with a bug report: one JSON object per line, in logs/fenmyr.log
// under the data folder. At 1 MB it becomes fenmyr.log.1, which replaces the one before, so at most two files exist.
//
// A line holds only strings, numbers and booleans, so a whole object (an op's arguments, a board) can't be passed in by
// mistake. What a call may put in one is decided in callLog.ts.
export type Fields = Record<string, string | number | boolean | null | undefined>;
export type Log = (kind: string, fields?: Fields) => void;

const NAME = 'fenmyr.log';
const MAX_BYTES = 1_000_000;
// every line is a few hundred bytes; one that isn't is a bug in the caller, and a cap keeps it from filling half the file
const MAX_LINE = 4000;

const sizeOf = (file: string) => {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
};

/** A log in `dir`, made on the first line. It never throws: a record that can't be kept must not break what it records.
 *  Each line is appended with a plain synchronous write. The line before a crash is the one that matters, and an async
 *  write is still in the queue when the process dies; one short append takes microseconds. */
export function createLog(dir: string, maxBytes = MAX_BYTES): Log {
  const file = path.join(dir, NAME);
  let size: number | undefined;
  const append = (text: string) => {
    try {
      fs.appendFileSync(file, text, { mode: 0o600 });
    } catch (e) {
      // the folder isn't there yet, or a person deleted it while the app ran
      if (!(e instanceof Error) || Reflect.get(e, 'code') !== 'ENOENT') throw e;
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.appendFileSync(file, text, { mode: 0o600 });
    }
  };
  return (kind, fields) => {
    try {
      const t = new Date().toISOString();
      let line = `${JSON.stringify({ t, kind, ...fields })}\n`;
      if (line.length > MAX_LINE) line = `${JSON.stringify({ t, kind, cut: line.length })}\n`;
      const bytes = Buffer.byteLength(line);
      size ??= sizeOf(file);
      if (size + bytes > maxBytes) {
        // if the old file can't be replaced, the log is cleared instead: a cap that fails to hold is worse than a gap
        try {
          fs.renameSync(file, `${file}.1`);
        } catch {
          fs.rmSync(file, { force: true });
        }
        size = 0;
      }
      append(line);
      size += bytes;
    } catch {
      // the next line looks at the file again
      size = undefined;
    }
  };
}

/** The last `count` lines of the log in `dir`, oldest first: the older file fills in when the current one has fewer, as it
 *  does just after the log turned over. A file that can't be read counts as empty. */
export function readTail(dir: string, count: number): string[] {
  const linesOf = (file: string) => {
    try {
      return fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .filter(line => line !== '');
    } catch {
      return [];
    }
  };
  const lines = linesOf(path.join(dir, NAME));
  return (lines.length < count ? [...linesOf(path.join(dir, `${NAME}.1`)), ...lines] : lines).slice(-count);
}

export const log: Log = createLog(P.logsDir);
