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
