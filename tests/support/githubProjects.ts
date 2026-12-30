// What the tests of getting a project from GitHub share: a repo on the stand-in GitHub that holds a Fenmyr project, the
// Repo… dialog's screens and buttons, and the library as it is on disk.
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { githubRepo } from './ghStandIn.ts';
import type { Launched } from './launch.ts';
import { quiet } from './settled.ts';

type Holds = { boards: Record<string, string>; folder: string; prototyping?: boolean };

/** A repo with a project in it as another computer pushed it: its boards, by id and name, in one folder. */
export function projectRepo(github: string, owner: string, name: string, { boards, folder, prototyping }: Holds) {
  const ids = Object.keys(boards),
    folders = [
      { id: folder, name: 'Ideas', open: true, parent: null },
      ...(prototyping ? [{ id: `${folder}-code`, name: 'Code', kind: 'prototyping', open: true, parent: null }] : []),
    ];
  return githubRepo(github, owner, name, {
    ...Object.fromEntries(
      ids.map(id => [
        `fenmyr/boards/${id}.json`,
        JSON.stringify({ id, name: boards[id], folder, cards: [], wires: [], tray: [] }),
      ]),
    ),
    'fenmyr/project.json': JSON.stringify({ v: 1, folders, order: { [folder]: ids }, gone: {} }),
  });
}

type Link = { path: string; made?: boolean; github?: { owner: string; name: string; account: string } };
type Library = {
  projects: { id: string; name: string; repo?: Link }[];
  folders: { id: string; name: string; project: string; kind?: string }[];
};

export function repoDialog(l: Launched) {
  const { page } = l,
    home = fs.realpathSync(l.data),
    file = path.join(l.data, 'fenmyr', 'folders.json');
  const library = (): Library =>
    fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { projects: [], folders: [] };
  const screen = () => page.evaluate(() => document.querySelector('.rl-body')?.textContent ?? '');
  const ready = () =>
    page.waitForFunction(
      () =>
        !document.querySelector('.rl-body') ||
        !!document.querySelector('.rl-body:not(:has([aria-busy])) button:not([disabled])'),
    );
  const sees = (words: RegExp) =>
    page.waitForFunction(
      ([source, flags]) =>
        new RegExp(source ?? '', flags).test(document.querySelector('.rl-body')?.textContent ?? '') &&
        !!document.querySelector('.rl-body:not(:has([aria-busy])) button:not([disabled])'),
      [words.source, words.flags],
    );
  const press = async (action: string) => {
    await page.click(`.rl-body [data-a="${action}"]`);
    await ready();
  };
  const closed = async () => {
    await page.waitForFunction(() => !document.querySelector('.rl-body'));
    await quiet(page, { motion: false });
  };
  // New project → From GitHub, with a name typed over the suggested one if there is one
  const fromGitHub = async (name?: string) => {
    await page.evaluate(() => window.__fenmyr.openNewProject());
    await page.waitForSelector('#npDlg');
    if (name !== undefined) await page.fill('#npName', name);
    await page.click('#npDlg .np-row:has-text("From GitHub")');
    await page.waitForSelector('.rl-body');
  };
  const choose = async (repo: string) => {
    await page.click(`.rl-repo:has(b:text-is("${repo}"))`);
  };
  const type = async (address: string) => {
    await page.fill('#rlAddr', address);
    await page.press('#rlAddr', 'Enter');
  };
  const said = () =>
    page.evaluate(() =>
      window.__fenmyr
        .said()
        .map(m => m.text)
        .join(' | '),
    );
  const at = () =>
    page.evaluate(() => ({
      home: document.getElementById('home')?.classList.contains('on') ?? false,
      title: document.getElementById('homeTitle')?.textContent ?? '',
      tiles: [...document.querySelectorAll('#homeGrid .tile.folder .tile-meta b')].map(b => b.textContent ?? ''),
    }));
  const boards = () =>
    page.evaluate(async () => (await window.Fenmyr.list()).map(b => ({ id: b.id, name: b.name, folder: b.folder })));
  const copies = () => {
    const dir = path.join(home, 'fenmyr-projects');
    return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
  };
  return {
    copies,
    copyAt: (name: string) => path.join(home, 'fenmyr-projects', name),
    library,
    screen,
    sees,
    press,
    closed,
    fromGitHub,
    choose,
    type,
    said,
    at,
    boards,
    project: (name: string) => library().projects.find(p => p.name === name),
  };
}

/** Holds back a bridge call, and any made again meanwhile, until `letGo` is called, so the app is caught in the middle. */
export async function heldBack(
  page: Page,
  op: 'ghRepoClone' | 'ghRepoList' | 'ghRepoVisibility' | 'gitFetch' | 'saveFolders',
) {
  await page.evaluate(op => {
    const real = window.Fenmyr[op],
      waiting: (() => void)[] = [];
    Reflect.set(window.Fenmyr, op, async (...args: unknown[]) => {
      await new Promise<void>(go => {
        waiting.push(go);
        Reflect.set(window, '__letGo', () => {
          Reflect.set(window.Fenmyr, op, real);
          for (const each of waiting) each();
        });
      });
      return Reflect.apply(real, window.Fenmyr, args);
    });
  }, op);
  return {
    reached: () => page.waitForFunction(() => typeof Reflect.get(window, '__letGo') === 'function'),
    letGo: () =>
      page.evaluate(() => {
        Reflect.get(window, '__letGo')();
        Reflect.deleteProperty(window, '__letGo');
      }),
  };
}
