// A process build is checked, when it ends, for the board's wires: each dashed one that the flow it wrote has as a path
// every case takes, each flow wire it made no path for and each hierarchy wire it made a path of is on the end event,
// naming both cards, and one built as it should be, a dashed one whose cards made no move and a flow that doesn't read
// leave the event as it was. The event is read by the page's own reader, which keeps the wires and
// drops what isn't one. The same end says noEnd when no path of the flow it wrote leads from its first step to an end, and leaves
// the key out otherwise, and a fix build that gives an End note its end keeps it. Through the host with a fake code agent, in a temp repo; no app.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import { type BuildEvent, readBuildEvent } from '../src/shared/build.ts';
import { guidesOf } from '../src/shared/guides.ts';
import { readMisread } from '../src/shared/misreadWires.ts';
import type { Card, Wire } from '../src/shared/model.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-wires-')));
// the host keeps its own files under XDG_DATA_HOME, read when its modules load
process.env.XDG_DATA_HOME = work;
const { startBuild } = await import('../src/host/build.ts');

const note = (id: string, y: number, title: string): Card => ({ id, type: 'note', x: 0, y, w: 220, h: 140, title });
const board = {
  cards: [note('draft', 0, 'Draft'), note('legal', 300, 'Legal review'), note('publish', 600, 'Publish')],
  wires: [
    { id: 'w1', a: 'draft', b: 'legal', arrow: true, dash: true },
    { id: 'w2', a: 'draft', b: 'publish', arrow: true },
    { id: 'w3', a: 'legal', b: 'publish', arrow: true },
  ] satisfies Wire[],
};
const { briefs } = buildBriefs(board, new Set(), false);

// the flow a builder wrote for it, with the dashed wire's move optional or not, or left out
const flowFor = (how: 'optional' | 'plain' | 'left out') =>
  JSON.stringify({
    v: 1,
    name: 'Document',
    people: [{ id: 'p', name: 'Priya' }],
    steps: [
      { id: 'draft', name: 'Draft', by: 'p', takes: 1, cards: ['draft'] },
      { id: 'legal', name: 'Legal review', by: 'p', takes: 1, cards: ['legal'] },
      { id: 'publish', name: 'Publish', by: 'p', takes: 1, cards: ['publish'] },
    ],
    moves: [
      ...(how === 'left out'
        ? []
        : [
            {
              id: 'w1',
              from: 'draft',
              to: 'legal',
              choice: 'Legal review',
              ...(how === 'optional' ? { optional: true } : {}),
              cards: ['draft', 'legal'],
            },
          ]),
      { id: 'w2', from: 'draft', to: 'publish', cards: ['draft', 'publish'] },
      { id: 'w3', from: 'legal', to: 'publish', cards: ['legal', 'publish'] },
    ],
  });
const BLANK_FLOW = fs.readFileSync('src/kit/process/flow.json', 'utf8');

const repo = path.join(work, 'acme');
fs.mkdirSync(repo, { recursive: true });
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
git('init', '-q', '-b', 'main');
let made = 0;
function processFolder() {
  const at = `prototypes/p${++made}`;
  fs.mkdirSync(path.join(repo, at, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repo, at, 'src/flow.json'), BLANK_FLOW);
  git('add', '-A');
  git('commit', '-qm', `Process ${made}`);
  return at;
}

const ASKED = 'Build the document process.';
// a process build of the board by an agent that writes `flow`, and the event that ended it
async function built(flow: string, sent = briefs, among = board.cards, dir = processFolder(), request = ASKED) {
  const ended = Promise.withResolvers<BuildEvent>();
  const agent: CodeAgent = async ({ cwd }) => {
    fs.writeFileSync(path.join(cwd, 'src/flow.json'), flow);
    return 'Built.';
  };
  const started = startBuild(
    {
      root: repo,
      dir,
      request,
      kind: 'process',
      cards: sent,
      guides: guidesOf(among),
    },
    e => {
      if (e.type === 'done' || e.type === 'error') ended.resolve(e);
    },
    agent,
  );
  assert.equal(started.kind, 'started');
  const end = await ended.promise;
  assert(end.type === 'done', `the build ended: ${end.type === 'error' ? end.text : ''}`);
  return end;
}

const c = checks();

await c.check('a dashed wire built as a path every case takes is on the end, naming both cards', async () => {
  const end = await built(flowFor('plain'));
  assert.deepStrictEqual(end.misread, [{ wire: 'dashed', from: 'Draft', to: 'Legal review' }]);
});

await c.check('one built as an optional path, and one left out, leave the end as it was', async () => {
  assert.strictEqual((await built(flowFor('optional'))).misread, undefined, 'read as optional');
  assert.strictEqual((await built(flowFor('left out'))).misread, undefined, 'its cards made no move');
  const broken = JSON.stringify({ v: 1, name: 'Broken', steps: [{ id: 'a', name: 'A', by: 'nobody' }] });
  assert.strictEqual((await built(broken)).misread, undefined, 'a flow that doesn’t read has nothing to compare');
});

await c.check('the page reads the wires off the event, and drops what is not one', async () => {
  const end = await built(flowFor('plain'));
  const read = readBuildEvent(JSON.parse(JSON.stringify(end)));
  assert(read?.type === 'done');
  assert.deepStrictEqual(read.misread, [{ wire: 'dashed', from: 'Draft', to: 'Legal review' }]);
  const ab = { wire: 'flow', from: 'A', to: 'B' };
  const odd = [ab, { ...ab, from: 1 }, { ...ab, wire: 'plain' }, 'x', null, { from: 'C' }];
  assert.deepStrictEqual(readMisread(odd), [ab], 'a bad entry drops alone');
  for (const x of [undefined, 'x', {}, null, []]) assert.deepStrictEqual(readMisread(x), [], JSON.stringify(x));
  assert.strictEqual(readMisread(Array.from({ length: 30 }, () => ab)).length, 10, 'ten at most');
});

// a flow wire with no arrowhead from Draft to Publish, and a hierarchy wire from Publish to a note that is its part
const kinded = {
  cards: [note('draft', 0, 'Draft'), note('publish', 300, 'Publish'), note('links', 600, 'Check the links')],
  wires: [
    { id: 'f', a: 'draft', b: 'publish', kind: 'flow' },
    { id: 'h', a: 'publish', b: 'links', kind: 'hierarchy', angled: true },
  ] satisfies Wire[],
};
const kindFlow = (flow: 'right' | 'wrong') =>
  JSON.stringify({
    v: 1,
    name: 'Document',
    people: [{ id: 'p', name: 'Priya' }],
    steps: [
      { id: 'draft', name: 'Draft', by: 'p', takes: 1, cards: ['draft'] },
      {
        id: 'publish',
        name: 'Publish',
        by: 'p',
        takes: 1,
        cards: flow === 'right' ? ['publish', 'links'] : ['publish'],
      },
      ...(flow === 'wrong' ? [{ id: 'links', name: 'Check the links', by: 'p', takes: 1, cards: ['links'] }] : []),
    ],
    moves: [
      ...(flow === 'right' ? [{ id: 'f', from: 'draft', to: 'publish', cards: ['draft', 'publish'] }] : []),
      ...(flow === 'wrong' ? [{ id: 'h', from: 'publish', to: 'links', cards: ['publish', 'links'] }] : []),
    ],
  });

await c.check('a flow wire that made no path and a hierarchy wire built as one are on the end too', async () => {
  const sentKinds = buildBriefs(kinded, new Set(), false).briefs;
  const wrong = await built(kindFlow('wrong'), sentKinds, kinded.cards);
  assert.deepStrictEqual(wrong.misread, [
    { wire: 'flow', from: 'Draft', to: 'Publish' },
    { wire: 'hierarchy', from: 'Publish', to: 'Check the links' },
  ]);
  const right = await built(kindFlow('right'), sentKinds, kinded.cards);
  assert.strictEqual(right.misread, undefined, 'a flow move made, and the part kept in its step');
});

// the same flow with an end that its last step leads to
const finished = (flow: string) => {
  const f = JSON.parse(flow);
  return JSON.stringify({
    ...f,
    ends: [{ id: 'done', name: 'Done', cards: [] }],
    moves: [...f.moves, { id: 'w4', from: 'publish', to: 'done', cards: ['publish'] }],
  });
};

await c.check('a flow no case can finish is marked on the end, and a flow that can is not', async () => {
  assert.strictEqual((await built(flowFor('optional'))).noEnd, true, 'steps and no end');
  const noPath = JSON.parse(finished(flowFor('optional')));
  noPath.moves = noPath.moves.filter((m: { to: string }) => m.to !== 'done');
  assert.strictEqual((await built(JSON.stringify(noPath))).noEnd, true, 'an end nothing leads to');
  const good = await built(finished(flowFor('optional')));
  assert.strictEqual('noEnd' in good, false, 'a flow that finishes leaves the key out');
  const broken = JSON.stringify({ v: 1, name: 'Broken', steps: [{ id: 'a', name: 'A', by: 'nobody' }] });
  assert.strictEqual('noEnd' in (await built(broken)), false, 'a flow that doesn’t read has its own message');
});

await c.check('the page reads noEnd off the event as true only, and keeps it off the stored end', async () => {
  const end = await built(flowFor('optional'));
  const sent = JSON.parse(JSON.stringify(end));
  const read = readBuildEvent(sent);
  assert(read?.type === 'done');
  assert.strictEqual(read.noEnd, true);
  for (const odd of [false, 'true', 1, null, {}])
    assert.strictEqual(
      'noEnd' in (readBuildEvent({ ...sent, noEnd: odd }) ?? { noEnd: 1 }),
      false,
      JSON.stringify(odd),
    );
  const good = await built(finished(flowFor('optional')));
  assert.strictEqual('noEnd' in (readBuildEvent(JSON.parse(JSON.stringify(good))) ?? { noEnd: 1 }), false);
});

// a note titled End with a person in its label, which a first build read as one more step
const endBoard = (title: string) => ({
  cards: [note('submit', 0, 'Submit'), { ...note('end', 300, title), label: 'Priya' } satisfies Card],
  wires: [{ id: 'w1', a: 'submit', b: 'end', arrow: true }] satisfies Wire[],
});
const endFlow = (end: 'step' | 'end', title: string) =>
  JSON.stringify({
    v: 1,
    name: 'Document',
    people: [{ id: 'p', name: 'Priya' }],
    steps: [
      { id: 'submit', name: 'Submit', by: 'p', takes: 1, cards: ['submit'] },
      ...(end === 'step' ? [{ id: 'end', name: title, by: 'p', takes: 1, cards: ['end'] }] : []),
    ],
    moves: [{ id: 'w1', from: 'submit', to: 'end', cards: ['submit', 'end'] }],
    ends: end === 'end' ? [{ id: 'end', name: title, cards: ['end'] }] : [],
  });

for (const title of ['End', 'Finish', 'Finished', 'Done'])
  await c.check(
    `asked to fix the flow, with no card changed, a build keeps the end ${title} that it makes`,
    async () => {
      const ended = endBoard(title);
      const sent = buildBriefs(ended, new Set(), false).briefs;
      const dir = processFolder();
      const first = await built(endFlow('step', title), sent, ended.cards, dir);
      assert.strictEqual(first.noEnd, true, `${title} was built as a step, and nothing could finish`);
      const fix = 'No case can finish. Fix the flow so its paths lead to an end';
      const second = await built(endFlow('end', title), sent, ended.cards, dir, fix);
      assert.strictEqual('noEnd' in second, false, 'the build gave the flow its end');
      // the end has the id of its card, as a step would, so putting the step back would leave a flow that doesn't read
      assert.notStrictEqual(second.unasked?.kind, 'back', 'and nothing of it was put back');
      const left = JSON.parse(fs.readFileSync(path.join(repo, dir, 'src/flow.json'), 'utf8'));
      assert.deepStrictEqual(left.ends, [{ id: 'end', name: title, cards: ['end'] }], 'the end is still there');
      assert.deepStrictEqual(
        left.steps.map((x: { id: string }) => x.id),
        ['submit'],
        `and ${title} is no step`,
      );
    },
  );

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('PROCESS WIRES OK');
