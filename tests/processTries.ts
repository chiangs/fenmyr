// A process build sent the changes a person tried says which of them its flow didn't make. With a stand-in builder in a temp repo
// holding the expense flow: a build that makes one of two changes ends with the other, as the person saw it, in its done event
// and nothing when it makes both or none were sent; a number made by a control the builder moved counts as made, since the
// flow is read as its controls set it; a build that made nothing lists both. A screens build is never checked, and changes
// the host can't read refuse the call, whole and before anything starts.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import { type BuildEvent, readBuildEvent } from '../src/shared/build.ts';
import { codeOf } from '../src/web/core/base.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-tries-')));
// the host keeps its own files under XDG_DATA_HOME, read when its modules load
process.env.XDG_DATA_HOME = work;
const { startBuild } = await import('../src/host/build.ts');

const dir = 'prototypes/expense';
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const expense = read('tests/fixtures/flow/expense.flow.json');
type Move = { id: string; to: string; if?: { value: number } };
const moves = (flow: { moves: Move[] }, edit: (m: Move) => Move) => ({ ...flow, moves: flow.moves.map(edit) });
const pretty = (x: unknown) => `${JSON.stringify(x, null, 2)}\n`;

// what the builder writes: the limit moved to £5,000 on both moves, and the Approve step skipped
const BIGGER = pretty(
  moves(expense, m => (m.id === 'w-big' || m.id === 'w-small' ? { ...m, if: { ...m.if, value: 5000 } } : m)),
);
const SKIPPED = pretty(moves(expense, m => (m.id === 'w-over-100' ? { ...m, to: 'pay' } : m)));
const FIRST = pretty(expense);

const BIG = { kind: 'number', part: 'moves', id: 'w-big', field: 'value', value: 5000 };
const SKIP = { kind: 'skip', step: 'approve', as: 'Approve' };
const tried = (t: unknown, what: string) => ({ try: t, what, was: '', cards: ['approve'], withRule: false });
const asked = [tried(BIG, 'Over £5,000 goes to Finance'), tried(SKIP, 'Skip Manager approves as Approve')];

let made = 0;
function repoWith() {
  const repo = path.join(work, `acme${++made}`),
    folder = path.join(repo, dir);
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  git('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(folder, 'src/flow.json'), FIRST);
  fs.writeFileSync(path.join(folder, 'src/tweaks.json'), '{}\n');
  fs.writeFileSync(path.join(folder, 'src/App.tsx'), 'export const App = () => null;\n');
  git('add', '-A');
  git('commit', '-qm', 'Start');
  return repo;
}
const writes =
  (files: Record<string, string>): CodeAgent =>
  async ({ cwd }) => {
    for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(cwd, f), body);
    return 'Done.';
  };
async function build(repo: string, tries: unknown, agent: CodeAgent, kind: 'process' | null = 'process') {
  const ended = Promise.withResolvers<BuildEvent>();
  const started = startBuild(
    {
      root: repo,
      dir,
      stack: 'react',
      request: 'Put the changes on the board',
      cards: [],
      ...(kind ? { kind } : {}),
      ...(tries === undefined ? {} : { tries }),
    },
    e => {
      if (e.type === 'done' || e.type === 'error') ended.resolve(e);
    },
    agent,
  );
  assert.equal(started.kind, 'started');
  const end = await ended.promise;
  assert(end.type === 'done', `the build ended well: ${end.type === 'error' ? end.text : ''}`);
  return end;
}

const c = checks();

await c.check(
  'a build that made one of two changes lists the other, as the person saw it, and the page reads it as sent',
  async () => {
    const end = await build(repoWith(), asked, writes({ 'src/flow.json': BIGGER }));
    assert.deepStrictEqual(end.missed, [asked[1]]);
    assert.deepStrictEqual(
      readBuildEvent(JSON.parse(JSON.stringify(end))),
      end,
      'the page reads the event as it was sent',
    );
  },
);

await c.check('a build that made both, or was sent none, lists nothing', async () => {
  const both = pretty(moves(JSON.parse(BIGGER), m => (m.id === 'w-over-100' ? { ...m, to: 'pay' } : m)));
  assert.strictEqual((await build(repoWith(), asked, writes({ 'src/flow.json': both }))).missed, undefined);
  assert.strictEqual((await build(repoWith(), undefined, writes({ 'src/flow.json': SKIPPED }))).missed, undefined);
});

await c.check('a build that made none lists them in the order they were sent', async () => {
  const end = await build(repoWith(), asked, writes({}));
  assert.deepStrictEqual(end.missed, asked);
});

await c.check(
  'a number the builder made by moving a control counts, since the flow is read as its controls set it',
  async () => {
    const limit = (value: number) => pretty({ 'flow.moves.w-big.value': { kind: 'number', label: 'Limit', value } });
    const files = { 'src/flow.json': FIRST, 'src/tweaks.json': limit(5000) };
    const end = await build(repoWith(), [asked[0]], writes(files));
    assert.strictEqual(end.missed, undefined, 'the control now says 5000');
    const kept = await build(repoWith(), [asked[0]], writes({ ...files, 'src/tweaks.json': limit(1000) }));
    assert.deepStrictEqual(kept.missed, [asked[0]], 'and while it says another value it was not made');
  },
);

await c.check(
  'a screens build is never checked, and changes that can’t be read refuse the call before anything starts',
  async () => {
    const repo = repoWith();
    assert.strictEqual((await build(repo, asked, writes({}), null)).missed, undefined);
    const refused = async (tries: unknown) => {
      try {
        await build(repo, tries, writes({}));
      } catch (e) {
        return codeOf(e);
      }
      return 'started';
    };
    assert.strictEqual(await refused('skip'), 'bad-args', 'not a list');
    assert.strictEqual(await refused([]), 'bad-args', 'an empty one');
    assert.strictEqual(
      await refused([{ ...asked[0], try: { kind: 'jump', step: 'approve' } }]),
      'bad-args',
      'a try the kit can’t read',
    );
    assert.strictEqual(
      await refused([asked[0], { what: 'no try' }]),
      'bad-args',
      'a change with no try, and the whole list for it',
    );
    assert.strictEqual((await build(repo, asked, writes({}))).missed?.length, 2, 'and the folder is free for the next');
  },
);

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('PROCESS TRIES OK');
