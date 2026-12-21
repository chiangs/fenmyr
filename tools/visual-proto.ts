import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import type { ChatMsg } from '../src/shared/chat.ts';
import type { CardOf } from '../src/shared/model.ts';
import {
  BUILD,
  builtChat,
  errorsChat,
  failedChat,
  protoBuildCards,
  stoppedChat,
} from '../tests/fixtures/protoBuild.ts';
import { writeBuildStandIn } from '../tests/support/buildStandIn.ts';
import { ROOT, settle } from '../tests/support/launch.ts';
import type { Group, Step } from './visual-myra.ts';

const screen: [string, Step][] = [['screen', async () => {}]];
// the chat dragged to its narrowest, 280 px, along its top so the pointer ends over no button in the chat
const narrowestChat: Step = async page => {
  const d = await page.locator('.pr-div[data-d="chat"]').boundingBox();
  if (!d) return;
  await page.mouse.move(d.x + d.width / 2, d.y + 10);
  await page.mouse.down();
  await page.mouse.move(d.x + 100, d.y + 10, { steps: 4 });
  await page.mouse.up();
};

// the git bar's More menu open; a checkout whose bar has no More shows its screen as it is
const gitMore: Step = async page => {
  const more = page.locator('#prGit [data-git="more"]');
  if (await more.count()) await more.click();
};

// A stand-in Claude Code first on PATH for the groups that build or start a prototype, there before Fenmyr starts,
// since Fenmyr remembers where it found Claude Code. The same one serves both checkouts.
const standInAt = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-visual-claude-'));
const standIn = writeBuildStandIn(path.join(standInAt, 'bin', 'claude'), path.join(standInAt, 'work'));
export const withStandIn = { PATH: `${path.join(standInAt, 'bin')}:${process.env.PATH ?? ''}` };

const reopen = async (page: Page) => {
  await page.evaluate(() => window.__fenmyr.openBoard('vb'));
  await page.frameLocator('#pr-preview iframe').locator('h1').waitFor({ timeout: 30000 });
};

// The prototype as it is after one build, its chat and cards saved with it and that build named as its newest. A
// checkout without prototypes has no board to seed.
const seeded =
  (chat: (board: string) => ChatMsg[]): Step =>
  async page => {
    const made = await page.evaluate(
      async ({ chat, cards, build }) => {
        const b = window.__fenmyr.curBoard();
        if (b?.kind !== 'prototype') return false;
        await window.Fenmyr.save({ ...b, cards, chat, proto: { ...b.proto, build } });
        return true;
      },
      { chat: chat('vb'), cards: protoBuildCards, build: BUILD },
    );
    if (made) await reopen(page);
  };

// The prototype with its own rules and design: a rules card that says Ignore and has no words, so its chip is "Repo rules
// · ignored", dashed, and a design card with words, so its chip is "Repo + board design", a button. These are the two
// longest chips the strip draws, so the strip is as full as the guides make it. The cards are saved with the board, and a
// checkout that doesn't know them shows them as docs and the strip as it always was.
const doc = (id: string, x: number, title: string, more: Partial<CardOf<'doc'>>): CardOf<'doc'> => ({
  id,
  type: 'doc',
  x,
  y: 0,
  w: 240,
  h: 52,
  title,
  ...more,
});
const guideCards = [
  doc('gr', 0, 'Rules', { role: 'rules', ignoreRepo: true }),
  doc('gd', 300, 'Design', { body: 'Square corners.', role: 'design' }),
];
const guided: Step = async page => {
  const made = await page.evaluate(async cards => {
    const b = window.__fenmyr.curBoard();
    if (b?.kind !== 'prototype') return false;
    await window.Fenmyr.save({ ...b, cards });
    return true;
  }, guideCards);
  if (made) await reopen(page);
};

// A build partway through: the stand-in has reported writing App.tsx and waits. It writes back what was there, so the
// code and the preview stay as they were. Waiting on its count works on a checkout that draws no block.
const building: Step = async page => {
  await seeded(() => [])(page);
  const dir = await page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return b?.kind === 'prototype' ? b.proto.dir : null;
  });
  if (!dir) return;
  const app = path.join(parent, 'acme', dir, 'src/App.tsx');
  standIn.next({ files: { 'src/App.tsx': fs.readFileSync(app, 'utf8') }, hold: true });
  await page.evaluate(() =>
    window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: 'Put the total first.' } }, 'Put it first'),
  );
  for (const end = Date.now() + 20000; standIn.wrote() < 1; await page.waitForTimeout(100))
    if (Date.now() > end) throw new Error('the stand-in never wrote App.tsx');
};

// A second request while that build runs: it waits as its own block. A checkout without a queue turns it away.
const queued: Step = async page => {
  await page.evaluate(() =>
    window.__fenmyr.applyMyra(
      { say: 'I’ll do that next.', build: { request: 'Add a coupon field under the total.' } },
      'Add a coupon field',
    ),
  );
  await settle(page, 600);
};

// The tour on its first step, from Settings → About → Take the tour ✦, which starts the prototype board's own tour there
const tourFirst: Step = async page => {
  // a prototype board with rails keeps its gear in the brand's popup, so it is pressed from the page, as on a checkout without
  await page.evaluate(() => document.getElementById('gearBtn')?.click());
  await page.click('#setTabs [data-tab="about"]');
  await page.click('#redoTour');
  // origin/main's tour card names no step, so the wait is on the tour itself
  await page.waitForFunction(() => document.getElementById('coach')?.classList.contains('on'));
};

export const PROTO_GROUPS: Record<string, Group> = {
  'proto-wide': { proto: true, width: 1440, states: screen },
  'proto-medium': { proto: true, width: 1200, states: [...screen, ['git-more', gitMore]] },
  'proto-narrow': { proto: true, width: 900, states: [...screen, ['chat-280', narrowestChat]] },
  'proto-dark': { proto: true, width: 1200, settings: { theme: 'dark' }, states: [...screen, ['git-more', gitMore]] },
  'proto-build': {
    proto: true,
    width: 1200,
    env: withStandIn,
    states: [
      ['built', seeded(builtChat)],
      ['errors', seeded(errorsChat)],
      ['failed', seeded(failedChat)],
      ['stopped', seeded(stoppedChat)],
      ['building', building],
      ['queued', queued],
    ],
  },
  'proto-guides': { proto: true, width: 1200, states: [['strip', guided]] },
  'proto-guides-dark': { proto: true, width: 1200, settings: { theme: 'dark' }, states: [['strip', guided]] },
  'proto-tour': { proto: true, width: 1440, states: [['first', tourFirst]] },
  'proto-build-dark': { proto: true, width: 1200, settings: { theme: 'dark' }, states: [['built', seeded(builtChat)]] },
};

// A prototype board in a fresh repo, its starter running in the preview. A checkout without prototypes (main, until
// the feature lands) has no protoCreate, so it shows its ordinary board and the state is listed as meant.
// One folder per checkout, so both sides, and a run that reuses the base's screenshots from an earlier run, show the same
// path in the git bar's More menu, while two checkouts running visual at once on one machine don't share it.
const parent = path.join(
  os.tmpdir(),
  `fenmyr-visual-repo-${createHash('sha256').update(ROOT).digest('hex').slice(0, 8)}`,
);
export async function openPrototype(page: Page) {
  const repo = path.join(parent, 'acme');
  fs.rmSync(repo, { recursive: true, force: true });
  fs.mkdirSync(repo, { recursive: true });
  execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
  const made = await page.evaluate(async repo => {
    const api: Record<string, unknown> = { ...window.Fenmyr };
    if (typeof api.protoCreate !== 'function') return false;
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'vp', name: 'Acme', open: true, repo: { path: repo } }],
      // the Not synced folder the app would give the project, with an id of its own: a Home tile leans by its id, and a
      // random one drew it at another angle in each run
      folders: [
        { id: 'vf', name: 'Prototypes', project: 'vp', kind: 'prototyping', open: true },
        { id: 'vn', name: 'Not synced', project: 'vp', kind: 'notSynced', open: false },
      ],
      order: {},
    });
    const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Checkout', stack: 'react' });
    await window.Fenmyr.save({
      id: 'vb',
      name: 'Checkout',
      folder: 'vf',
      kind: 'prototype',
      proto,
      cards: [],
      wires: [],
      tray: [],
    });
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('vb');
    return true;
  }, repo);
  if (made) await page.frameLocator('#pr-preview iframe').locator('h1').waitFor({ timeout: 30000 });
  await settle(page, 800);
}

/** Removes this run's stand-in and prototype folders, once both checkouts are shot. */
export function removeProtoFolders() {
  fs.rmSync(standInAt, { recursive: true, force: true });
  fs.rmSync(parent, { recursive: true, force: true });
}
