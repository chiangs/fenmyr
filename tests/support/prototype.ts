import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FrameLocator, Page } from 'playwright';
import { READ_BACK_FILE } from '../../src/host/processFiles.ts';
import { parseFlow } from '../../src/kit/process/engine/parse.ts';
import { readBackOf } from '../../src/kit/process/views/readBack.ts';
import { quiet } from './settled.ts';

// a fresh git repo named acme, the name the git bar shows
export function freshRepo(prefix: string) {
  const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const repo = path.join(work, 'acme');
  fs.mkdirSync(repo);
  execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
  return { work, repo };
}

// Push, Pull and Open on GitHub, from the git bar's More menu, which closes when what git answers changes its items
export async function fromGitMenu(page: Page, label: string | RegExp) {
  await quiet(page, { motion: false });
  await page.click('#prGit [data-git="more"]');
  const shown = () =>
    page.evaluate(() => ({
      menu: document.getElementById('rowMenu')?.innerText ?? 'closed',
      bar: document.getElementById('prGit')?.innerText,
    }));
  const before = await shown();
  // in CI on 2026-12-31 the menu closed under a press in tests/sync.ts, and nothing said what had changed
  // (instrumentation: the cause is not known)
  await page
    .locator('#rowMenu button', { hasText: label })
    .click()
    .catch(async (e: unknown) => {
      const seen = JSON.stringify({ before, now: await shown() });
      throw new Error(`${label} in the git bar’s More menu was never pressed: ${seen}`, { cause: e });
    });
}

// A prototype board made as the dialog makes one, with an empty chat: a screens prototype, or a process with `kind`.
export async function openPrototype(
  page: Page,
  repo: string,
  {
    id = 'pb',
    name = 'Checkout flow',
    kind,
    stack = 'react',
  }: { id?: string; name?: string; kind?: 'process'; stack?: 'react' | 'html' } = {},
) {
  await page.evaluate(
    async ({ repo, id, name, kind, stack }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
        order: {},
      });
      const proto = await window.Fenmyr.protoCreate({ root: repo, name, stack, ...(kind ? { kind } : {}) });
      await window.Fenmyr.save({ id, name, folder: 'pf', kind: 'prototype', proto, cards: [], wires: [], tray: [] });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard(id);
    },
    { repo, id, name, kind, stack },
  );
}

// the host's notice of a board found on disk lands in the open prototype's chat, which then isn't empty for her tilt
export async function ignoreNewBoards(page: Page) {
  const quiet = () => Object.defineProperty(window, '__boardsChanged', { get: () => async () => {}, set: () => {} });
  await page.addInitScript(quiet);
  await page.evaluate(quiet);
}

// the words a new process prototype's preview shows until a build has written its flow
export const BLANK = 'Nothing to run yet';

const previewOf = (page: Page) => page.frameLocator('#pr-preview iframe');

/** Waits for the open process prototype's preview to be up and blank, as a new one is. */
export const waitForBlank = (page: Page) =>
  previewOf(page).getByRole('heading', { level: 1, name: BLANK }).waitFor({ timeout: 20000 });

/** What a build does for a new process prototype: puts `flow` in its src/flow.json, has the preview built again, and
 *  waits for it to show the process by its `name`. It starts from the blank preview, so the page is up to be refreshed. */
/** Says every reading of `flow` is right, in the prototype's own file of them, as a person who has checked how the board was
 *  read, so Simulate runs at once in the preview loaded next. A flow that doesn't read has none to say. */
export function sayAllRight(repo: string, dir: string, flow: string | Buffer) {
  let raw: unknown;
  try {
    raw = JSON.parse(String(flow));
  } catch {
    return;
  }
  const p = parseFlow(raw);
  if (p.kind !== 'ok') return;
  const file = path.join(repo, dir, READ_BACK_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const yes = readBackOf(p.flow).map(r => r.key);
  fs.writeFileSync(file, `${JSON.stringify({ yes: [...new Set(yes)].sort() }, null, 2)}\n`);
}

/** Answers what Simulate asks of a flow with a step that says nothing of how much of it is work, as a person does who is content
 *  with the guess: it runs with it. The page keeps that only until it is loaded again, so a test that builds the flow again
 *  is asked again. A flow whose steps all say it, or whose roles have no people, is not asked. */
export const runWithGuess = (frame: FrameLocator) =>
  frame.getByRole('button', { name: 'Run with the guess' }).dispatchEvent('click');

// `said`: every reading of the flow is said to be right first, as sayAllRight does
export async function buildFlow(
  page: Page,
  repo: string,
  dir: string,
  flow: string | Buffer,
  name: string,
  said = false,
) {
  await waitForBlank(page);
  if (said) sayAllRight(repo, dir, flow);
  fs.writeFileSync(path.join(repo, dir, 'src/flow.json'), flow);
  await page.click('[data-pv="refresh"]');
  await previewOf(page).getByRole('heading', { level: 1, name }).waitFor({ timeout: 20000 });
}

/** Shows the board list, with Settings' gear, on a prototype board in a raised look, where the column is folded into a
 *  rail and the list opens from its first button. Elsewhere, and while it is open, it is already showing. */
export async function showBoards(page: Page) {
  const button = page.locator('#rail [data-rail="boards"]');
  if ((await button.isVisible()) && (await button.getAttribute('aria-expanded')) !== 'true') await button.click();
}
