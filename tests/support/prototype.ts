import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';

// a fresh git repo named acme, the name the git bar shows
export function freshRepo(prefix: string) {
  const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const repo = path.join(work, 'acme');
  fs.mkdirSync(repo);
  execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
  return { work, repo };
}

// Push, Pull and Open on GitHub, from the git bar's More menu
export async function fromGitMenu(page: Page, label: string | RegExp) {
  await page.click('#prGit [data-git="more"]');
  await page.locator('#rowMenu button', { hasText: label }).click();
}

// A prototype board made as the dialog makes one, with an empty chat: a screens prototype, or a process with `kind`.
export async function openPrototype(
  page: Page,
  repo: string,
  { id = 'pb', name = 'Checkout flow', kind }: { id?: string; name?: string; kind?: 'process' } = {},
) {
  await page.evaluate(
    async ({ repo, id, name, kind }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
        order: {},
      });
      const proto = await window.Fenmyr.protoCreate({ root: repo, name, stack: 'react', ...(kind ? { kind } : {}) });
      await window.Fenmyr.save({ id, name, folder: 'pf', kind: 'prototype', proto, cards: [], wires: [], tray: [] });
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard(id);
    },
    { repo, id, name, kind },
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
export async function buildFlow(page: Page, repo: string, dir: string, flow: string | Buffer, name: string) {
  await waitForBlank(page);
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
