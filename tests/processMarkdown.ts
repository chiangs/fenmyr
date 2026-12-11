// The reader behind a process prototype's Spec view takes exactly what specOf writes. A name with a pipe, a backslash or
// a tag in it comes out as the same text in the same cell, never as another cell or as markup, and every table row has
// as many cells as its head. No app runs.
import assert from 'node:assert';
import fs from 'node:fs';
import { parseFlow } from '../src/kit/process/engine/parse.ts';
import { runCase } from '../src/kit/process/engine/run.ts';
import { specOf } from '../src/kit/process/engine/spec.ts';
import { type Block, readMarkdown } from '../src/kit/process/views/readMarkdown.ts';

const raw: unknown = JSON.parse(fs.readFileSync('tests/fixtures/flow/expense.flow.json', 'utf8'));
const specFor = (x: unknown): Block[] => {
  const parsed = parseFlow(x);
  assert.ok(parsed.kind === 'ok', 'the flow reads');
  const { flow } = parsed;
  return readMarkdown(
    specOf(
      flow,
      flow.cases.map(k => runCase(flow, k)),
    ),
  );
};
const tables = (blocks: Block[]) => blocks.flatMap(b => (b.kind === 'table' ? [b] : []));

const blocks = specFor(raw);
assert.deepStrictEqual(blocks[0], { kind: 'heading', level: 1, text: 'Expense approval' });
assert.deepStrictEqual(
  blocks.flatMap(b => (b.kind === 'heading' && b.level === 2 ? [b.text] : [])),
  ['People', 'Steps', 'Paths', 'Messages', 'Rules', 'Cases'],
  'a heading for each part of the spec',
);
const [people] = tables(blocks);
assert.deepStrictEqual(people?.head, ['Name', 'Role', 'Organisation', 'Authority']);
assert.deepStrictEqual(people?.rows[2], ['Jo', 'Finance', 'Company', 'Approve over £1,000'], 'a row is its cells');
for (const t of tables(blocks))
  for (const row of t.rows) assert.strictEqual(row.length, t.head.length, `${t.head.join(', ')}: ${row.join(' | ')}`);
const rules = blocks.find(b => b.kind === 'list' && b.items.some(i => i.text.startsWith('Over £1,000')));
assert.ok(rules?.kind === 'list', 'the rules are a list');
assert.deepStrictEqual(
  rules.items.find(i => i.text.startsWith('Over £1,000'))?.more,
  ['Broken by: Taxi and hotel'],
  'an indented line belongs to the item above it',
);

// names that would end a cell, escape the next character or open a tag
const tricky = 'Ann | <img src=x onerror=alert(1)> \\ end';
const flow = structuredClone(raw);
assert.ok(typeof flow === 'object' && flow !== null && 'people' in flow && Array.isArray(flow.people));
Object.assign(flow, { name: `Plan | <i>${tricky}</i>` });
Object.assign(flow.people[0], { name: tricky });
const odd = specFor(flow);
assert.deepStrictEqual(
  odd[0],
  { kind: 'heading', level: 1, text: `Plan | <i>${tricky}</i>` },
  'a heading keeps its text',
);
const [oddPeople] = tables(odd);
assert.strictEqual(oddPeople?.rows[0]?.[0], tricky, 'a name with a pipe, a tag and a backslash stays one cell');
for (const t of tables(odd))
  for (const row of t.rows) assert.strictEqual(row.length, t.head.length, `${t.head.join(', ')}: ${row.join(' | ')}`);
console.log('PROCESS MARKDOWN OK');
