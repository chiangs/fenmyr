import { type AppBuild, detailsText } from './buildStamp.ts';
import { CHANNEL_NAMES, type UpdateChannel } from './updateChannel.ts';

// What Settings → About → Copy diagnostics puts on the clipboard: the build and what it runs on, then the end of the
// host's log (src/host/log.ts), as plain text to paste into a GitHub issue. The log keeps out what a person wrote (the
// rule is in src/host/callLog.ts); this is the last pass over the whole text, for the home folder.

/** How many lines of the log go in. */
export const LOG_LINES = 200;
// An issue's body can't pass 65,536 characters and the form has other fields, so the oldest lines go first
const MAX_LOG_CHARS = 30_000;

// A character as a path or a file address may hold it: itself, or its bytes as %XX, in either case
const inAddress = (c: string) =>
  [...new Set([c, c.toLowerCase(), c.toUpperCase()])].map(x =>
    x > '\x7f' ? encodeURIComponent(x.toWellFormed()) : `%${x.charCodeAt(0).toString(16)}`,
  );
const eitherWay = (name: string) =>
  [...name].map(c => `(?:\\u{${(c.codePointAt(0) ?? 0).toString(16)}}|${inAddress(c).join('|')})`).join('');

// Windows writes one folder in many ways: with either slash, in any case, as an address, and in the log with each \
// doubled by JSON. Its old short name (C:\Users\ADASMI~1) still holds part of the person's, so any short name in the
// same place goes too. A space ends the name, since the words of an error may follow it: what comes after is then left as
// it was, which is better than a name left in.
function windowsHome(home: string) {
  const parts = home.split(/[\\/]+/).filter(Boolean),
    last = parts.pop();
  if (!last || !parts.length) return null;
  // eight characters and three, each up to nine long in an address
  const slash = String.raw`(?:[\\/]|%5C|%2F)+`,
    inShort = String.raw`(?:[^\\/\s"%]|%(?!5C|2F|20))`,
    short = String.raw`${inShort}{1,72}(?:~|%7E)\d+(?:\.${inShort}{1,27})?`,
    longer = String.raw`[\p{L}\p{N}\p{M}_]|[.\-]+[\p{L}\p{N}_]|%(?:20|[C-F][0-9A-F])`;
  // Git for Windows' own programs write C:\Users as /c/Users. A server's slashes are read from their first one only, or a
  // long run of them would be read again from each.
  const [first = '', ...rest] = parts,
    letter = /^([a-z]):$/i.exec(first)?.[1],
    start = letter ? String.raw`(?:${eitherWay(first)}|(?<![\p{L}\p{N}])/${letter}(?=/))` : eitherWay(first),
    onServer = /^[\\/]/.test(home) ? String.raw`(?<![\\/]|%5C|%2F)${slash}` : '',
    above = [start, ...rest.map(eitherWay)].map(p => p + slash).join('');
  return new RegExp(`${onServer}${above}(?:${eitherWay(last)}|${short})(?!${longer})`, 'giu');
}

/** `text` with the folder `home` written as `~`, so a name in a path (`/home/ada/…`) never leaves the computer. A home
 *  that is only a root or a drive is left, since no name is in it. */
export function withoutHome(text: string, home: string) {
  if (/^(?:[A-Za-z]:|\\\\)/.test(home)) {
    const written = windowsHome(home);
    return written ? text.replace(written, '~') : text;
  }
  return home.length > 1 ? text.split(home).join('~') : text;
}

// a fence longer than any run of backticks inside it, so a line that holds ``` can't end the block early
function fenced(lines: string[]) {
  const longest = Math.max(0, ...(lines.join('\n').match(/`+/g) ?? []).map(run => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return [fence, ...lines, fence].join('\n');
}

export type DiagnosticsInput = {
  build: AppBuild;
  channel: UpdateChannel;
  /** The log's lines, oldest first, as the file holds them. */
  log: string[];
  home: string;
  /** When it was copied, so the last line of the log says how long ago it was. */
  at: Date;
};

export function diagnosticsText({ build, channel, log, home, at }: DiagnosticsInput) {
  // only an install made from a clone follows a channel
  const channelLine = build.install === 'clone' ? `Update channel: ${CHANNEL_NAMES[channel]}` : null;
  const header = [detailsText(build), channelLine, `Copied at ${at.toISOString()}`].filter(Boolean).join('\n');

  const kept: string[] = [];
  let size = 0;
  for (const line of log.slice(-LOG_LINES).reverse()) {
    size += line.length + 1;
    if (size > MAX_LOG_CHARS && kept.length > 0) break;
    kept.push(line);
  }
  kept.reverse();

  const count = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;
  const asked = Math.min(log.length, LOG_LINES);
  const note = kept.length < asked ? `the last ${count(kept.length)} of ${asked}` : count(kept.length);
  const body = kept.length > 0 ? `Log, ${note}, newest last\n${fenced(kept)}` : 'The log has no lines yet.';
  return withoutHome(`${header}\n\n${body}\n`, home);
}
