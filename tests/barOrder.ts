// Every selection bar follows the table in src/web/selbar/order.ts. It reads what tests/barGroups.ts recorded for each
// bar (tests/fixtures/barGroups.json, or the file named on the command line) and fails, naming the bar and the group,
// when a group has no row in the table, sits in another set than its row says, comes before a group of an earlier set,
// is out of order inside its set, carries a rank that is not its row's, or when a control is on the bar outside every
// group (the name, and the crop bar's three buttons, are the two that stand apart). It also holds the table itself: no
// key twice, and its rows in the order of SETS. A plain Node test: no window.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { ORDER, SETS } from '../src/web/selbar/order.ts';
import { checks } from './support/checks.ts';

const FILE = process.argv[2] ?? path.join(import.meta.dirname, 'fixtures/barGroups.json');

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isLines = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');

const parsed: unknown = JSON.parse(fs.readFileSync(FILE, 'utf8'));
assert.ok(isRecord(parsed), `${FILE} holds an object of bars`);
const bars = Object.entries(parsed).map(([name, lines]) => {
  assert.ok(isLines(lines), `${name} is a list of lines`);
  return { name, lines };
});
assert.ok(bars.length > 0, `${FILE} records some bars`);

// what a recorded line is: a group (`set/key rank:`), the name (`name: label '…'`), a control in a set but in no group
// (`set: …`), a control on the bar itself (`bar: …`), or a note such as how many groups tucked into ···
type Line =
  | { kind: 'group'; set: string; key: string; rank: string; text: string }
  | { kind: 'name' }
  | { kind: 'loose'; set: string; text: string }
  | { kind: 'bar'; text: string }
  | { kind: 'note' };

function parse(line: string): Line {
  const group = /^(\w+)\/(\w+) (\d+|-)(?: typing)?: (.*)$/.exec(line);
  if (group)
    return { kind: 'group', set: group[1] ?? '', key: group[2] ?? '', rank: group[3] ?? '', text: group[4] ?? '' };
  if (/^name: label '.*'$/.test(line)) return { kind: 'name' };
  const onBar = /^bar: (.*)$/.exec(line);
  if (onBar) return { kind: 'bar', text: onBar[1] ?? '' };
  const loose = /^(\w+): (.*)$/.exec(line);
  if (loose) return { kind: 'loose', set: loose[1] ?? '', text: loose[2] ?? '' };
  return { kind: 'note' };
}

const rowOf = (key: string) => ORDER.findIndex(r => r.key === key);
const setNames: readonly string[] = SETS;
const setOf = (set: string) => setNames.indexOf(set);
const CROP_BUTTON = /^button crop=(cancel|reset|done) /;

function problemsOf(lines: string[]): string[] {
  const out: string[] = [],
    parsedLines = lines.map(parse),
    cropping = lines.includes("name: label 'Crop'"),
    seen = new Set<string>();
  // the last group met: its set, its row in the table and its key
  let prev: { set: number; row: number; key: string } | null = null;
  for (const l of parsedLines) {
    switch (l.kind) {
      case 'note':
        break;
      case 'name':
        if (prev) out.push(`the name comes after "${prev.key}", and it is the first thing on a bar`);
        break;
      case 'bar':
        if (!(cropping && CROP_BUTTON.test(l.text)))
          out.push(`a control is on the bar outside every group: ${l.text.slice(0, 70)}`);
        break;
      case 'loose':
        out.push(`a control in set "${l.set}" is in no group: ${l.text.slice(0, 70)}`);
        break;
      case 'group': {
        const row = rowOf(l.key),
          at = setOf(l.set),
          first = l.text.slice(0, 50);
        if (seen.has(l.key)) out.push(`"${l.key}" is on the bar twice`);
        seen.add(l.key);
        if (row < 0) {
          out.push(`"${l.key}" (${first}) has no row in order.ts`);
          break;
        }
        const want = ORDER[row];
        if (want && want.set !== l.set)
          out.push(`"${l.key}" (${first}) is in set "${l.set}", its row says "${want.set}"`);
        const rank = want?.rank === null ? '-' : String(want?.rank);
        if (rank !== l.rank) out.push(`"${l.key}" (${first}) carries rank ${l.rank}, the table's is ${rank}`);
        if (prev && at < prev.set) out.push(`"${l.key}" (${first}) comes after "${prev.key}", a group of a later set`);
        else if (prev && at === prev.set && row < prev.row)
          out.push(
            `"${l.key}" (${first}) is out of order inside set "${l.set}": the table puts it before "${prev.key}"`,
          );
        prev = { set: at, row, key: l.key };
        break;
      }
      default: {
        const unknown: never = l;
        return unknown;
      }
    }
  }
  return out;
}

const c = checks();

await c.check('the table has no key twice', () => {
  const twice = ORDER.map(r => r.key).filter((k, i, all) => all.indexOf(k) !== i);
  assert.deepStrictEqual(twice, [], `keys in order.ts more than once: ${twice.join(', ')}`);
});

await c.check("the table's sets follow SETS", () => {
  const wrong = ORDER.flatMap((r, i) => {
    const prev = ORDER[i - 1];
    return prev && setOf(r.set) < setOf(prev.set)
      ? [`"${r.key}" (${r.set}) comes after "${prev.key}" (${prev.set})`]
      : [];
  });
  assert.deepStrictEqual(wrong, [], wrong.join('; '));
});

for (const bar of bars)
  await c.check(`the ${bar.name} bar follows the table`, () => {
    const problems = problemsOf(bar.lines);
    assert.deepStrictEqual(problems, [], `${bar.name}: ${problems.join('; ')}`);
  });

c.done();
console.log('BAR ORDER OK');
