// The tours, setup and /learn describe the app, and are read again when what they describe changes (CLAUDE.md). The names
// they rest on are kept in tools/words-read.json as they were when somebody last read the words against the app.
//
//   node tools/words-check.ts --check   fails when a name was added or is gone since, with the words to read (check:fast)
//   node tools/words-check.ts --read    keeps the names as they are now, once those words are read and right
//   --file <path>                       works on another copy of words-read.json, as tests/wordsCheck.ts does
//
// It can't tell whether the words were read, and it sees names alone: a sentence about how Myra behaves can go wrong with
// every name in place, and only a real build shows it.
import fs from 'node:fs';
import path from 'node:path';
import { textOf } from '../src/web/app/tourPlan.ts';
import { TOUR } from '../src/web/app/tourSteps.ts';
import { PROCESS_CHAPTERS } from '../src/web/proto/learnProcess.ts';
import { SCREENS_CHAPTERS } from '../src/web/proto/learnScreens.ts';
import { TOOLBAR } from '../src/web/ui/toolbarTable.ts';
import { type Change, changesSince, LISTS, type Names, readLists, type Sources, setupWords } from './wordsLists.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const at = args.indexOf('--file');
const FILE = at >= 0 ? path.resolve(args[at + 1] ?? '') : path.join(ROOT, 'tools', 'words-read.json');
const textIn = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function lastRead(): Names {
  const parsed: unknown = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null) throw new Error(`${FILE} is not a JSON object`);
  return Object.fromEntries(
    Object.entries(parsed).map(([list, names]: [string, unknown]) => {
      if (!Array.isArray(names)) throw new Error(`${FILE}: ${list} is not a list`);
      return [list, names.map(String)];
    }),
  );
}

// /learn's first chapters are the prototype boards' own tours, so these are the steps of all of them
const steps = [...TOUR, ...[...SCREENS_CHAPTERS, ...PROCESS_CHAPTERS].flatMap(c => c.steps)];
function stepWords(id: string): string {
  const step = steps.find(s => s.id === id);
  if (!step) throw new Error(`tools/wordsLists.ts names a step "${id}" that no tour or chapter has`);
  return `${id}: ${textOf(step, { lacks: null, proto: true, controls: true })}`;
}

const sources: Sources = {
  tools: TOOLBAR.tools,
  page: textIn('web/index.html'),
  views: textIn('src/kit/process/App.tsx'),
  preview: textIn('src/web/proto/preview.ts'),
};
const now = readLists(sources);
// worked out on every run, so a step that was renamed fails now and not when its list next changes
const wordsOn = new Map(
  LISTS.map(l => [
    l.name,
    [...l.steps.map(stepWords), ...l.setup.map(n => `setup ${n}: ${setupWords(sources.page, n)}`)],
  ]),
);

const quoted = (names: string[]) => names.map(n => `"${n}"`).join(', ');
function report({ list, added, gone }: Change) {
  if (added.length) console.error(`${list}: new ${quoted(added)}`);
  if (gone.length) console.error(`${list}: gone ${quoted(gone)}`);
  for (const words of wordsOn.get(list) ?? []) console.error(`    ${words}`);
}

const changes = changesSince(fs.existsSync(FILE) ? lastRead() : {}, now);
if (args.includes('--read')) {
  // one list to a line where it fits, as Biome writes it
  const lines = Object.entries(now).map(([list, names]) => {
    const line = `  ${JSON.stringify(list)}: [${names.map(n => JSON.stringify(n)).join(', ')}]`;
    const tall = `  ${JSON.stringify(list)}: [\n${names.map(n => `    ${JSON.stringify(n)}`).join(',\n')}\n  ]`;
    return line.length < 120 ? line : tall;
  });
  fs.writeFileSync(FILE, `{\n${lines.join(',\n')}\n}\n`);
  for (const c of changes)
    console.log(`${c.list}: ${[...c.added.map(n => `+ ${n}`), ...c.gone.map(n => `- ${n}`)].join(', ')}`);
  console.log(`Kept as read: ${Object.keys(now).join(', ')}`);
} else if (changes.length) {
  console.error('The app changed since the words of the tours, setup and /learn were last read against it.\n');
  changes.forEach(report);
  console.error('\nRead those words, correct what is no longer true, then run node tools/words-check.ts --read');
  process.exit(1);
} else console.log(`The words were read against today's ${Object.keys(now).join(', ').toLowerCase()}`);
