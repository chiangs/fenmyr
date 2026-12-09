// The visual check's parts (--shard i/n in tools/visual-diff.ts) take whole groups, and together they shoot every state
// exactly once, so a part never leaves a state out and never shoots or judges another part's. Plain Node.
import assert from 'node:assert';
import { GROUPS, partOf, shotFile } from '../tools/visual-groups.ts';
import { removeProtoFolders } from '../tools/visual-proto.ts';
import { checks } from './support/checks.ts';

const groups = Object.keys(GROUPS).sort();
const shots = (names: string[]) => names.flatMap(n => (GROUPS[n]?.states ?? []).map(([s]) => shotFile(n, s)));
const every = shots(groups).sort();
const c = checks();

await c.check('no two states write the same screenshot', () => {
  assert.strictEqual(new Set(every).size, every.length);
});
for (const count of [1, 2, 3, 4, 5])
  await c.check(`${count} parts take every group and every state once`, () => {
    const parts = Array.from({ length: count }, (_, i) => partOf(`${i + 1}/${count}`).tests);
    assert.deepStrictEqual(parts.flat().sort(), groups);
    assert.deepStrictEqual(shots(parts.flat()).sort(), every);
  });
await c.check('a part that does not exist is refused', () => {
  for (const bad of ['0/3', '4/3', '3', 'a/b']) assert.throws(() => partOf(bad), /--shard takes i\/n/);
});
removeProtoFolders();
c.done();
