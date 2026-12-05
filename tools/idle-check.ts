// "Nothing draws while nobody is looking" (CLAUDE.md). Fails when something in the renderer repeats by itself and nothing
// says what it does while the window is away: a CSS animation that runs forever, an .animate() or SVG animation that does,
// a frame loop that schedules itself, or a setInterval faster than FAST_MS. Each one is either in the table of what rests
// (src/web/ui/awayRests.ts, which ui/away.ts reads to hold those animations still) or in tools/idle-allowed.json with the
// reason it keeps going. It fails too on an entry in either that no longer matches anything, so the lists stay true, and on
// a table entry whose `body.away` rules are not in web/style.css with `animation-iteration-count: 0` and
// `animation-fill-mode: forwards`, which are what draw an animation that starts while away already at rest.
// What it finds is in tools/idle-sources.ts. It reads names, lines and selectors as written, not which elements they reach, so
// tests/idleScenes.ts is the check that a window left alone draws nothing, and node tools/idle-probe.ts --away measures it.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { type Allowed, cssLoops, judge, KINDS, type Kind, type Source, scriptLoops, svgLoops } from './idle-sources.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const ALLOWED = 'tools/idle-allowed.json';
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isKind = (v: unknown): v is Kind => KINDS.some(k => k === v);

// tools/idle-allowed.json, parsed where it enters: { "allowed": [{ kind, file, match, reason }] }
function readAllowed(): Allowed[] {
  const raw: unknown = JSON.parse(read(ALLOWED));
  if (!isRecord(raw) || !Array.isArray(raw.allowed)) throw new Error(`${ALLOWED} holds { "allowed": [ … ] }`);
  const items: unknown[] = raw.allowed;
  return items.map((item, i) => {
    const where = `${ALLOWED} entry ${i + 1}`;
    if (!isRecord(item)) throw new Error(`${where} is not an object`);
    const { kind, file, match, reason } = item;
    if (!isKind(kind)) throw new Error(`${where} needs a kind, one of ${KINDS.join(', ')}`);
    if (typeof file !== 'string' || typeof match !== 'string' || !match)
      throw new Error(`${where} needs a file and a match, both text`);
    if (typeof reason !== 'string' || reason.trim().split(/\s+/).length < 3)
      throw new Error(`${where} needs a reason in plain words: what it does while the window is away`);
    return { kind, file, match, reason };
  });
}

const tracked = (...paths: string[]) =>
  execFileSync('git', ['ls-files', '-co', '--exclude-standard', ...paths], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(f => f && fs.existsSync(path.join(ROOT, f)));

const sheets = tracked('web').filter(f => /^web\/[^/]+\.css$/.test(f));
const scripts = tracked('src/web').filter(f => f.endsWith('.ts'));
const page = 'web/index.html';
const sources: Source[] = [
  ...sheets.flatMap(f => cssLoops(f, read(f))),
  ...scripts.flatMap(f => [...scriptLoops(f, read(f)), ...svgLoops(f, read(f))]),
  ...svgLoops(page, read(page)),
];
const allowed = readAllowed();
const verdict = judge(sources, allowed, sheets.map(read).join('\n'));

const lines: string[] = [];
for (const s of verdict.unlisted) {
  const entry = s.kind === 'css' ? s.key : s.key.slice(0, 70);
  lines.push(
    `${s.file}:${s.line}: ${s.what}`,
    `  It is not in src/web/ui/awayRests.ts and not in ${ALLOWED}. To allow it: ` +
      `{ "kind": "${s.kind}", "file": "${s.file}", "match": ${JSON.stringify(entry)}, "reason": "…" }`,
  );
}
for (const a of verdict.staleAllowed)
  lines.push(
    `${ALLOWED}: ${a.kind} "${a.match}" in ${a.file} matches nothing, or something that already rests. Remove the entry.`,
  );
for (const { rest, why } of verdict.staleRests)
  lines.push(`src/web/ui/awayRests.ts: "${rest.name}": ${why}. Fix the entry or remove it.`);

if (lines.length) {
  console.error(lines.join('\n'));
  if (verdict.unlisted.length)
    console.error(
      '\nA repeating animation, loop or fast timer has to say what it does while nobody is looking (CLAUDE.md, "Nothing draws while nobody is looking"). Either:\n' +
        '  1. let it rest: add it to src/web/ui/awayRests.ts and a `body.away` rule in web/style.css that holds it still, or\n' +
        `  2. allow it in ${ALLOWED}, with the reason it keeps going: it means something to someone who is not looking, it ends by itself, or something else pauses it while away.\n` +
        'Then run node tools/idle-probe.ts --away after npm run build: a window left alone should draw no frames.',
    );
  process.exit(1);
}
console.log(
  `idle check: ${sources.length} repeating sources, ${verdict.resting} rest while away, ${verdict.allowed} allowed with a reason`,
);
