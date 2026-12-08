import { type AppBuild, detailsText } from './buildStamp.ts';
import { CHANNEL_NAMES, type UpdateChannel } from './updateChannel.ts';

// What Settings → About → Copy diagnostics puts on the clipboard: the build and what it runs on, then the end of the
// host's log (src/host/log.ts), as plain text to paste into a GitHub issue. The log keeps out what a person wrote (the
// rule is in src/host/callLog.ts); this is the last pass over the whole text, for the home folder.

/** How many lines of the log go in. */
export const LOG_LINES = 200;
// An issue's body can't pass 65,536 characters and the form has other fields, so the oldest lines go first
const MAX_LOG_CHARS = 30_000;

/** `text` with the folder `home` written as `~`, so a name in a path (`/home/ada/…`) never leaves the computer. A folder
 *  of one character is the root, which no path is written under. */
export const withoutHome = (text: string, home: string) => (home.length > 1 ? text.split(home).join('~') : text);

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
