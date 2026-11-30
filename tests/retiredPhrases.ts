// The prose people read calls a card's parts and types by the names in the parts table of src/shared/cardTypes.ts (#549):
// Title, Body, Label, Tags, Due, Wire, Image, Big title. A word scan can't hold that, since "name" or "tag" alone is
// right most of the time, so this finds retired phrases: "connector" for a wire, "Due date", "caption" or "tag" for a
// card's label, "the name of a note", "a note's words", "Picture card", "Title card". It reads README.md, DESIGN.md,
// CONTRIBUTING.md, docs/*.md (the shortcuts page among them, which tools/shortcuts-doc.ts writes from the keymap), the
// issue forms in .github/ISSUE_TEMPLATE, the news card's source, only the newest section of WHATSNEW.md, whose older
// lines are left as they were written, and the words in the quotes and templates of Myra's prompt, src/host/prompts.ts,
// without its code and comments. A line that is meant, such as Claude's connectors, stays in tests/retiredPhrases.json
// with the reason, the way tools/visual-expected.json lists a changed state. An entry names a file, a phrase rule and a
// piece of the line, so it keeps working when lines move, and it fails when it covers no line or more than one, so the
// list can't rot.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { newestSection } from './support/newestSection.ts';
import { stringLines } from './support/stringLines.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

type Rule = { id: string; pattern: RegExp; say: string; hits: readonly string[]; fine: readonly string[] };

const RULES: readonly Rule[] = [
  {
    id: 'note-name',
    pattern:
      /\bnames? of (?:a|the|your|each|every|any) notes?\b|\bnote[’']s names?\b|\bnotes[’'] names?\b|\bnote names?\b/gi,
    say: 'a note is called by its Title. "Name" is for what you rename, such as a colour, a screen or a collection.',
    hits: ['the name of a note', "a note's name", 'note names', 'Name of each note'],
    fine: ["a note's title", 'name your colour'],
  },
  {
    id: 'connector',
    pattern: /\bconnectors?\b/gi,
    say: "the line between two cards is a Wire. Connectors are Claude's, in Settings → Connections.",
    hits: ['curved connectors', 'Connector bar'],
    fine: ['curved wires', 'connected cards'],
  },
  {
    id: 'caption',
    pattern: /\bcaptions?\b/gi,
    say: 'the pill on a card is its Label. "Caption" is only a paragraph style in a doc.',
    hits: ["a picture's caption", 'Captions'],
    fine: ['a label on an image'],
  },
  {
    id: 'due-date',
    pattern: /\bdue[ -]dates?\b/gi,
    say: 'the part is called Due.',
    hits: ['due dates', 'Due date', 'due-date'],
    fine: ['Overdue', 'what is due'],
  },
  {
    id: 'picture-card',
    pattern: /\bpicture cards?\b/gi,
    say: 'the card is an Image.',
    hits: ['Picture card', 'picture cards'],
    fine: ['a picture of the preview', 'Image card'],
  },
  {
    id: 'title-card',
    pattern: /\btitle cards?\b/gi,
    say: 'the card is a Big title.',
    hits: ['Title card', 'title cards'],
    fine: ['Big title', 'a note with a title'],
  },
  {
    id: 'note-words',
    pattern:
      /\bnote[’']s words\b|\bnotes[’'] words\b|\bwords (?:of|in|on|inside|from) (?:a|the|your|each|every|any) notes?\b/gi,
    say: "a note's words are its Body.",
    hits: ["a note's words", 'the words in a note', 'words of the note'],
    fine: ['the words you select in a doc', "a note's body"],
  },
  {
    id: 'tag-pill',
    pattern:
      /\btag pills?\b|\bcard[’']s tags?\b|\bcard tags?\b|\btags? (?:on|above|over) (?:a|the|each|every) card\b|\b(?:buttons|chips|badges|pills|tooltips),? (?:and )?tags\b|\btags,? (?:and )?(?:buttons|chips|badges|pills|tooltips)\b/gi,
    say: 'the pill on a card is its Label. Tags are the #hashtags on a note.',
    hits: ['the tag pill', "a card's tag", 'buttons, tags and tooltips', 'tags and tooltips', 'a tag on a card'],
    fine: ['tags and due dates', 'a git tag', 'tagged #idea', 'links, tags and a Due'],
  },
];

for (const rule of RULES) {
  for (const text of rule.hits)
    assert.ok([...text.matchAll(rule.pattern)].length > 0, `rule ${rule.id} does not match its own example "${text}"`);
  for (const text of rule.fine)
    assert.strictEqual([...text.matchAll(rule.pattern)].length, 0, `rule ${rule.id} matches "${text}", which is fine`);
}

// Myra's prompt is read as its quotes and templates, one entry a line: a comment saying "the name of a note" is not hers
const SAMPLE = [
  '// a comment about the name of a note',
  "const a = 'the \\'caption\\' ✦\\nDue date';",
  'const b = `Due',
  // biome-ignore lint/suspicious/noTemplateCurlyInString: this line is source code that has a substitution
  'date ${1 + 1} and the name',
  'of a note`; // and a due date',
].join('\n');
assert.deepStrictEqual(
  stringLines(SAMPLE),
  ['', "the 'caption' ✦ Due date", 'Due', 'date  and the name', 'of a note'],
  'stringLines gives only the words in quotes and templates, each on its own line',
);

type Reviewed = { file: string; rule: string; line: string; reason: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// tests/retiredPhrases.json, parsed where it enters: { "reviewed": [{ file, rule, line, reason }] }
function readReviewed(): Reviewed[] {
  const raw: unknown = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'retiredPhrases.json'), 'utf8'));
  assert.ok(isRecord(raw) && Array.isArray(raw.reviewed), 'tests/retiredPhrases.json holds { "reviewed": [ … ] }');
  const items: unknown[] = raw.reviewed;
  return items.map((item, i) => {
    const where = `tests/retiredPhrases.json entry ${i + 1}`;
    assert.ok(isRecord(item), `${where} is not an object`);
    const { file, rule, line, reason } = item;
    assert.ok(
      typeof file === 'string' && typeof rule === 'string' && typeof line === 'string' && typeof reason === 'string',
      `${where} needs a file, a rule, a line and a reason, all text`,
    );
    assert.ok(
      RULES.some(r => r.id === rule),
      `${where} names a rule that doesn't exist: ${rule}`,
    );
    assert.ok(line.trim() !== '', `${where} has an empty line, which would cover every line of ${file}`);
    assert.ok(reason.trim().length >= 12, `${where} needs a reason a reviewer can weigh`);
    return { file, rule, line, reason };
  });
}

const inFolder = (dir: string, keep: (name: string) => boolean) =>
  fs
    .readdirSync(path.join(ROOT, dir))
    .filter(keep)
    .sort()
    .map(name => `${dir}/${name}`);

const FILES = [
  'README.md',
  'DESIGN.md',
  'CONTRIBUTING.md',
  'WHATSNEW.md',
  ...inFolder('docs', name => name.endsWith('.md')),
  ...inFolder('.github/ISSUE_TEMPLATE', () => true),
  'src/web/app/newsItems.ts',
  'src/host/prompts.ts',
];
// what a file is read as, line by line, when that is not all of it
const READ_AS: Record<string, (body: string) => string[]> = {
  'WHATSNEW.md': newestSection,
  'src/host/prompts.ts': stringLines,
};
assert.ok(FILES.length >= 10, `found only ${FILES.length} files to read; a folder has moved`);

const reviewed = readReviewed();
const covers: number[][] = reviewed.map(() => []);
const wrong: string[] = [];
let read = 0;
for (const file of FILES) {
  assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} is on the list to read but is gone`);
  const body = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const lines = (READ_AS[file] ?? (text => text.split('\n')))(body);
  lines.forEach((text, i) => {
    read += text.trim() === '' ? 0 : 1;
    for (const rule of RULES) {
      const found = [...text.matchAll(rule.pattern)].map(m => m[0].toLowerCase());
      if (!found.length) continue;
      const meant = reviewed.findIndex(e => e.file === file && e.rule === rule.id && text.includes(e.line));
      if (meant >= 0) covers[meant]?.push(i + 1);
      else wrong.push(`${file}:${i + 1}: "${[...new Set(found)].join('", "')}" (${rule.id}): ${rule.say}`);
    }
  });
}
assert.ok(read > 500, `read only ${read} lines; the files to read have changed`);

reviewed.forEach((e, i) => {
  const lines = covers[i] ?? [];
  const entry = `tests/retiredPhrases.json: the entry for ${e.file} (${e.rule}, "${e.line}")`;
  if (!FILES.includes(e.file)) wrong.push(`${entry} names a file this test doesn't read`);
  else if (lines.length === 0) wrong.push(`${entry} covers no line, or only lines an entry above it covers: remove it`);
  else if (lines.length > 1)
    wrong.push(`${entry} covers ${lines.length} lines (${lines.join(', ')}): make "line" specific to one`);
});

assert.deepStrictEqual(wrong, [], `Retired phrases, or a reviewed line that no longer holds:\n${wrong.join('\n')}`);
console.log(
  `RETIRED PHRASES OK: ${FILES.length} files, ${read} lines, ${reviewed.length} reviewed lines that are meant`,
);
