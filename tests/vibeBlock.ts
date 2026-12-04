// A vibe build's block says so. From records as the chat keeps them: the block of a record with `vibe` has "Vibe build ·
// design set aside" as its second line, straight after the line that says what was read and marked done, before the lines
// of what was left out, and the lines after it keep their marks; the block of a record without it has no such line, and
// a record from before reads as it did.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { ChatAction, ChatMsg } from '../src/shared/chat.ts';
import type { ContextUse } from '../src/shared/contextFit.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { repo } = freshRepo('fenmyr-vibe-block-');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]).toString();
fs.mkdirSync(path.join(repo, 'prototypes'));
fs.writeFileSync(path.join(repo, 'prototypes', 'myra.md'), 'x\n');

const l = await launch({ claude: true });
const { page } = l;

type Block = { lines: string[]; marks: string[] };
const blocks = (): Promise<Block[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('#mcList .mc-msg.bare')].map(m => ({
      lines: [...m.querySelectorAll('.m-summary li')].map(li => li.textContent ?? ''),
      marks: [...m.querySelectorAll<HTMLElement>('.m-summary li')].map(li => li.dataset.mark ?? ''),
    })),
  );

const T = Date.UTC(2026, 11, 4, 9, 30);
const SNAPSHOT = 'a'.repeat(40);
// the parts of a vibe build, which has its rules and no design; two cards were left out to fit, so a block with the vibe
// line has a line after it that is marked
const use: ContextUse = {
  window: 1_000_000,
  parts: [
    { kind: 'request', tokens: 300 },
    { kind: 'cards', tokens: 19_000, count: 12 },
    { kind: 'myra', tokens: 400 },
  ],
  left: ['n3', 'n4'],
  pictures: [],
  shortened: [],
  unseen: [],
  tooBig: [],
};
type BuildAct = Extract<ChatAction, { kind: 'build' }>;
const record = (build: string, at: number, more: Partial<BuildAct>): BuildAct => ({
  kind: 'build',
  board: 'pb',
  build,
  request: 'Make a weather app.',
  cards: 4,
  start: { at, snapshot: SNAPSHOT, use },
  end: {
    kind: 'built',
    at: at + 50_000,
    files: [{ kind: 'text', path: 'src/App.tsx', added: 3, removed: 1 }],
    outside: [],
    from: [],
    check: { kind: 'ran', count: 0, errors: [] },
  },
  ...more,
});
// a record from before builds kept what they were sent, which only knows how many cards it read
const old = (build: string, at: number, more: Partial<BuildAct>): BuildAct => ({
  ...record(build, at, more),
  start: { at, snapshot: SNAPSHOT },
});
const chat: ChatMsg[] = [
  { who: 'me', text: '/vibe weather app', t: T },
  { who: 'myra', text: '', t: T + 2000, acts: [record('vibe', T + 2000, { vibe: { reading: 'Mood: quiet' } })] },
  { who: 'me', text: 'Make it again.', t: T + 60_000 },
  { who: 'myra', text: '', t: T + 62_000, acts: [record('plain', T + 62_000, {})] },
  { who: 'me', text: 'And once more.', t: T + 120_000 },
  { who: 'myra', text: '', t: T + 122_000, acts: [old('vibe-old', T + 122_000, { vibe: { reading: 'Mood: quiet' } })] },
  { who: 'myra', text: '', t: T + 124_000, acts: [old('plain-old', T + 124_000, {})] },
];

try {
  await page.evaluate(
    async ({ repo, chat }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
        order: {},
      });
      const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Weather', stack: 'react' });
      await window.Fenmyr.save({
        id: 'pb',
        name: 'Weather',
        folder: 'pf',
        kind: 'prototype',
        proto: { ...proto, build: 'plain-old' },
        cards: [],
        wires: [],
        tray: [],
        chat,
      });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('pb');
    },
    { repo, chat },
  );
  git('add', '-A');
  git('commit', '-qm', 'start');
  await page.waitForFunction(() => document.querySelectorAll('#mcList .mc-msg.bare').length === 4);
  await still(page);

  const [vibe, plain, vibeOld, plainOld] = await blocks();
  assert(vibe && plain && vibeOld && plainOld, 'all four blocks are drawn');
  const SET_ASIDE = 'Vibe build · design set aside';
  assert.deepStrictEqual(
    vibe.lines,
    [
      'Read 12 cards and myra.md · about 2% of the context',
      SET_ASIDE,
      '2 cards were left out to fit',
      'src/App.tsx +3 −1',
      'Preview runs · no errors',
    ],
    'the vibe line is the second line, after the line that says what was read',
  );
  assert.deepStrictEqual(
    vibe.marks,
    ['done', 'done', 'bad', 'done', 'done'],
    'the vibe line is marked done and the lines after it keep their own marks',
  );
  assert(!plain.lines.includes(SET_ASIDE), 'a build that is not a vibe has no such line');
  assert.deepStrictEqual(plain.marks, ['done', 'bad', 'done', 'done'], 'and its marks are as they were');
  assert.deepStrictEqual(
    vibeOld.lines.slice(0, 2),
    ['Read 4 cards', SET_ASIDE],
    'a vibe build whose record has no use still says so after its first line',
  );
  assert.deepStrictEqual(vibeOld.marks.slice(0, 2), ['done', 'done'], 'and marks it done');
  assert.deepStrictEqual(plainOld.lines.slice(0, 1), ['Read 4 cards'], 'one that is not reads as it did');
  assert(!plainOld.lines.includes(SET_ASIDE));
  assert.deepStrictEqual(l.errors, []);
  console.log('VIBE BLOCK OK');
} finally {
  await l.close();
}
