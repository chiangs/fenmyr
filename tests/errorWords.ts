// The page never branches on an error's words. They are for a person to read and change with the wording, so a test of
// them (a regex, includes, startsWith or ===) breaks silently when a message is reworded. An error that crossed the
// bridge carries a code (src/shared/hostError.ts), and the page asks `codeOf(e)` (src/web/core/base.ts). No app runs
// here: the rule is a scan of src/web, and the scan proves itself on lines like the ones it replaced.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const web = path.join(import.meta.dirname, '..', 'src', 'web');

// where an error's words come from, in a file: `messageOf(e)` or `x.message`
const WORDS = String.raw`(?:messageOf\([^()]*\)|\b\w+\.message\b)`;
const TESTS = String.raw`(?:\.(?:includes|startsWith|endsWith|match|search|indexOf)\(|\s*[!=]==)`;
const DIRECT = [new RegExp(`${WORDS}${TESTS}`), new RegExp(String.raw`\.test\(\s*${WORDS}\s*\)`)];
// a name that holds those words: `const why = messageOf(e)`
const HOLDS = new RegExp(String.raw`\b(?:const|let)\s+(\w+)\s*=[^;\n]*${WORDS}`, 'g');

// words that come with no code, such as the browser's own, may be tested when the line above says why
const ON_PURPOSE = /\/\/ tests the words on purpose: \S/;

/** The lines of one file that test an error's words. */
function wordTests(source: string): number[] {
  const lines = source.split('\n');
  const holders = [...source.matchAll(HOLDS)].map(m => m[1] ?? '');
  const byName = holders.flatMap(n => [
    new RegExp(String.raw`\b${n}${TESTS}`),
    new RegExp(String.raw`\.test\(\s*${n}\s*\)`),
  ]);
  const rules = [...DIRECT, ...byName];
  return lines.flatMap((line, i) =>
    /^\s*(\/\/|\*|\/\*)/.test(line) || ON_PURPOSE.test(lines[i - 1] ?? '') || !rules.some(r => r.test(line))
      ? []
      : [i + 1],
  );
}

// the scan finds what it is for, in the lines it replaced and in the other ways to write them
const MUST_FIND = [
  "const why = messageOf(e);\nsay(/missing/.test(why) ? 'gone' : why);",
  'const miss = /missing/.test(messageOf(e));',
  "const why = err instanceof Error ? err.message : String(err);\nif (why.startsWith('Not sent.')) return;",
  "const m = err instanceof Error ? err.message : '';\nif (SIGNIN.test(m)) return;",
  "if (e.message === 'missing') return;",
  "if (messageOf(e).includes('Claude Code')) return;",
  '// tests the words on purpose:\nif (NOTE.test(e.message)) return;',
];
for (const source of MUST_FIND) assert.notDeepStrictEqual(wordTests(source), [], `the scan missed: ${source}`);
// and leaves alone what shows the words, or branches on a code or a result
const MUST_PASS = [
  'const why = messageOf(e);\nsay("Hmm: " + why);',
  "say(codeOf(e) === 'missing' ? 'gone' : messageOf(e));",
  "if (r.kind === 'busy') return;",
  "const why = (e instanceof Error ? e.message : String(e)).replace(/\\.$/, '');\nsay(why);",
  "// a message.includes('x') in a comment",
  "// tests the words on purpose: the browser's event has no code\nif (NOTE.test(e.message)) return;",
];
for (const source of MUST_PASS) assert.deepStrictEqual(wordTests(source), [], `the scan flagged: ${source}`);

const found = fs
  .readdirSync(web, { recursive: true, encoding: 'utf8' })
  .filter(f => f.endsWith('.ts'))
  .flatMap(f => wordTests(fs.readFileSync(path.join(web, f), 'utf8')).map(n => `src/web/${f}:${n}`));
assert.deepStrictEqual(
  found,
  [],
  `the page tests an error's words at ${found.join(', ')}; give the error a code in src/shared/hostError.ts and read it with codeOf`,
);
console.log('ERROR WORDS OK');
