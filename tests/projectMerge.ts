// The merge of two computers' project files (#518): folders by id and field, each folder's boards in order, and the
// boards that left, deleted or into Not synced. Plain Node.
import assert from 'node:assert';
import type { ProjectFile } from '../src/shared/boardCopy.ts';
import { mergeProject } from '../src/shared/boardMerge.ts';
import { checks } from './support/checks.ts';

const c = checks();

const project = (more: Partial<ProjectFile> = {}): ProjectFile => ({
  v: 1,
  folders: [
    { id: 'f1', name: 'Ideas', parent: null },
    { id: 'f2', name: 'Later', parent: 'f1' },
  ],
  order: { f1: ['b1', 'b2', 'b3'] },
  gone: {},
  ...more,
});

await c.check('a project file takes a rename there, a new folder here, and boards added on both sides', () => {
  const ours = project({
      folders: [...project().folders, { id: 'f3', name: 'Mine', parent: null }],
      order: { f1: ['b1', 'b2', 'b3', 'b4'] },
    }),
    theirs = project({
      folders: [{ id: 'f1', name: 'Big ideas', parent: null }, project().folders[1] ?? {}],
      order: { f1: ['b1', 'b5', 'b2', 'b3'] },
    });
  const m = mergeProject(project(), ours, theirs);
  assert.deepStrictEqual(m.clashes, []);
  assert.deepStrictEqual(
    m.file.folders.map(f => f.name),
    ['Big ideas', 'Later', 'Mine'],
  );
  assert.deepStrictEqual(m.file.order.f1, ['b1', 'b5', 'b2', 'b3', 'b4']);
});

await c.check(
  'a project file: a folder renamed both ways keeps this computer’s name, and one taken out there goes',
  () => {
    const ours = project({ folders: [{ id: 'f1', name: 'Mine', parent: null }, project().folders[1] ?? {}] }),
      theirs = project({
        folders: [{ id: 'f1', name: 'Theirs', parent: null }],
        gone: { b2: 'deleted' },
        order: { f1: ['b1', 'b3'] },
      });
    const m = mergeProject(project(), ours, theirs);
    assert.deepStrictEqual(m.clashes, ['f1']);
    assert.deepStrictEqual(
      [m.file.folders.map(f => f.name), m.file.order.f1, m.file.gone],
      [['Mine'], ['b1', 'b3'], { b2: 'deleted' }],
    );
  },
);

await c.check('a board moved into Not synced there leaves the order and says why, and one gone here stays gone', () => {
  const ours = project({ gone: { b1: 'deleted' }, order: { f1: ['b2', 'b3'] } }),
    theirs = project({ gone: { b3: 'notSynced' }, order: { f1: ['b1', 'b2'] } });
  const m = mergeProject(project(), ours, theirs);
  assert.deepStrictEqual([m.file.order.f1, m.file.gone], [['b2'], { b1: 'deleted', b3: 'notSynced' }]);
});

c.done();
