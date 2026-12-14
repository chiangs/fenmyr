// A build on a new process board with one step of the person's own says it skipped Myra's notes and the two steps
// beside them, which all start tagged #ignore, on the line after the one that says what was read, marked done. After a restart the block
// still says so, and the board file keeps the count. With a stand-in builder in a temp repo.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROCESS_NOTES } from '../src/web/proto/welcomeWords.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet, still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-skipped-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-skipped-data-'));
// Myra's notes, and the two steps beside the one that says what to put on the board: what each part is for, and the example
const SKIPPED = PROCESS_NOTES.length + 2;
const SAID = `Skipped ${SKIPPED} notes tagged #ignore`;

const flow = `${JSON.stringify({
  v: 1,
  name: 'Steps',
  people: [{ id: 'p', name: 'Priya' }],
  steps: [{ id: 'check', name: 'Check details', by: 'p', takes: 1, cards: [] }],
  moves: [{ id: 'm1', from: 'check', to: 'done', cards: [] }],
  ends: [{ id: 'done', name: 'Done', cards: [] }],
})}\n`;

const start = async () => {
  const l = await launch({ data, claude: true });
  return { l, standIn: buildStandIn(l) };
};
let { l, standIn } = await start();
const page = () => l.page;

type Block = { lines: string[]; marks: string[] };
const blocks = (): Promise<Block[]> =>
  page().evaluate(() =>
    [...document.querySelectorAll('#mcList .mc-msg.bare')].map(m => ({
      lines: [...m.querySelectorAll('.m-summary li')].map(li => li.textContent ?? ''),
      marks: [...m.querySelectorAll('.m-summary li')].map(
        li => (li instanceof HTMLElement ? li.dataset.mark : '') ?? '',
      ),
    })),
  );
const texts = () =>
  page().evaluate(() => [...document.querySelectorAll('#mcList .mc-msg')].map(m => m.firstChild?.textContent ?? ''));

try {
  await page().evaluate(
    async repo =>
      window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
        order: {},
      }),
    repo,
  );
  await page().evaluate(() => window.__fenmyr.refreshBoards());
  await page().evaluate(() =>
    document.querySelector<HTMLElement>('#boards .node.folder.proto .node-head [data-a="add"]')?.click(),
  );
  await page().click('#npWhat [data-v="process"]');
  await page().fill('#npName', 'Steps');
  await page().click('#npOk');
  await page().waitForFunction(() => window.__fenmyr.curBoard()?.name === 'Steps');
  await still(page());
  const id = await page().evaluate(() => window.__fenmyr.curBoard().id);
  // the person's own step, with no tag, which is the one card a build is sent besides Myra's stamp
  await page().evaluate(() =>
    window.__fenmyr.changeBoard(window.__fenmyr.curBoard().id, b => {
      b.cards.push({ id: 'step', type: 'note', x: 0, y: 900, w: 220, h: 140, title: 'Check details', label: 'Priya' });
      return true;
    }),
  );
  git('add', '-A');
  git('commit', '-qm', 'start');
  await quiet(page(), { motion: false });

  standIn.next({ files: { 'src/flow.json': flow }, reply: 'Built the steps.' });
  const request = 'Build the steps.';
  await page().evaluate(r => window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: r } }, r), request);
  await eventually(async () => (await texts()).includes('Built the steps.'), true, { label: 'the build lands' });
  await quiet(page(), { motion: false });

  const shown = async () => {
    const b = (await blocks()).at(-1);
    return { second: b?.lines[1], mark: b?.marks[1], first: b?.lines[0]?.startsWith('Read ') };
  };
  assert.deepStrictEqual(
    await shown(),
    { second: SAID, mark: 'done', first: true },
    'the line after what was read says it, marked done',
  );

  await l.close();
  ({ l, standIn } = await start());
  await page().evaluate(id => window.__fenmyr.openBoard(id), id);
  await quiet(page(), { motion: false });
  assert.deepStrictEqual(
    await eventually(
      shown,
      { second: SAID, mark: 'done', first: true },
      { label: 'it reads the same after a restart' },
    ),
    { second: SAID, mark: 'done', first: true },
  );
  type Saved = { chat?: { acts?: { kind: string; skipped?: number }[] }[] };
  const saved: Saved = JSON.parse(fs.readFileSync(path.join(data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
  const kept = (saved.chat ?? []).flatMap(m => m.acts ?? []).find(a => a.kind === 'build');
  assert.strictEqual(kept?.skipped, SKIPPED, 'and the board file keeps the count');
  assert.deepStrictEqual(l.errors, [], 'no errors');
  console.log('SKIPPED NOTES BUILD OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
  fs.rmSync(data, { recursive: true, force: true });
}
