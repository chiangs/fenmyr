// Moves a test that hand-rolls the `failed` list and `check(name, run)` onto tests/support/checks.ts. For each file in
// tests/ that ends with the assertion 'every check passes' it swaps the harness for `checks({...})`, keeps what ran
// between checks as `before` and `after`, and turns the closing lines into `c.done()`. A file whose harness differs
// in any way it does not know is listed with why and left as it is. Then it formats what it wrote.
//   node tools/move-checks.ts [--dry] [tests/a.ts ...]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const TESTS = path.join(ROOT, 'tests');
const ASSERT = /^(\s*)assert\.deepStrictEqual\(failed, \[\], 'every check passes'\);$/;
const PRINT = /^\s*for \(const f of failed\) console\.log\(`FAILED \$\{f\}`\);$/;
const HEADER =
  /^(?:const (\w+) = async \((\w+): string, (\w+): \(\) => Promise<void>\) => \{|async function (\w+)\((\w+): string, (\w+): \(\) => Promise<void>\) \{)$/;
const IMPORT_END = /;$/;
// words in a string or a comment are not uses; tsc catches what this misses
const LITERAL_OR_COMMENT = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|\/\/.*$/gm;

type Moved = { text: string };
type Left = { why: string };

function moveFile(text: string): Moved | Left {
  const lines = text.split('\n');
  const decl = lines.indexOf('const failed: string[] = [];');
  if (decl < 0) return { why: 'no `const failed: string[] = [];` at the top level' };
  let head = decl + 1;
  while (lines[head]?.startsWith('//')) head++;
  const m = HEADER.exec(lines[head] ?? '');
  if (!m) return { why: 'what follows `failed` is not a `check(name, run)` definition: it is a harness of its own' };
  const [fn = '', name = '', run = ''] = m[1] ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]];
  const end = lines.findIndex((l, i) => i > head && (l === '};' || l === '}'));
  if (end < 0) return { why: 'the end of the check definition is not at the left edge' };
  const body = lines.slice(head + 1, end);
  const catchAt = body.indexOf('  } catch (e) {');
  const runAt = body.indexOf(`    await ${run}();`);
  if (body[0] !== '  try {' || catchAt < 0 || runAt < 1 || runAt > catchAt)
    return { why: 'its try and catch are not the usual' };
  const closeAt = body.indexOf('  }', catchAt);
  const ok = `    console.log(\`ok    \${${name}}\`);`;
  const progress = body[runAt + 1] === ok;
  const trailing = body.slice(runAt + (progress ? 2 : 1), catchAt);
  const caught = body.slice(catchAt + 1, closeAt).join('\n');
  const usual = progress
    ? `    failed.push(${name});\n    console.log(\`FAIL  \${${name}}: \${e instanceof Error ? e.message : e}\`);`
    : `    failed.push(\`\${${name}}: \${e instanceof Error ? e.message : String(e)}\`);`;
  if (trailing.length || closeAt < 0 || caught !== usual)
    return { why: 'what it logs or records for a failed check differs' };
  const before = body.slice(1, runAt);
  const after = body.slice(closeAt + 1);
  if ([...before, ...after].some(l => new RegExp(`\\b(?:${name}|${run})\\b`).test(l)))
    return { why: `what runs around a check uses its ${name} or ${run}` };
  if (lines.some(l => /^(?:const|let|var|function)\s+c\b/.test(l)))
    return { why: 'the name `c` is taken at the top level' };

  const hook = (key: string, from: string[]) =>
    from.length ? [`  ${key}: async () => {`, ...from.map(l => (l ? `  ${l}` : l)), '  },'] : [];
  const options = [
    ...hook(
      'before',
      before.map(l => l.slice(2)),
    ),
    ...hook('after', after),
    ...(progress ? ['  progress: true,'] : []),
  ];
  const made = [
    ...lines.slice(decl + 1, head),
    ...(!options.length
      ? ['const c = checks();']
      : !before.length && !after.length
        ? ['const c = checks({ progress: true });']
        : ['const c = checks({', ...options, '});']),
    fn === 'check' ? 'const { check } = c;' : `const { check: ${fn} } = c;`,
  ];
  const rest = [...lines.slice(0, decl), ...made, ...lines.slice(end + 1)];
  const out: string[] = [];
  let tails = 0;
  for (const line of rest) {
    const assertion = ASSERT.exec(line);
    if (assertion) {
      tails++;
      if (out.length && PRINT.test(out[out.length - 1] ?? '')) out.pop();
      out.push(`${assertion[1]}c.done();`);
    } else out.push(line);
  }
  if (tails !== 1) return { why: `it closes with ${tails} of the usual assertions, not one` };
  const code = out.join('\n').replace(LITERAL_OR_COMMENT, '');
  if (/\bfailed\b/.test(code)) return { why: 'the list `failed` is used somewhere else too' };

  let last = -1;
  for (let i = 0, open = false; i < out.length; i++) {
    const l = out[i] ?? '';
    if (l.startsWith('import ')) open = true;
    if (open && IMPORT_END.test(l)) {
      last = i;
      open = false;
    }
  }
  if (last < 0) return { why: 'it has no imports to put the harness beside' };
  out.splice(last + 1, 0, "import { checks } from './support/checks.ts';");
  return { text: out.join('\n') };
}

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const named = args.filter(a => !a.startsWith('--')).map(a => path.resolve(a));
const files = named.length
  ? named
  : fs
      .readdirSync(TESTS)
      .filter(f => f.endsWith('.ts'))
      .map(f => path.join(TESTS, f));
const moved: string[] = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes("'every check passes'")) continue;
  const rel = path.relative(ROOT, file);
  const r = moveFile(text);
  if ('why' in r) console.log(`left  ${rel}: ${r.why}`);
  else {
    if (!dry) fs.writeFileSync(file, r.text);
    moved.push(rel);
    console.log(`moved ${rel}`);
  }
}
if (!dry && moved.length) {
  const biome = path.join(ROOT, 'node_modules', '.bin', 'biome');
  spawnSync(biome, ['check', '--write', ...moved], { cwd: ROOT, stdio: 'inherit' });
}
console.log(`${moved.length} moved${dry ? ' (dry run, nothing written)' : ''}.`);
