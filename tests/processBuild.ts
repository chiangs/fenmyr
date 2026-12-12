// What the builder is told for a process, with no window: it writes only src/flow.json and src/tweaks.json, reads
// src/engine/flow.ts and parse.ts first, reads the cards as people, steps, moves, rules and messages, edits the flow in
// place, and names a control by the part it changes. The cards and wires it is sent come through as the page briefs them.
// Through the host with a fake code agent, a process build is given this prompt whatever stack and vibe the window
// names, and any other build is given the screens prompt as before. A process build that leaves src/flow.json blank, as the
// kit starts it, has built nothing and fails, with its changes kept so Undo this build works.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fitBuild } from '../src/host/buildFit.ts';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import { buildProcess } from '../src/host/processPrompt.ts';
import type { BuildEvent } from '../src/shared/build.ts';
import { guidesOf } from '../src/shared/guides.ts';
import { type Card, isRecord, type Wire } from '../src/shared/model.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { welcomeFor } from '../src/web/proto/welcomeWords.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-build-')));
// the host keeps its own files under XDG_DATA_HOME, read when its modules load
process.env.XDG_DATA_HOME = work;
const { startBuild } = await import('../src/host/build.ts');

const WINDOW = 1_000_000;
const note = (id: string, y: number, title: string): Card => ({ id, type: 'note', x: 0, y, w: 220, h: 140, title });
const { rules, design } = welcomeFor('process');
// a small claim: submit, an amount that splits two ways, an approval that can be skipped, and the rules and design cards a
// new process board starts with
const board = {
  cards: [
    note('submit', 0, 'Submit expense'),
    note('approve', 300, 'Manager approves'),
    note('pay', 600, 'Pay'),
    note('paid', 900, 'Paid'),
    { id: 'lane', type: 'section', x: -20, y: 280, w: 260, h: 360, name: 'Priya, Manager' },
    {
      id: 'rules',
      type: 'doc',
      x: 400,
      y: 0,
      w: 400,
      h: 52,
      title: 'This prototype’s rules',
      role: 'rules',
      body: rules,
    },
    {
      id: 'look',
      type: 'doc',
      x: 400,
      y: 100,
      w: 400,
      h: 52,
      title: 'This prototype’s design',
      role: 'design',
      body: design,
    },
  ] satisfies Card[],
  wires: [
    { id: 'w1', a: 'submit', b: 'approve', arrow: true, label: 'over £100' },
    { id: 'w2', a: 'submit', b: 'pay', arrow: true, label: 'under £100' },
    { id: 'w3', a: 'approve', b: 'pay', arrow: true, label: 'Approve' },
    { id: 'w4', a: 'approve', b: 'paid', arrow: true, dash: true, label: 'Skip' },
    { id: 'w5', a: 'pay', b: 'paid', arrow: true },
  ] satisfies Wire[],
};

const asked = (extra: Partial<Parameters<typeof buildProcess>[0]> = {}, sel: string[] = []) => {
  const { briefs } = buildBriefs(board, new Set(sel), false),
    fit = fitBuild(
      {
        request: 'Build the expense claim.',
        purpose: 'Expense approval',
        device: '',
        errors: 'flow.json has problems',
        design: 'REPO DESIGN TEXT',
        myra: 'REPO RULES TEXT',
        guides: guidesOf(board.cards),
        vibe: false,
        cards: briefs,
        pictures: [],
        unseen: [],
        tooBig: [],
        over: [],
      },
      WINDOW,
    );
  return buildProcess({
    request: fit.request,
    purpose: fit.purpose,
    cards: fit.cards,
    left: fit.use.left.length,
    errors: fit.errors,
    design: fit.design,
    myra: fit.myra,
    boardDesign: fit.boardDesign,
    boardRules: fit.boardRules,
    ignoreRepo: fit.ignoreRepo,
    pictures: '',
    ...extra,
  });
};
const prompt = asked();

const c = checks();

await c.check('it writes only src/flow.json and src/tweaks.json', () => {
  assert(
    prompt.includes(
      '- Only create or edit src/flow.json and src/tweaks.json. Never create, edit or delete any other file',
    ),
    'the rule names the two files and no other is allowed',
  );
  assert(prompt.includes('never run any command'), 'and it runs nothing');
  assert(
    prompt.includes('src/board.json is the board as it was sent to you, and is never to be changed'),
    'and the board it was sent is never changed',
  );
  // every path the prompt names: the two it writes, and what it reads of the kit
  const named = new Set([...prompt.matchAll(/\bsrc\/[\w./-]*[\w-]/g)].map(m => m[0]));
  assert.deepStrictEqual(
    [...named].sort(),
    ['src/board.json', 'src/engine', 'src/engine/flow.ts', 'src/engine/parse.ts', 'src/flow.json', 'src/tweaks.json'],
    'no other file of the prototype is named',
  );
  for (const screens of ['App.tsx', 'main.tsx', 'Tailwind', 'React', 'useTweaks', 'npm', 'Slider', 'styles.css'])
    assert(!prompt.includes(screens), `nothing of the screens prompt: ${screens}`);
});

await c.check('it points at the engine before the cards', () => {
  assert(prompt.includes('Read src/engine/flow.ts first: its top comment is how a case runs'), 'flow.ts first');
  assert(prompt.includes('Then read src/engine/parse.ts, which lists what is refused'), 'then what parse.ts refuses');
  assert(prompt.indexOf('Read src/engine/flow.ts') < prompt.indexOf('THE CARDS ON THE BOARD'), 'before the cards');
});

await c.check('it reads the cards as a process', () => {
  for (const rule of [
    'A note is a step, and so is each item of a checklist',
    'A section is a person\'s lane: its "name" is the person or role',
    'the notes whose "in" is its id are the steps that person does',
    'A wire\'s "kind" says what it is before its arrowheads do',
    'A wire with no kind goes by its "arrow": "end" is a move from its card to the card it points to',
    'a move\'s "label" is the condition',
    'is an "if" on a money or number field',
    'A decision word such as Approve or Reject is a "choice"',
    'The order of a card\'s "wires" is the order its moves are checked in',
    'A dashed wire that is a move (a flow wire always is) is an optional path, taken only by choice',
    'A note or doc called Rules, and THIS PROTOTYPE\'S OWN RULES below, give "rules"',
    'with its words kept as its "text"',
    'A note or doc called Messages gives "messages"',
    'a {field} slot where it names a detail, such as {amount}',
    'Never invent a person, step, move, rule or message',
  ])
    assert(prompt.includes(rule), `the prompt says: ${rule}`);
});

await c.check('it names parts after the cards and cases after their paths', () => {
  assert(
    prompt.includes('<from card id>-<to card id>'),
    'a move with no wire id of its own is named for its two cards',
  );
  assert(
    prompt.includes('Every part lists the ids of the cards it came from in "cards"'),
    'every part lists its cards',
  );
  assert(prompt.includes('just under it, one at it and one just over it'), 'a case each side of a number');
  assert(prompt.includes('"Taxi and hotel", "Referee slow"'), 'plain names for cases');
});

await c.check('it edits the flow in place', () => {
  assert(
    prompt.includes('src/flow.json starts blank, from the kit: a name and every list empty'),
    'the kit’s flow is told apart from the board’s flow: it starts blank',
  );
  assert(
    prompt.includes('write the process of the cards into it in place of what is there'),
    'the first build fills it',
  );
  assert(prompt.includes('A build that leaves it blank has built nothing, and fails'), 'and a blank flow is a failure');
  assert(!prompt.includes('Leave request') && !prompt.includes('a sample'), 'there is no sample to replace');
  assert(prompt.includes('edit it in place'), 'edit in place');
  assert(prompt.includes('Keep every other part, every case and every control exactly as it is, with its id'));
  assert(prompt.includes('never rename or remove a case or a control'), 'cases and controls stay');
  assert(prompt.includes('The control "cases" holds the cases the person kept'), 'kept cases are where cases go');
  assert(prompt.includes('remove a part only when the request says to'), 'a part goes only when asked');
});

await c.check('a control is a key that names the part it changes', () => {
  assert(prompt.includes('A key written flow.<part>.<id>.<field> overrides that field of that part'), 'the key form');
  assert(prompt.includes('"flow.reminders.chase.after": {"kind": "number"'), 'with a reminder’s wait as its example');
  assert(prompt.includes('"unit": "hours"'), 'in hours');
  assert(prompt.includes('Keep every control already there, with its key'), 'existing controls stay');
});

await c.check('it carries the cards and wires it is given', () => {
  const found = /\nTHE CARDS ON THE BOARD \(([^\n]*)\):\n([\s\S]*?)\n\nPICTURES OF THEM/.exec(prompt);
  assert(found, 'the prompt has its cards');
  const sent: unknown = JSON.parse(found[2] ?? '');
  assert(Array.isArray(sent), 'a list');
  const byId = new Map(sent.flatMap(s => (isRecord(s) ? [[String(s.id), s] as const] : [])));
  // the rules and design cards are given apart, as the board's own words
  assert.deepStrictEqual([...byId.keys()].sort(), ['approve', 'lane', 'paid', 'pay', 'submit']);
  assert.deepStrictEqual(
    byId.get('submit')?.wires,
    [
      { to: 'approve', arrow: 'end', label: 'over £100' },
      { to: 'pay', arrow: 'end', label: 'under £100' },
    ],
    'a card’s wires are listed in the order of where their cards sit, with their words',
  );
  assert.deepStrictEqual(
    byId.get('approve')?.wires,
    [
      { to: 'pay', arrow: 'end', label: 'Approve' },
      { to: 'paid', arrow: 'end', label: 'Skip', optional: true },
    ],
    'a dashed wire is marked optional',
  );
  assert(found[1]?.includes('"optional": true marks a dashed wire'), 'and the prompt says what the fields mean');
});

await c.check('the board’s own words come after it, with the skeletons as headings', () => {
  assert(prompt.includes('THE REQUEST:\nBuild the expense claim.'), 'the request');
  assert(prompt.includes('WHAT THE PROCESS IS FOR: Expense approval'), 'what it is for');
  assert(prompt.includes('ERRORS THE PREVIEW SHOWED:\nflow.json has problems'), 'the preview’s errors');
  assert(prompt.includes('DESIGN (prototypes/design.md, shared by every prototype in the repo):\nREPO DESIGN TEXT'));
  assert(prompt.includes('HOW TO WORK HERE (prototypes/myra.md):\nREPO RULES TEXT'));
  assert(
    prompt.includes(
      `THIS PROTOTYPE'S OWN RULES (from its board; where they differ from HOW TO WORK HERE, these win):\n${rules}`,
    ),
  );
  assert(prompt.includes(`where it differs from DESIGN, this wins):\n${design}`), 'the skeleton design');
  assert(
    prompt.includes('A heading in the rules or the design with nothing under it has nothing said yet'),
    'an empty heading says nothing',
  );
  assert(prompt.includes('Read DESIGN only for how the messages sound'), 'the design is for the messages');
  assert(asked({ left: 2 }).includes('(2 more cards were left out'), 'cards left out are said');
  assert(asked({ left: 1 }).includes('(1 more card was left out'), 'in the singular too');
});

await c.check('it ends with the reply format a build has', () => {
  assert(prompt.includes('reply with two to four short sentences as Myra, in the first person and in British English'));
  assert(prompt.includes('CARDS: followed by each file you created or changed'), 'CARDS:');
  assert(prompt.includes('for example CARDS: src/flow.json='), 'with the flow as its example');
  assert(prompt.includes('Last, one that offers what could come next: NEXT: followed by up to three things'), 'NEXT:');
});

// the host: a fake code agent in a temp repo, given the prompt each kind of build is sent
const repo = path.join(work, 'acme'),
  dir = 'prototypes/leave';
fs.mkdirSync(path.join(repo, dir), { recursive: true });
fs.writeFileSync(path.join(repo, 'prototypes', 'design.md'), 'REPO DESIGN FILE\n');
fs.writeFileSync(path.join(repo, 'prototypes', 'myra.md'), 'REPO RULES FILE\n');
fs.writeFileSync(path.join(repo, dir, 'index.html'), '<p>x</p>\n');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
git('init', '-q', '-b', 'main');
git('add', '-A');
git('commit', '-qm', 'Start');

async function hosted(extra: Record<string, unknown>) {
  const ended = Promise.withResolvers<BuildEvent>(),
    prompts: string[] = [];
  const agent: CodeAgent = async job => {
    prompts.push(job.prompt);
    return 'Built.';
  };
  const started = startBuild(
    {
      root: repo,
      dir,
      stack: 'html',
      request: 'Build the expense claim.',
      guides: guidesOf(board.cards),
      ...extra,
    },
    e => {
      if (e.type === 'done' || e.type === 'error') ended.resolve(e);
    },
    agent,
  );
  assert.equal(started.kind, 'started');
  const last = await ended.promise;
  assert.equal(last.type, 'done', 'the build ran');
  return prompts[0] ?? '';
}

await c.check('a process build is given the process prompt, whatever stack and vibe it names', async () => {
  for (const named of [{}, { vibe: true }, { vibe: true, stack: 'react' }]) {
    const told = await hosted({ kind: 'process', ...named });
    assert(told.includes('You are writing a process.'), `${JSON.stringify(named)}: the process prompt`);
    assert(told.includes('REPO DESIGN FILE'), 'its design is sent even when the window calls it a vibe');
    assert(told.includes('REPO RULES FILE'), 'and its rules');
    assert(!told.includes('You are writing the code for a prototype'), 'not the screens prompt');
    assert(!told.includes('vibe build'), 'and nothing of a vibe build');
  }
});

await c.check('any other build is given the screens prompt as before', async () => {
  for (const kind of [undefined, 'flowchart', true]) {
    const told = await hosted(kind === undefined ? {} : { kind });
    assert(told.includes('You are writing the code for a prototype'), `${String(kind)}: the screens prompt`);
    assert(!told.includes('You are writing a process.'), `${String(kind)}: not the process prompt`);
  }
});

// a process prototype's folder as the kit makes it, with `flow` as its src/flow.json, committed
let made = 0;
function processFolder(flow: string) {
  const at = `prototypes/p${++made}`;
  fs.mkdirSync(path.join(repo, at, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repo, at, 'src/flow.json'), flow);
  git('add', '-A');
  git('commit', '-qm', `Process ${made}`);
  return at;
}
const BLANK_FLOW = fs.readFileSync('src/kit/process/flow.json', 'utf8');
const LEAVE_FLOW = fs.readFileSync('tests/fixtures/flow/leave.flow.json', 'utf8');
const BROKEN_FLOW = JSON.stringify({ v: 1, name: 'Broken', steps: [{ id: 'a', name: 'A', by: 'nobody' }] });

// a process build in `at`, by an agent that writes `flow` as src/flow.json, or nothing when it has none, and the events it sent
async function processBuilt(at: string, flow?: string) {
  const events: BuildEvent[] = [],
    ended = Promise.withResolvers<BuildEvent>();
  const agent: CodeAgent = async ({ cwd }) => {
    if (flow !== undefined) fs.writeFileSync(path.join(cwd, 'src/flow.json'), flow);
    return 'Built.';
  };
  const started = startBuild(
    { root: repo, dir: at, request: 'Build the expense claim.', kind: 'process', guides: guidesOf(board.cards) },
    e => {
      events.push(e);
      if (e.type === 'done' || e.type === 'error') ended.resolve(e);
    },
    agent,
  );
  assert.equal(started.kind, 'started');
  return { end: await ended.promise, events };
}

await c.check(
  'a process build that leaves the flow blank fails, and Undo this build still has its changes',
  async () => {
    for (const flow of [undefined, BLANK_FLOW]) {
      const { end, events } = await processBuilt(processFolder(BLANK_FLOW), flow);
      assert(end.type === 'error', `a build that wrote ${flow === undefined ? 'nothing' : 'a blank flow'} fails`);
      assert.strictEqual(
        end.text,
        'The build wrote no process: src/flow.json is still blank. Try again, or select the cards to build from.',
      );
      const [start] = events;
      assert(start?.type === 'start' && end.snapshot === start.snapshot, 'with the snapshot Undo this build uses');
      assert(
        end.files.some(f => f.path === 'src/board.json'),
        'and the files it changed listed',
      );
    }
  },
);

await c.check('a process build that writes a process is done, whatever it leaves wrong in it', async () => {
  assert.strictEqual((await processBuilt(processFolder(BLANK_FLOW), LEAVE_FLOW)).end.type, 'done', 'the flow it wrote');
  // a flow with problems is not blank: the preview says what is wrong with it, and the next build is told
  assert.strictEqual(
    (await processBuilt(processFolder(BLANK_FLOW), BROKEN_FLOW)).end.type,
    'done',
    'a flow with problems',
  );
  // a build that changes nothing in a flow that has a process in it is a build, as it was
  assert.strictEqual((await processBuilt(processFolder(LEAVE_FLOW))).end.type, 'done', 'a flow it left as it was');
});

await c.check('a process build that blanks a flow that had a process fails too', async () => {
  const { end } = await processBuilt(processFolder(LEAVE_FLOW), BLANK_FLOW);
  assert(end.type === 'error', 'it fails');
  assert(end.text.startsWith('The build wrote no process'), end.text);
});

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('PROCESS BUILD OK');
