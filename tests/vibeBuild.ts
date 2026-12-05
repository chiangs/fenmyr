// A vibe build is sent the rules and no design, with no window. What fitBuild gives it has no design and no board
// design, and lists neither as a part, since they were not sent rather than cut; the repo's rules and the board's are
// fitted as they are for any build. A build that is not a vibe is sent the design as before. The prompt names only the
// rules as what to follow, tells the builder the look is its own and not to open the design file it was not sent, and
// has one line where the design sections were; the other prompt is as it was. Through the host, with a fake code agent
// in a temp repo that has a design.md and a myra.md, the agent is given the rules and none of the design. A build's
// record keeps `vibe` only as an object with a reading, which is Myra's words and is cut at 12000 characters.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fitBuild, type Sent } from '../src/host/buildFit.ts';
import { buildPrototype } from '../src/host/buildPrompt.ts';
import type { CodeAgent } from '../src/host/codeAgent.ts';
import { type BuildEvent, readBuildRecord } from '../src/shared/build.ts';
import { TOKEN_NAMES } from '../src/shared/tokens.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-vibe-build-')));
// the host keeps its own files under XDG_DATA_HOME, read when its modules load
process.env.XDG_DATA_HOME = work;
const { startBuild } = await import('../src/host/build.ts');

const WINDOW = 1_000_000;
const sent: Sent = {
  request: 'Make a weather app',
  purpose: '',
  device: 'phone',
  errors: '',
  design: 'REPO DESIGN TEXT',
  myra: 'REPO RULES TEXT',
  guides: {
    rules: { text: 'BOARD RULES TEXT', ignoreRepo: false },
    design: { text: 'BOARD DESIGN TEXT', ignoreRepo: false },
  },
  vibe: false,
  cards: [{ id: 'a', text: '{"id":"a"}' }],
  pictures: [],
  unseen: [],
  tooBig: [],
  over: [],
};
const kinds = (f: ReturnType<typeof fitBuild>) => f.use.parts.map(p => p.kind);

// a vibe build: the design is gone, the rules are as they were
const vibe = fitBuild({ ...sent, vibe: true }, WINDOW);
assert.equal(vibe.vibe, true);
assert.equal(vibe.design, '', 'the repo’s design is not sent');
assert.equal(vibe.boardDesign, '', 'the board’s design is not sent');
assert(!kinds(vibe).includes('design'), 'no design part is listed');
assert(!kinds(vibe).includes('boardDesign'), 'no board design part is listed');
assert.equal(vibe.myra, 'REPO RULES TEXT', 'the repo’s rules are sent');
assert.equal(vibe.boardRules, 'BOARD RULES TEXT', 'the board’s rules are sent');
assert(kinds(vibe).includes('myra') && kinds(vibe).includes('boardRules'), 'both rules are listed as parts');

// the rules are fitted the same with and without a vibe
const plain = fitBuild(sent, WINDOW);
const part = (f: ReturnType<typeof fitBuild>, kind: string) => f.use.parts.find(p => p.kind === kind);
assert.deepStrictEqual(part(vibe, 'myra'), part(plain, 'myra'), 'the repo’s rules cost the same');
assert.deepStrictEqual(part(vibe, 'boardRules'), part(plain, 'boardRules'), 'the board’s rules cost the same');
assert.equal(vibe.cards, plain.cards, 'the cards are the same');

// a design too long to fit is not listed as cut either: it was never sent
const long = fitBuild({ ...sent, vibe: true, design: 'd'.repeat(500_000) }, 10_000);
assert(!kinds(long).includes('design'), 'a long design is left out, not cut');

// not a vibe build: the design goes as it did
assert.equal(plain.vibe, false);
assert.equal(plain.design, 'REPO DESIGN TEXT', 'the repo’s design is sent');
assert.equal(plain.boardDesign, 'BOARD DESIGN TEXT', 'the board’s design is sent');
assert(kinds(plain).includes('design') && kinds(plain).includes('boardDesign'), 'both designs are listed as parts');

// the prompt
const ask = {
  request: 'Make a weather app',
  stack: 'react' as const,
  purpose: '',
  device: 'phone',
  cards: '',
  errors: '',
  design: 'REPO DESIGN TEXT',
  myra: 'REPO RULES TEXT',
  boardDesign: 'BOARD DESIGN TEXT',
  boardRules: 'BOARD RULES TEXT',
  ignoreRepo: { rules: false, design: false },
  vibe: false,
  packages: '',
  pictures: '',
};
const OLD_FOLLOW =
  "Follow DESIGN and HOW TO WORK HERE below wherever they say something, and this prototype's own design and rules after each: where they differ, this prototype's own win.";
const ASIDE = 'DESIGN: set aside for this vibe build.';

const prompt = buildPrototype({ ...ask, vibe: true });
assert(!prompt.includes('REPO DESIGN TEXT'), 'the repo’s design is not in the prompt');
assert(!prompt.includes('BOARD DESIGN TEXT'), 'the board’s design is not in the prompt');
assert(prompt.includes('REPO RULES TEXT') && prompt.includes('BOARD RULES TEXT'), 'both rules are in the prompt');
assert(prompt.includes(`\n${ASIDE}\n`), 'one line says the design is set aside');
assert(!prompt.includes("THIS PROTOTYPE'S OWN DESIGN"), 'the prototype’s own design section is gone too');
assert(prompt.includes('HOW TO WORK HERE (prototypes/myra.md):'), 'the rules sections stay');
assert(prompt.includes("THIS PROTOTYPE'S OWN RULES"), 'the prototype’s own rules section stays');
assert(!prompt.includes(OLD_FOLLOW), 'the builder is not told to follow a design');
assert(
  prompt.includes(
    "- Follow HOW TO WORK HERE below wherever it says something, and this prototype's own rules after it: where they differ, this prototype's own win.",
  ),
  'it is told to follow the rules and the prototype’s own',
);
assert(prompt.includes('../design.md'), 'the builder is told not to open the design file');
assert(prompt.includes('in a CSS variable'), 'the builder is told to keep its values in variables');
assert(prompt.includes(TOKEN_NAMES), 'and what to call them, in the names the tokens are read by');
assert(!prompt.includes('on :root, so'), 'the old line, which named no variables, is gone');
const where = (text: string) => text.split('\n').find(l => l.startsWith('- Put every colour'));
assert(
  where(prompt)?.includes('in the @theme block of src/styles.css, so the design'),
  'in React they go in the @theme block of src/styles.css',
);
assert(
  where(buildPrototype({ ...ask, stack: 'html', vibe: true }))?.includes(
    'in the :root block of style.css, so the design',
  ),
  'in plain HTML, the :root block of style.css',
);
assert(prompt.includes('This is a vibe build.'), 'the builder is told this is a vibe build');
assert(
  prompt.includes("THE REQUEST says what to make, then gives Myra's reading of the board's mood."),
  'the builder is told the request holds the reading after what to make',
);
assert(prompt.includes('Keep the colours of colour cards and the fonts of font cards exactly.'));
assert(prompt.includes('restyle it freely'), 'the builder may restyle code that is there');

// not a vibe build: nothing of it is in the prompt, and the rule and sections are as they were
const normal = buildPrototype(ask);
assert(normal.includes(`- ${OLD_FOLLOW}\n- If the preview showed errors`), 'the rule line is as it was');
assert(normal.includes('DESIGN (prototypes/design.md, shared by every prototype in the repo):\nREPO DESIGN TEXT'));
assert(normal.includes('BOARD DESIGN TEXT'));
assert(!/vibe|set aside|\.\.\/design\.md/i.test(normal), 'nothing of a vibe build is in an ordinary prompt');

// the record keeps a vibe only as an object with a reading, so a follow-up build can carry it
const record = { board: 'b', build: 'k', request: 'Make a weather app', cards: 1 };
assert.deepStrictEqual(
  readBuildRecord({ ...record, vibe: { reading: 'x' } })?.vibe,
  { reading: 'x' },
  'a reading is kept',
);
assert.deepStrictEqual(
  readBuildRecord({ ...record, vibe: { reading: '' } })?.vibe,
  { reading: '' },
  'an empty one is kept',
);
assert.equal(
  readBuildRecord({ ...record, vibe: { reading: 'r'.repeat(13_000) } })?.vibe?.reading.length,
  12_000,
  'cut',
);
for (const bad of [true, 'yes', false, {}, { reading: 4 }, [], null]) {
  assert.equal(readBuildRecord({ ...record, vibe: bad })?.vibe, undefined, `${JSON.stringify(bad)} is dropped`);
}
assert.equal(readBuildRecord(record)?.vibe, undefined, 'a record with none has none');
assert(!('vibe' in (readBuildRecord(record) ?? {})), 'no key is written for a build that is not a vibe');

// through the host: the files the repo has are read, and the board's words arrive as the window sends them
const repo = path.join(work, 'acme'),
  dir = 'prototypes/weather';
fs.mkdirSync(path.join(repo, dir), { recursive: true });
fs.writeFileSync(path.join(repo, 'prototypes', 'design.md'), 'REPO DESIGN FILE\n');
fs.writeFileSync(path.join(repo, 'prototypes', 'myra.md'), 'REPO RULES FILE\n');
fs.writeFileSync(path.join(repo, dir, 'index.html'), '<p>x</p>\n');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
git('init', '-q', '-b', 'main');
git('add', '-A');
git('commit', '-qm', 'Start');

async function run(vibeFlag: unknown) {
  const events: BuildEvent[] = [],
    ended = Promise.withResolvers<void>(),
    prompts: string[] = [];
  const agent: CodeAgent = async job => {
    prompts.push(job.prompt);
    return 'Built.';
  };
  const args = {
    root: repo,
    dir,
    stack: 'html' as const,
    request: 'Make a weather app',
    guides: sent.guides,
    ...(vibeFlag === undefined ? {} : { vibe: vibeFlag }),
  };
  const started = startBuild(
    args,
    e => {
      events.push(e);
      if (e.type === 'done' || e.type === 'error') ended.resolve();
    },
    agent,
  );
  assert.equal(started.kind, 'started');
  await ended.promise;
  const start = events.find(e => e.type === 'start');
  return { prompt: prompts[0] ?? '', kinds: start?.use?.parts.map(p => p.kind) ?? [], last: events.at(-1) };
}

const hosted = await run(true);
assert.equal(hosted.last?.type, 'done', 'the vibe build ran');
assert(!hosted.prompt.includes('REPO DESIGN FILE'), 'the repo’s design.md never reaches the builder');
assert(!hosted.prompt.includes('BOARD DESIGN TEXT'), 'nor does the board’s design');
assert(hosted.prompt.includes('REPO RULES FILE') && hosted.prompt.includes('BOARD RULES TEXT'), 'the rules do');
assert(hosted.prompt.includes(ASIDE), 'and the prompt says the design was set aside');
assert(!hosted.kinds.includes('design') && !hosted.kinds.includes('boardDesign'), 'the start lists no design');
assert(hosted.kinds.includes('myra') && hosted.kinds.includes('boardRules'), 'the start lists the rules');

for (const flag of [false, 'true', undefined]) {
  const ordinary = await run(flag);
  assert(ordinary.prompt.includes('REPO DESIGN FILE'), `${String(flag)}: the design is sent as it was`);
  assert(ordinary.prompt.includes('BOARD DESIGN TEXT'), `${String(flag)}: the board’s design too`);
  assert(!ordinary.prompt.includes(ASIDE), `${String(flag)}: it is not a vibe build`);
  assert(ordinary.kinds.includes('design') && ordinary.kinds.includes('boardDesign'));
}

fs.rmSync(work, { recursive: true, force: true });
console.log('VIBE BUILD OK');
