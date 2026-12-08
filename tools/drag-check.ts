// "Before writing a drag loop, look for the shared one" (CLAUDE.md). Every drag in the renderer runs through dragLoop()
// in src/web/ui/dragLoop.ts, which ends it on pointerup and on pointercancel, so a drag the system takes back still ends.
// Fails when another file in src/web listens for pointerup and tools/drag-allowed.json doesn't say why it isn't a drag,
// when such a file doesn't also hear pointercancel, and when an entry names a file that no longer listens for pointerup.
// It reads the words as written: a file allowed for one listener could grow a second, which review catches.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const HELPER = 'src/web/ui/dragLoop.ts';
const ALLOWED = 'tools/drag-allowed.json';
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

type Allowed = { file: string; reason: string };
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// tools/drag-allowed.json, parsed where it enters: { "allowed": [{ file, reason }] }
function readAllowed(): Allowed[] {
  const raw: unknown = JSON.parse(read(ALLOWED));
  if (!isRecord(raw) || !Array.isArray(raw.allowed)) throw new Error(`${ALLOWED} holds { "allowed": [ … ] }`);
  const items: unknown[] = raw.allowed;
  return items.map((item, i) => {
    const where = `${ALLOWED} entry ${i + 1}`;
    if (!isRecord(item) || typeof item.file !== 'string') throw new Error(`${where} needs a file`);
    if (typeof item.reason !== 'string' || item.reason.trim().split(/\s+/).length < 3)
      throw new Error(`${where} needs a reason in plain words: why this pointerup is not a drag`);
    return { file: item.file, reason: item.reason };
  });
}

// the lines that name an event, leaving out comments, which may talk about one
const code = (text: string) =>
  text.split('\n').map((line, i) => ({ line: i + 1, text: /^\s*(\/\/|\*|\/\*)/.test(line) ? '' : line }));
const naming = (text: string, event: string) => code(text).filter(l => l.text.includes(event));

const scripts = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src/web'], {
  cwd: ROOT,
  encoding: 'utf8',
})
  .split('\n')
  .filter(f => f.endsWith('.ts') && f !== HELPER && fs.existsSync(path.join(ROOT, f)));
const allowed = readAllowed();
const listening = new Map(
  scripts.map((f): [string, string] => [f, read(f)]).filter(([, text]) => naming(text, 'pointerup').length),
);

const lines: string[] = [];
for (const [file, text] of listening) {
  const entry = allowed.find(a => a.file === file);
  if (!entry)
    for (const l of naming(text, 'pointerup'))
      lines.push(
        `${file}:${l.line}: listens for pointerup outside dragLoop(). Move the drag onto dragLoop() from ${HELPER}, ` +
          `or, if it is not a drag, add { "file": "${file}", "reason": "…" } to ${ALLOWED}.`,
      );
  else if (!naming(text, 'pointercancel').length)
    lines.push(`${file}: listens for pointerup but not pointercancel, so a pointer the system takes back never ends.`);
}
for (const a of allowed)
  if (!listening.has(a.file)) lines.push(`${ALLOWED}: ${a.file} no longer listens for pointerup. Remove the entry.`);

if (lines.length) {
  console.error(lines.join('\n'));
  console.error(
    '\nA drag ends on pointerup and on pointercancel, through dragLoop() (CLAUDE.md, "One area per module": look for the shared drag loop).',
  );
  process.exit(1);
}
console.log(`drag check: every pointerup in src/web is dragLoop()'s or one of ${allowed.length} allowed`);
