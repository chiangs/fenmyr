// A process build whose flow no case can finish offers Fix the flow on its block, for the newest build while it isn't
// undone. The block says so after a restart. Pressing it asks Myra once, as the person would, and it goes while she
// answers. Neither the line nor the button is there once the build is undone, and the button is gone once a newer build
// has run. With a stand-in builder in a temp repo.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { replyBoard } from './fixtures/boards.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { quiet } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-no-end-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
fs.mkdirSync(path.join(repo, 'prototypes'));
fs.writeFileSync(path.join(repo, 'prototypes', 'design.md'), 'x\n');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-no-end-data-'));
const SAID = 'No case can finish: no path leads to an end.';
const ASK = 'No case can finish. Fix the flow so its paths lead to an end';

const step = (id: string, name: string) => ({ id, name, by: 'p', takes: 1, cards: [] });
const flow = (finishes: boolean) =>
  `${JSON.stringify({
    v: 1,
    name: 'Document',
    people: [{ id: 'p', name: 'Priya' }],
    steps: [step('draft', 'Draft'), step('publish', 'Publish')],
    moves: [
      { id: 'm1', from: 'draft', to: 'publish', cards: [] },
      ...(finishes ? [{ id: 'm2', from: 'publish', to: 'done', cards: [] }] : []),
    ],
    ends: finishes ? [{ id: 'done', name: 'Done', cards: [] }] : [],
  })}\n`;

const start = async () => {
  const l = await launch({ data, boards: [replyBoard('one', 'One')], open: 'one', claude: true });
  return { l, standIn: buildStandIn(l) };
};
let { l, standIn } = await start();
const page = () => l.page;

type Block = { lines: string[]; marks: string[]; buttons: string[] };
const blocks = (): Promise<Block[]> =>
  page().evaluate(() =>
    [...document.querySelectorAll('#mcList .mc-msg.bare')].map(m => ({
      lines: [...m.querySelectorAll('.m-summary li')].map(li => li.textContent ?? ''),
      marks: [...m.querySelectorAll('.m-summary li')].map(
        li => (li instanceof HTMLElement ? li.dataset.mark : '') ?? '',
      ),
      buttons: [...m.querySelectorAll('.m-acts button')].map(b => b.textContent ?? ''),
    })),
  );
const texts = () =>
  page().evaluate(() => [...document.querySelectorAll('#mcList .mc-msg')].map(m => m.firstChild?.textContent ?? ''));
const build = async (request: string, finishes: boolean) => {
  standIn.next({ files: { 'src/flow.json': flow(finishes) }, reply: `Built: ${request}` });
  await page().evaluate(r => window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: r } }, r), request);
  await eventually(async () => (await texts()).includes(`Built: ${request}`), true, { label: `“${request}” lands` });
  await quiet(page(), { motion: false });
};
const buttonsOf = async (n: number) => (await blocks()).at(n)?.buttons;
const noEndIn = (b: Block | undefined) => b?.lines.includes(SAID);

try {
  await openPrototype(page(), repo, { kind: 'process' });
  git('add', '-A');
  git('commit', '-qm', 'start');
  await quiet(page(), { motion: false });

  await build('First.', false);
  const first = (await blocks()).at(-1);
  assert(noEndIn(first), `the block says no case can finish: ${JSON.stringify(first)}`);
  assert.strictEqual(first?.marks[first.lines.indexOf(SAID)], 'bad', 'and marks it as a problem');
  assert(first?.buttons.includes('Fix the flow'), 'and offers Fix the flow');

  await l.close();
  ({ l, standIn } = await start());
  await page().evaluate(() => window.__fenmyr.openBoard('pb'));
  await quiet(page(), { motion: false });
  const kept = (await blocks()).at(-1);
  assert(noEndIn(kept), 'it reads the same after a restart');
  assert(kept?.buttons.includes('Fix the flow'), 'with its button');

  standIn.answer({ say: 'I’ll fix the flow.' }, 1500);
  await page().locator('#mcList .mc-msg.bare button', { hasText: 'Fix the flow' }).last().click();
  await eventually(async () => (await texts()).includes(ASK), true, {
    label: 'it is sent as the person’s own message',
  });
  assert.deepStrictEqual(
    ((await buttonsOf(-1)) ?? []).filter(b => b === 'Fix the flow'),
    [],
    'and goes while she answers, so it can’t be sent twice',
  );
  await eventually(async () => (await texts()).includes('I’ll fix the flow.'), true, { label: 'she answers' });
  assert.deepStrictEqual(standIn.asks().filter(a => a.includes(ASK)).length, 1, 'she was asked once');
  assert((await buttonsOf(-1))?.includes('Fix the flow'), 'and the button is back with the record');

  // undone: the block says nothing of it and has no button
  await page().locator('#mcList button', { hasText: 'Undo this build' }).last().click();
  await eventually(
    async () => {
      const b = (await blocks()).at(-1);
      return !b?.buttons.includes('Fix the flow');
    },
    true,
    { label: 'undone, the block has no Fix the flow' },
  );

  await build('Second.', false);
  assert((await buttonsOf(-1))?.includes('Fix the flow'), 'a newer build that can’t finish offers it');
  await build('Third.', true);
  const all = await blocks();
  assert(!noEndIn(all.at(-1)), 'a build that can finish says nothing of it');
  assert.deepStrictEqual(all.at(-1)?.buttons.includes('Fix the flow'), false, 'and offers no fix');
  assert.deepStrictEqual(all.at(-2)?.buttons.includes('Fix the flow'), false, 'the one before it no longer does');
  assert(noEndIn(all.at(-2)), 'though it still says it');
  assert.deepStrictEqual(l.errors, [], 'no errors');
  console.log('NO END FIX OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
  fs.rmSync(data, { recursive: true, force: true });
}
