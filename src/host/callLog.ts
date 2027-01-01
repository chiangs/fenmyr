import os from 'node:os';
import { withoutHome } from '../shared/diagnosticsText.ts';
import { asCode, type ErrorCode, errorReply, HostError } from '../shared/hostError.ts';
import type { Ops } from '../shared/ops.ts';
import { type Fields, log } from './log.ts';
import { text, type Untrusted } from './util.ts';

// What the log keeps about a call, an error in the page or a failure in the host, and what it never keeps. The rule is
// here, in one place, because the file is sent to strangers with a bug report: a line may hold an op's name, how long it
// took, an error's code and class, where it was thrown and a few frames of its stack, and for an answer from a local
// model the model's name, its times and its token counts. It never holds an op's arguments or result, a board, a note, a
// file, a prompt or a token. Words come in only through `scrub`, and only from that name and from errors that are the
// app's own bug or whose code says the words are the app's (OUR_WORDS).

// Whether the words of an error with this code are the app's own, fixed text. The rest carry what came from outside: a
// Node error names a file, Claude Code's own output may echo a prompt, a refused file is named by what the person called it,
// and an unknown op is named by whatever the page sent. A new code has to say which it is: the table is a Record.
const OUR_WORDS: Record<ErrorCode, boolean> = {
  failed: false,
  missing: true,
  'bad-args': true,
  'unknown-op': false,
  timeout: true,
  'not-sent': false,
  'no-claude': true,
  signin: false,
  // these can name the server's address, the model or what it answered
  'no-server': false,
  'no-model': false,
  'bad-reply': false,
  'not-local': true,
  refused: true,
};

// Called many times a second, or once for every board or card on screen, so a line for each would bury the others: they
// log only when they fail or take over SLOW_MS. A name that isn't an op fails to compile.
const QUIET_OPS = [
  'save', // every edit, 400 ms after it
  'mediaBegin', // a recording or an import is one of these, a chunk for each slice of it, and an end
  'mediaChunk',
  'mediaEnd',
  'updateProgress', // asked every 2 s while an update runs
  'list', // the home view loads every board for its tiles, and a zip export every board it gathers
  'load',
  'vaultNote', // each Obsidian card on a board, when it opens
  'linkPreview', // each link card
  'fetchImage', // each picture card that has an address
  'protoExists', // a read for each prototype board on the home view, and each file Keep look reads
  'protoRead',
  'protoFiles',
  'protoLastChange',
  'log', // the page's own errors, which get a line of their own
] as const satisfies readonly (keyof Ops)[];
const quiet = new Set<string>(QUIET_OPS);
const SLOW_MS = 2000;

const HOME = os.homedir();
// A function's name is never a path: in `at C:\Users\Ada (old)\a.js:1:2` the bracket is part of the folder's name
const FRAME =
  /^\s*at (?:(?!(?:async )?(?:[A-Za-z]:[\\/]|\\|\/|file:))(?<fn>.*?) \()?(?<file>.+?):(?<line>\d+):(?<col>\d+)\)?$/;
const ERRNO = /^E[A-Z0-9]+$/;

/** The words of an error, for a line of the log: the snippet V8 quotes of text that didn't parse as JSON is cut (it is
 *  a piece of a board or a note), the home folder is `~`, and the rest is one line of at most `max` characters.
 *  Best effort: an error the app builds from content it should not have put in its words still carries it. */
export const scrub = (words: string, max = 300) =>
  withoutHome(words, HOME)
    .replace(/(?:\.\.\.)?"[\s\S]*"(?:\.\.\.)? is not valid JSON/, '"…" is not valid JSON')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** A file's name without its folder, query or address: where the code was, not whose computer it was on. A folder ends at
 *  either slash on every system. On Linux and a Mac a \ can be part of a file's own name, and then only what follows it is
 *  kept, which hides more and not less. */
export const fileName = (where: string) => {
  const query = /[?#].*$/;
  // what follows a ? can hold slashes, and so can what follows a # in an address; in a plain path a # is part of a name
  const bare = where.replace(where.includes('://') ? query : /\?.*$/, '');
  return (bare.split(/[\\/]/).at(-1) ?? '').replace(query, '');
};

type Frame = { text: string; internal: boolean };
function framesOf(stack: string): Frame[] {
  const found: Frame[] = [];
  for (const row of stack.split('\n')) {
    const g = FRAME.exec(row)?.groups;
    if (g?.file)
      found.push({
        text: `${g.fn ? `${g.fn} ` : ''}${fileName(g.file)}:${g.line}:${g.col}`,
        internal: g.file.startsWith('node:'),
      });
  }
  return found;
}

/** The frames of a stack, each as a function and a file's name with its line, in place of the message above them and the
 *  folders in the files' names. */
export const trimStack = (stack: string, most = 6) =>
  framesOf(stack)
    .slice(0, most)
    .map(f => f.text)
    .join(' | ')
    .slice(0, 600);

const whole = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : undefined);
const errnoOf = (err: Error) => {
  const code: unknown = Reflect.get(err, 'code');
  return typeof code === 'string' && ERRNO.test(code) ? code : undefined;
};

/** What a failed call leaves: its code, the class of what was thrown, the Node error's code (ENOENT) and the first frame
 *  that isn't Node's. Its words only where OUR_WORDS says they are the app's own. */
function failedFields(err: unknown): Fields {
  const { code, message } = errorReply(err);
  const fields: Fields = { code };
  if (OUR_WORDS[code]) fields.message = scrub(message);
  if (err instanceof Error && !(err instanceof HostError)) {
    fields.error = err.name.slice(0, 40);
    fields.errno = errnoOf(err);
    fields.at = framesOf(err.stack ?? '').find(f => !f.internal)?.text;
  }
  return fields;
}

/** The fields of the line a call gets, or null when it gets none: a quiet op that worked and was not slow. `failure` is
 *  there when the call failed, with what it threw. */
export function opFields(op: string, ms: number, failure?: { err: unknown }): Fields | null {
  if (!failure && quiet.has(op) && ms < SLOW_MS) return null;
  return { op: op.slice(0, 40), ms: Math.round(ms), ...(failure ? failedFields(failure.err) : {}) };
}

/** Logs a call that has been answered. It never throws, because it runs where a throw would send a second answer. */
export function logCall(op: string, startedAt: number, failure?: { err: unknown }) {
  try {
    const fields = opFields(op, performance.now() - startedAt, failure);
    if (fields) log('op', fields);
    // ignores on purpose: a record that can't be made must not break the call it records
  } catch {}
}

export type LocalCall = {
  provider: 'ollama';
  model: string;
  estimate?: number;
  read: number;
  wrote: number;
  ms: { load: number; first: number; total: number };
};
/** What an answer from a local model leaves: how long it took to load, to its first word and in all, and the tokens it
 *  read and wrote, beside what it was taken to be sent. Only what is named here, so nothing it was asked or said can come along. */
export const localFields = ({ provider, model, estimate, read, wrote, ms }: LocalCall): Fields => ({
  provider,
  model: scrub(model, 80),
  load: ms.load,
  first: ms.first,
  ms: ms.total,
  estimate,
  read,
  wrote,
});

/** What an error that nothing caught in the host leaves: its class, words, Node code and a few frames. A thrown value
 *  that isn't an Error is only named by its type, as it could be any text. */
export function thrownFields(err: unknown): Fields {
  if (!(err instanceof Error)) return { error: typeof err };
  return {
    error: err.name.slice(0, 40),
    message: scrub(err.message),
    errno: errnoOf(err),
    stack: trimStack(err.stack ?? '') || undefined,
  };
}

/** The fields of what the page tells `log`, which the host trusts no further than the rest of what a page sends. */
export function pageFields(a: Untrusted<Ops['log']['args']>): Fields {
  const code = asCode(a.code);
  const stack = trimStack(text(a.stack));
  return {
    event: a.kind === 'rejection' ? 'rejection' : 'error',
    code,
    message: code !== undefined && !OUR_WORDS[code] ? undefined : scrub(text(a.message)),
    source: fileName(text(a.source)) || undefined,
    line: whole(a.line),
    col: whole(a.col),
    stack: stack || undefined,
    dropped: whole(a.dropped),
  };
}

export const logPageError = (a: Untrusted<Ops['log']['args']>) => log('page-error', pageFields(a));
