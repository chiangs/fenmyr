// "The board's keys are quiet under a cover" (CLAUDE.md). A listener for the board's keys, paste, copy or cut registers
// with onBoard() in src/web/ui/cover.ts, which leaves it uncalled while Settings, a dialog, setup or the What's new card
// is over the board. Fails when another file in src/web listens for one of those on the window, the document or the body
// and tools/key-allowed.json doesn't say why its keys are not the board's, and when an entry names a file that no longer
// does. A listener on anything else, such as the bar, is that element's own and doesn't count.
// It reads the words as written, over line breaks too. It can't see an event held in a variable, such as a loop over a
// list of names, or an onkeydown property, and a file allowed for one listener could grow a second: review catches those.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const HELPER = 'src/web/ui/cover.ts';
const ALLOWED = 'tools/key-allowed.json';
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

type Allowed = { file: string; reason: string };
type Heard = { line: number; event: string };
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function readAllowed(): Allowed[] {
  const raw: unknown = JSON.parse(read(ALLOWED));
  if (!isRecord(raw) || !Array.isArray(raw.allowed)) throw new Error(`${ALLOWED} holds { "allowed": [ … ] }`);
  const items: unknown[] = raw.allowed;
  return items.map((item, i) => {
    const where = `${ALLOWED} entry ${i + 1}`;
    if (!isRecord(item) || typeof item.file !== 'string') throw new Error(`${where} needs a file`);
    if (typeof item.reason !== 'string' || item.reason.trim().split(/\s+/).length < 3)
      throw new Error(`${where} needs a reason in plain words: why these keys are not the board's`);
    return { file: item.file, reason: item.reason };
  });
}

const LISTENS =
  /(?<![\w$.])(?:(?:window|document(?:\s*\.\s*body)?)\s*\.\s*)?addEventListener\(\s*['"`](keydown|keyup|keypress|paste|copy|cut)['"`]/g;

// the listeners in a file, leaving out comments, which may talk about one; a blanked line keeps the line numbers true
function heard(text: string): Heard[] {
  const code = text
    .split('\n')
    .map(line => (/^\s*(\/\/|\*|\/\*)/.test(line) ? '' : line))
    .join('\n');
  return [...code.matchAll(LISTENS)].map(m => ({
    line: code.slice(0, m.index).split('\n').length,
    event: m[1] ?? '',
  }));
}

const scripts = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src/web'], {
  cwd: ROOT,
  encoding: 'utf8',
})
  .split('\n')
  .filter(f => f.endsWith('.ts') && f !== HELPER && fs.existsSync(path.join(ROOT, f)));
const allowed = readAllowed();
const listening = new Map(
  scripts.map((f): [string, Heard[]] => [f, heard(read(f))]).filter(([, found]) => found.length),
);

const lines: string[] = [];
for (const [file, found] of listening)
  if (!allowed.some(a => a.file === file))
    for (const l of found)
      lines.push(
        `${file}:${l.line}: listens for ${l.event} outside onBoard(). Register it with onBoard() from ${HELPER}, ` +
          `or, if its keys are not the board's, add { "file": "${file}", "reason": "…" } to ${ALLOWED}.`,
      );
for (const a of allowed)
  if (!listening.has(a.file))
    lines.push(`${ALLOWED}: ${a.file} no longer listens for a key, a paste, a copy or a cut. Remove the entry.`);

if (lines.length) {
  console.error(lines.join('\n'));
  console.error(
    '\nThe board\'s keys are quiet while something is over it, through onBoard() (CLAUDE.md, "The board\'s keys are quiet under a cover").',
  );
  process.exit(1);
}
console.log(
  `key check: every key and clipboard listener in src/web is onBoard()'s or one of ${allowed.length} allowed`,
);
