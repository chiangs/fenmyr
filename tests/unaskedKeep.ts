// A change build on a process prototype changes only the parts whose cards changed. With a stand-in builder in a temp repo:
// the build after the first is checked against the board the one before was sent, and what the builder changed in its flow
// that no changed card asked for is put back, in the layout the builder wrote, with the build's own files saved first and
// the event naming each part. Keep the build's version then brings the files back as the builder wrote them. The first
// build, a screens build and a build with nothing unasked say nothing; a controls file the builder emptied is put back; a
// flow that wouldn't read with the parts put back is left as the builder wrote it, and the event says so. A work or a number
// of people the builder made up comes off, in a first build too, and one a card gave stays.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import { type BuildEvent, readBuildEvent } from '../src/shared/build.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-unasked-keep-')));
// the host keeps its own files under XDG_DATA_HOME, read when its modules load
process.env.XDG_DATA_HOME = work;
const { startBuild } = await import('../src/host/build.ts');
const { PROCESS_FILES } = await import('../src/host/processFiles.ts');
const { keepBuild } = await import('../src/host/prototypes.ts');

const dir = 'prototypes/leave';
const STARTER = '{"v":1,"name":"Leave"}\n';

const flow = (subjects: { ask: string; paid: string }, extra: Record<string, unknown> = {}) => ({
  v: 1,
  name: 'Leave',
  people: [{ id: 'sam', name: 'Sam', cards: ['ask'] }],
  steps: [{ id: 'ask', name: 'Ask', by: 'sam', takes: 1, cards: ['ask'] }],
  ends: [{ id: 'paid', name: 'Paid', cards: ['pay'] }],
  moves: [{ id: 'm-ask', from: 'ask', to: 'paid', cards: ['ask', 'pay'] }],
  messages: [
    {
      id: 'm-new',
      to: 'sam',
      via: 'email',
      on: { enter: 'ask' },
      subject: subjects.ask,
      text: 'Hello.',
      cards: ['ask'],
    },
    {
      id: 'm-paid',
      to: 'sam',
      via: 'email',
      on: { end: 'paid' },
      subject: subjects.paid,
      text: 'Done.',
      cards: ['pay'],
    },
  ],
  ...extra,
});
const pretty = (x: unknown) => `${JSON.stringify(x, null, 2)}\n`;

// a repo with the prototype as a new process has it: a blank flow and no controls, committed
let made = 0;
function repoWith() {
  const repo = path.join(work, `acme${++made}`),
    folder = path.join(repo, dir);
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  git('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(folder, 'src/flow.json'), STARTER);
  fs.writeFileSync(path.join(folder, 'src/tweaks.json'), '{}\n');
  fs.writeFileSync(path.join(folder, 'src/App.tsx'), 'export const App = () => null;\n');
  git('add', '-A');
  git('commit', '-qm', 'Start');
  return { repo, read: (file: string) => fs.readFileSync(path.join(folder, file), 'utf8') };
}

const card = (id: string, title: string) => ({ id, text: JSON.stringify({ id, type: 'note', title }) });
const board = (ask = 'Ask for leave') => [card('ask', ask), card('pay', 'Paid')];

async function build(repo: string, cards: unknown, agent: CodeAgent, kind: 'process' | null = 'process') {
  const ended = Promise.withResolvers<BuildEvent>();
  const started = startBuild(
    { root: repo, dir, stack: 'react', request: 'Change the leave flow', cards, ...(kind ? { kind } : {}) },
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
const writes =
  (files: Record<string, string>): CodeAgent =>
  async ({ cwd }) => {
    for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(cwd, f), body);
    return 'Done.';
  };

const FIRST = pretty(flow({ ask: 'New leave request', paid: 'Leave booked' }));
// the second build, as the builder writes it: both messages reworded, and only the Ask card has changed
const SECOND = pretty(flow({ ask: 'A request is waiting', paid: 'Your leave is booked' }));

const c = checks();

await c.check('the first build checks nothing, and a build with nothing unasked says nothing', async () => {
  const p = repoWith();
  const first = await build(p.repo, board(), writes({ 'src/flow.json': FIRST }));
  assert.strictEqual(first.unasked, undefined, 'there is no build before it to compare with');
  const second = await build(
    p.repo,
    board('Ask for leave in the portal'),
    writes({ 'src/flow.json': pretty(flow({ ask: 'A request is waiting', paid: 'Leave booked' })) }),
  );
  assert.strictEqual(second.unasked, undefined, 'only the message of the changed card was reworded');
  assert.match(p.read('src/flow.json'), /A request is waiting/);
});

await c.check(
  'a part that no changed card asked for goes back, and Keep the build’s version brings it again',
  async () => {
    const p = repoWith();
    await build(p.repo, board(), writes({ 'src/flow.json': FIRST }));
    const end = await build(p.repo, board('Ask for leave in the portal'), writes({ 'src/flow.json': SECOND }));
    const { unasked } = end;
    assert(unasked?.kind === 'back', 'it says it put them back');
    assert.deepStrictEqual(unasked.parts, [{ part: 'messages', id: 'm-paid', words: 'the message Leave booked' }]);
    assert.strictEqual(
      p.read('src/flow.json'),
      pretty(flow({ ask: 'A request is waiting', paid: 'Leave booked' })),
      'the message is as it was, and the one whose card changed is as the builder wrote it, in the builder’s layout',
    );
    assert(
      end.files.some(f => f.path === 'src/flow.json'),
      'the files it reports are counted after',
    );
    const board2 = JSON.parse(p.read('src/board.json')).cards;
    assert.strictEqual(board2[0].title, 'Ask for leave in the portal', 'the board it was sent is as sent');
    assert.deepStrictEqual(
      unasked.files.map(f => f.path).toSorted(),
      ['src/board.json', 'src/flow.json'],
      'and its own files are counted as it wrote them, to count again once kept',
    );
    assert.deepStrictEqual(
      readBuildEvent(JSON.parse(JSON.stringify(end))),
      end,
      'the page reads the event as it was sent',
    );

    await keepBuild(p.repo, dir, unasked.commit, PROCESS_FILES);
    assert.strictEqual(
      p.read('src/flow.json'),
      SECOND,
      'the build’s version comes back exactly as the builder wrote it',
    );
  },
);

await c.check('a flow the builder wrote on one line goes back on one line', async () => {
  const p = repoWith();
  await build(p.repo, board(), writes({ 'src/flow.json': JSON.stringify(flow({ ask: 'New', paid: 'Booked' })) }));
  const second = JSON.stringify(flow({ ask: 'Waiting', paid: 'Yours is booked' }));
  const end = await build(p.repo, board('Ask in the portal'), writes({ 'src/flow.json': second }));
  assert(end.unasked?.kind === 'back');
  assert.strictEqual(p.read('src/flow.json'), `${JSON.stringify(flow({ ask: 'Waiting', paid: 'Booked' }))}\n`);
});

await c.check('a control the builder dropped, and the file it emptied, come back', async () => {
  const p = repoWith();
  const controls = {
    'flow.steps.ask.takes': { kind: 'number', label: 'Ask takes', value: 1 },
    cases: { kind: 'custom', label: 'Cases', value: null },
  };
  await build(p.repo, board(), writes({ 'src/flow.json': FIRST, 'src/tweaks.json': pretty(controls) }));
  const end = await build(
    p.repo,
    board(),
    writes({ 'src/flow.json': FIRST, 'src/tweaks.json': pretty({ cases: controls.cases }) }),
  );
  assert(end.unasked?.kind === 'back');
  assert.deepStrictEqual(end.unasked.parts, [
    { part: 'controls', id: 'flow.steps.ask.takes', words: 'the control Ask takes' },
  ]);
  assert.strictEqual(p.read('src/tweaks.json'), pretty(controls), 'back among the others, in its place');
  assert.strictEqual(p.read('src/flow.json'), FIRST, 'and the flow, which kept to its cards, was not written again');
});

await c.check(
  'a flow that would not read with its parts put back is left as the builder wrote it, and it says so',
  async () => {
    const p = repoWith();
    await build(p.repo, board(), writes({ 'src/flow.json': FIRST }));
    // the Ask card changed, and with it the person who does it; the Paid message is reworded too and goes back, but it was sent to
    // Sam, who the builder dropped with the Ask card's own part, which is asked for
    const moved = pretty({
      ...flow({ ask: 'Waiting', paid: 'Your leave is booked' }),
      people: [{ id: 'lee', name: 'Lee', cards: ['ask'] }],
      steps: [{ id: 'ask', name: 'Ask', by: 'lee', takes: 1, cards: ['ask'] }],
      messages: [
        {
          id: 'm-new',
          to: 'lee',
          via: 'email',
          on: { enter: 'ask' },
          subject: 'Waiting',
          text: 'Hello.',
          cards: ['ask'],
        },
        {
          id: 'm-paid',
          to: 'lee',
          via: 'email',
          on: { end: 'paid' },
          subject: 'Booked',
          text: 'Done.',
          cards: ['pay'],
        },
      ],
    });
    const end = await build(p.repo, board('Ask in the portal'), writes({ 'src/flow.json': moved }));
    assert(end.unasked?.kind === 'unread', 'it found one it could not put back');
    assert.deepStrictEqual(
      end.unasked.parts.map(x => x.words),
      ['the message Leave booked'],
    );
    assert.strictEqual(p.read('src/flow.json'), moved, 'and the build is as the builder wrote it');
  },
);

await c.check('a work or a number of people the builder made up comes off the file, in a first build too', async () => {
  const p = repoWith();
  const sam = { id: 'sam', name: 'Sam', cards: ['ask'] };
  const ask = { id: 'ask', name: 'Ask', by: 'sam', takes: 1, cards: ['ask'] };
  const made = flow(
    { ask: 'New leave request', paid: 'Leave booked' },
    { people: [{ ...sam, people: { count: 2, cards: [] } }], steps: [{ ...ask, work: 0.5 }] },
  );
  const end = await build(p.repo, board(), writes({ 'src/flow.json': pretty(made) }));
  assert(end.unasked?.kind === 'back', 'it says it took them off');
  assert.deepStrictEqual(
    end.unasked.parts.map(x => [x.part, x.id]),
    [
      ['steps', 'ask'],
      ['people', 'sam'],
    ],
  );
  assert.strictEqual(p.read('src/flow.json'), FIRST, 'the flow is as it would be with neither');
  // the same work, given by the card of its step, stays
  const said = flow(
    { ask: 'New leave request', paid: 'Leave booked' },
    { steps: [{ ...ask, work: 0.5, workSaid: { cards: ['ask'] } }] },
  );
  const next = await build(
    p.repo,
    board('Ask for leave, half an hour of work'),
    writes({ 'src/flow.json': pretty(said) }),
  );
  assert.strictEqual(next.unasked, undefined);
  assert.strictEqual(p.read('src/flow.json'), pretty(said));
});

await c.check('a screens build is never checked', async () => {
  const p = repoWith();
  await build(p.repo, board(), writes({ 'src/flow.json': FIRST }), null);
  const end = await build(p.repo, board('Other'), writes({ 'src/flow.json': SECOND }), null);
  assert.strictEqual(end.unasked, undefined);
  assert.strictEqual(p.read('src/flow.json'), SECOND);
});

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('UNASKED KEEP OK');
