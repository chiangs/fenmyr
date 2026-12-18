// Bringing a process prototype's copy of the kit up to the app's, with no window: which version a prototype has, which
// files an update writes and removes, where its kit stands, and the update itself on a real git repo. Its flow, controls
// and board, and the starter's own files, are never touched, and a kit file with changes git hasn't committed holds the
// update back.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { KIT_FILE, kitPlan, kitState, kitVersion, readKit } from '../src/host/kitPlan.ts';
import { kitStateOf, updateKit } from '../src/host/kitUpdate.ts';
import { create } from '../src/host/prototypes.ts';
import { HostError } from '../src/shared/hostError.ts';
import { checks } from './support/checks.ts';

const c = checks();
const kit = readKit(path.resolve('src/kit/process'));
const KEPT = ['src/flow.json', 'src/tweaks.json', 'src/board.json'];
const STARTER = ['index.html', 'package.json', 'vite.config.ts', 'src/main.tsx', 'src/styles.css'];

await c.check('the kit is read as the files a prototype holds, under src/', () => {
  assert.ok('src/engine/flow.ts' in kit && 'src/views/Simulate.tsx' in kit && 'src/App.tsx' in kit);
  assert.ok(KIT_FILE in kit, 'the kit has a kit.json');
  assert.ok(
    Object.keys(kit).every(p => p.startsWith('src/')),
    'every kit file lands in src/',
  );
});

await c.check('a kit’s version is v in its kit.json, and 1 where there is none or it does not read', () => {
  assert.strictEqual(kitVersion(undefined), 1, 'no kit.json');
  assert.strictEqual(kitVersion('{}'), 1, 'no v');
  assert.strictEqual(kitVersion('not json'), 1);
  assert.strictEqual(kitVersion('{"v":0}'), 1);
  assert.strictEqual(kitVersion('{"v":"3"}'), 1);
  assert.strictEqual(kitVersion('{"v":2.5}'), 1);
  assert.strictEqual(kitVersion('[3]'), 1);
  assert.strictEqual(kitVersion('{ "v": 1 }'), 1);
  assert.strictEqual(kitVersion('{"v":3}'), 3);
  assert.strictEqual(kitVersion('{"v":4,"sum":"abc123"}'), 4, 'a sum beside it changes nothing');
  assert.ok(kitVersion(kit[KIT_FILE]) >= 1);
});

await c.check('an update writes every kit file but the flow, controls and board, kit.json last', () => {
  const { write } = kitPlan(kit, []);
  for (const p of KEPT) assert.ok(!write.includes(p), `${p} is not written`);
  for (const p of STARTER) assert.ok(!write.includes(p), `${p}, the starter's, is not written`);
  const all = Object.keys(kit).filter(p => !KEPT.includes(p));
  assert.deepStrictEqual([...write].sort(), all.sort(), 'every other kit file is written');
  assert.strictEqual(write.at(-1), KIT_FILE, 'kit.json is written last');
});

await c.check('an update removes only what the kit no longer has in src/engine/ and src/views/', () => {
  const present = [
    'src/engine/flow.ts',
    'src/engine/old.ts',
    'src/engine/deep/older.ts',
    'src/views/Old.tsx',
    'src/views/Simulate.tsx',
    ...KEPT,
    ...STARTER,
    'src/Mine.tsx',
    'src/enginex.ts',
  ];
  assert.deepStrictEqual(kitPlan(kit, present).remove, [
    'src/engine/old.ts',
    'src/engine/deep/older.ts',
    'src/views/Old.tsx',
  ]);
});

await c.check(
  'a kit never committed is its own state, whatever else is dirty, since an update could not be undone',
  () => {
    const dirty = ['src/engine/flow.ts', KIT_FILE];
    assert.deepStrictEqual(kitState(1, 2, kit, dirty, true), { kind: 'uncommitted', have: 1, ready: 2 });
    assert.deepStrictEqual(kitState(2, 2, kit, dirty, true), { kind: 'current' });
    assert.deepStrictEqual(kitState(3, 2, kit, dirty, true), { kind: 'newer' });
  },
);

await c.check('the state: current, newer, older, and changed only for a file the update would touch', () => {
  assert.deepStrictEqual(kitState(2, 2, kit, ['src/engine/flow.ts']), { kind: 'current' });
  assert.deepStrictEqual(kitState(3, 2, kit, ['src/engine/flow.ts']), { kind: 'newer' });
  assert.deepStrictEqual(kitState(1, 2, kit, [...KEPT, ...STARTER, 'src/Mine.tsx']), {
    kind: 'older',
    have: 1,
    ready: 2,
  });
  assert.deepStrictEqual(
    kitState(1, 2, kit, ['src/views/Walk.tsx', 'src/flow.json', 'src/engine/stray.ts', KIT_FILE]),
    {
      kind: 'changed',
      have: 1,
      ready: 2,
      files: ['src/engine/stray.ts', KIT_FILE, 'src/views/Walk.tsx'].sort(),
    },
  );
});

// a process prototype made as the app makes one, committed, then set back to an older kit: kit.json at v 1 with no sum,
// an engine file changed and one the kit doesn't have, all committed
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-kit-plan-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
const git = (...a: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=Ann', '-c', 'user.email=ann@example.com', ...a])
    .toString()
    .trim();
git('init', '-q', '-b', 'main');
const ready = kitVersion(kit[KIT_FILE]);
const newer: Record<string, string> = { ...kit, [KIT_FILE]: JSON.stringify({ v: ready + 1 }) };
const { dir } = await create(repo, 'Expenses', 'react', kit);
const at = (p: string) => path.join(repo, dir, p);
const read = (p: string) => fs.readFileSync(at(p), 'utf8');
fs.writeFileSync(at('src/flow.json'), fs.readFileSync('tests/fixtures/flow/expense.flow.json'));
fs.writeFileSync(at('src/tweaks.json'), '{"limit":{"kind":"number","label":"Limit","value":7}}\n');
fs.writeFileSync(at('src/board.json'), '{"cards":[]}\n');
const mine = { flow: read('src/flow.json'), tweaks: read('src/tweaks.json'), board: read('src/board.json') };
const starter = Object.fromEntries(STARTER.filter(p => fs.existsSync(at(p))).map(p => [p, read(p)]));
git('add', '-A');
git('commit', '-qm', 'Expenses');

try {
  await c.check('a prototype at the app’s kit is current, and not a process is none', async () => {
    assert.deepStrictEqual(await kitStateOf(repo, dir, kit), { kind: 'current' });
    // an app kit.json that does not read is version 1, which the prototype is newer than once the kit has moved past it
    assert.deepStrictEqual(await kitStateOf(repo, dir, { ...kit, [KIT_FILE]: '{"v":0}' }), {
      kind: ready === 1 ? 'current' : 'newer',
    });
    const screens = await create(repo, 'Screens', 'react');
    assert.deepStrictEqual(await kitStateOf(repo, screens.dir, kit), { kind: 'none' });
    fs.rmSync(path.join(repo, screens.dir), { recursive: true });
  });

  await c.check('the update is refused while the prototype’s kit is current', async () => {
    await assert.rejects(updateKit(repo, dir, kit), (e: unknown) => e instanceof HostError && e.code === 'refused');
  });

  await c.check('a prototype with no kit.json is version 1, older than a newer kit', async () => {
    fs.rmSync(at(KIT_FILE));
    git('add', '-A');
    git('commit', '-qm', 'No kit.json, as before there was one');
    assert.deepStrictEqual(await kitStateOf(repo, dir, newer), { kind: 'older', have: 1, ready: ready + 1 });
  });

  await c.check('an uncommitted change to a kit file holds the update back, and names it', async () => {
    fs.appendFileSync(at('src/engine/flow.ts'), '\n// mine\n');
    fs.writeFileSync(at('src/views/Mine.tsx'), 'export {};\n');
    fs.writeFileSync(at('src/flow.json'), mine.flow.replace('"', ' "'));
    const state = await kitStateOf(repo, dir, newer);
    assert.deepStrictEqual(state, {
      kind: 'changed',
      have: 1,
      ready: ready + 1,
      files: ['src/engine/flow.ts', 'src/views/Mine.tsx'],
    });
    const before = read('src/engine/flow.ts');
    await assert.rejects(updateKit(repo, dir, newer), (e: unknown) => e instanceof HostError && e.code === 'refused');
    assert.strictEqual(read('src/engine/flow.ts'), before, 'nothing was written');
    assert.ok(fs.existsSync(at('src/views/Mine.tsx')), 'nothing was removed');
    fs.writeFileSync(at('src/flow.json'), mine.flow);
    git('add', '-A');
    git('commit', '-qm', 'Hand changes to the engine');
  });

  await c.check(
    'the update writes the kit, removes what it no longer has, and keeps the rest byte for byte',
    async () => {
      const done = await updateKit(repo, dir, newer);
      assert.strictEqual(done.kind, 'updated');
      assert.strictEqual(done.removed, 1);
      for (const p of Object.keys(newer).filter(p => !KEPT.includes(p)))
        assert.strictEqual(read(p), newer[p], `${p} is the kit's`);
      assert.ok(!fs.existsSync(at('src/views/Mine.tsx')), 'the stray view is gone');
      assert.strictEqual(read('src/flow.json'), mine.flow);
      assert.strictEqual(read('src/tweaks.json'), mine.tweaks);
      assert.strictEqual(read('src/board.json'), mine.board);
      for (const [p, text] of Object.entries(starter))
        assert.strictEqual(read(p), text, `${p}, the starter's, is kept`);
      assert.deepStrictEqual(await kitStateOf(repo, dir, newer), { kind: 'current' });
      assert.match(git('status', '--porcelain'), /src\/engine\/flow\.ts/, 'nothing is committed');
    },
  );

  await c.check('a kit older than the prototype’s is newer, and refused', async () => {
    assert.deepStrictEqual(await kitStateOf(repo, dir, kit), { kind: 'newer' });
    await assert.rejects(updateKit(repo, dir, kit), (e: unknown) => e instanceof HostError && e.code === 'refused');
  });

  await c.check(
    'a prototype never committed is uncommitted, and the update is refused with nothing written',
    async () => {
      const fresh = await create(repo, 'Fresh', 'react', kit),
        engine = path.join(repo, fresh.dir, 'src/engine/flow.ts'),
        before = fs.readFileSync(engine, 'utf8');
      assert.deepStrictEqual(await kitStateOf(repo, fresh.dir, newer), {
        kind: 'uncommitted',
        have: ready,
        ready: ready + 1,
      });
      await assert.rejects(
        updateKit(repo, fresh.dir, newer),
        (e: unknown) => e instanceof HostError && e.code === 'refused',
      );
      assert.strictEqual(fs.readFileSync(engine, 'utf8'), before);
      assert.strictEqual(kitVersion(fs.readFileSync(path.join(repo, fresh.dir, KIT_FILE), 'utf8')), ready);
    },
  );
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

c.done();
